import { google, type sheets_v4 } from 'googleapis';
import type { Lead } from '@/types/scout';
import { sleep } from '@/lib/security/rate-limit';

export const SHEET_COLUMNS = [
  'Lead ID',
  'Date Found',
  'Business Name',
  'Category',
  'Phone',
  'Email',
  'Address',
  'Website',
  'Website Status',
  'Rating',
  'Reviews',
  'Social Media',
  'Business Listing',
  'Lead Score',
  'Confidence',
  'Opportunity',
  'Recommended Service',
  'Outreach Draft',
  'Source URLs',
  'Campaign',
  'Lead Status',
  'Notes',
] as const;

export function formatLeadToSheetRow(lead: Lead, notesText = ''): string[] {
  return [
    lead.id,
    lead.discovery_date,
    lead.business_name,
    lead.category,
    lead.phone ?? '',
    lead.email ?? '',
    [lead.address, lead.city, lead.state, lead.country].filter(Boolean).join(', '),
    lead.official_website ?? '',
    lead.website_status,
    lead.rating !== null && lead.rating !== undefined ? String(lead.rating) : '',
    lead.review_count !== null && lead.review_count !== undefined ? String(lead.review_count) : '',
    lead.social_urls.join(', '),
    lead.listing_url ?? '',
    String(lead.lead_score),
    String(lead.confidence_score),
    lead.opportunity_summary ?? '',
    lead.recommended_service ?? '',
    lead.outreach_whatsapp ?? lead.outreach_email ?? '',
    lead.source_urls.join(', '),
    lead.campaign_name ?? lead.campaign_id ?? '',
    lead.lead_status,
    notesText,
  ];
}

function getGoogleSheetsClient(): sheets_v4.Sheets | null {
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const rawKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim();

  if (!clientEmail || !rawKey) {
    return null;
  }

  const privateKey = rawKey.replace(/\\n/g, '\n');

  const auth = new google.auth.JWT({
    email: clientEmail,
    key: privateKey,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });

  return google.sheets({ version: 'v4', auth });
}

export async function testGoogleSheetsConnection(
  spreadsheetId: string,
  worksheetName = 'SCOUT Leads'
): Promise<{
  ok: boolean;
  spreadsheetTitle?: string;
  sheets?: string[];
  worksheetExists?: boolean;
  error?: string;
}> {
  const client = getGoogleSheetsClient();
  if (!client) {
    return {
      ok: false,
      error:
        'GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY are not configured on the server.',
    };
  }

  if (!spreadsheetId.trim()) {
    return { ok: false, error: 'Spreadsheet ID is required.' };
  }

  try {
    const meta = await client.spreadsheets.get({
      spreadsheetId: spreadsheetId.trim(),
    });
    const sheetTitles =
      meta.data.sheets?.map((s) => s.properties?.title).filter((t): t is string => Boolean(t)) ??
      [];
    return {
      ok: true,
      spreadsheetTitle: meta.data.properties?.title ?? 'Untitled Spreadsheet',
      sheets: sheetTitles,
      worksheetExists: sheetTitles.includes(worksheetName),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to access spreadsheet',
    };
  }
}

export async function ensureWorksheetAndHeaders(
  client: sheets_v4.Sheets,
  spreadsheetId: string,
  worksheetName: string
): Promise<void> {
  const meta = await client.spreadsheets.get({ spreadsheetId });
  const existingTitles =
    meta.data.sheets?.map((s) => s.properties?.title).filter(Boolean) ?? [];

  if (!existingTitles.includes(worksheetName)) {
    await client.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [{ addSheet: { properties: { title: worksheetName } } }],
      },
    });
  }

  const headerRange = `'${worksheetName}'!A1:V1`;
  const existingHeaders = await client.spreadsheets.values.get({
    spreadsheetId,
    range: headerRange,
  });

  const firstRow = existingHeaders.data.values?.[0] ?? [];
  if (firstRow.length === 0 || firstRow[0] !== 'Lead ID') {
    await client.spreadsheets.values.update({
      spreadsheetId,
      range: headerRange,
      valueInputOption: 'RAW',
      requestBody: {
        values: [[...SHEET_COLUMNS]],
      },
    });
  }
}

export interface SyncLeadsResult {
  ok: boolean;
  syncedLeadIds: string[];
  failedLeadIds: Array<{ leadId: string; error: string }>;
  rowMap: Record<string, number>;
  error?: string;
}

/**
 * Synchronizes leads to Google Sheets using Lead ID (Column A) to update
 * existing rows or append new ones without creating duplicate rows.
 * Includes bounded retry with exponential backoff.
 */
export async function syncLeadsToGoogleSheet(params: {
  spreadsheetId: string;
  worksheetName: string;
  leads: Lead[];
  notesByLeadId?: Record<string, string>;
  clientOverride?: sheets_v4.Sheets;
}): Promise<SyncLeadsResult> {
  const client = params.clientOverride ?? getGoogleSheetsClient();
  if (!client) {
    return {
      ok: false,
      syncedLeadIds: [],
      failedLeadIds: params.leads.map((l) => ({
        leadId: l.id,
        error: 'Google Sheets service account credentials not configured.',
      })),
      rowMap: {},
      error: 'Google Sheets credentials missing on server.',
    };
  }

  if (params.leads.length === 0) {
    return { ok: true, syncedLeadIds: [], failedLeadIds: [], rowMap: {} };
  }

  const maxAttempts = 3;
  let lastError: string | undefined;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await ensureWorksheetAndHeaders(
        client,
        params.spreadsheetId,
        params.worksheetName
      );

      // Read existing Lead IDs in column A to prevent duplicate rows
      const idColRes = await client.spreadsheets.values.get({
        spreadsheetId: params.spreadsheetId,
        range: `'${params.worksheetName}'!A2:A`,
      });
      const existingRows = idColRes.data.values ?? [];
      const rowIndexByLeadId = new Map<string, number>();
      existingRows.forEach((row, idx) => {
        const id = row[0]?.toString().trim();
        if (id) rowIndexByLeadId.set(id, idx + 2);
      });

      const updates: Array<{ range: string; values: string[][] }> = [];
      const appends: string[][] = [];
      const syncedLeadIds: string[] = [];
      const rowMap: Record<string, number> = {};
      let nextAppendRow = existingRows.length + 2;

      for (const lead of params.leads) {
        const notesText = params.notesByLeadId?.[lead.id] ?? '';
        const rowValues = formatLeadToSheetRow(lead, notesText);
        const existingRowNumber = rowIndexByLeadId.get(lead.id);

        if (existingRowNumber) {
          updates.push({
            range: `'${params.worksheetName}'!A${existingRowNumber}:V${existingRowNumber}`,
            values: [rowValues],
          });
          rowMap[lead.id] = existingRowNumber;
        } else {
          appends.push(rowValues);
          rowMap[lead.id] = nextAppendRow++;
        }
        syncedLeadIds.push(lead.id);
      }

      if (updates.length > 0) {
        await client.spreadsheets.values.batchUpdate({
          spreadsheetId: params.spreadsheetId,
          requestBody: {
            valueInputOption: 'USER_ENTERED',
            data: updates,
          },
        });
      }

      if (appends.length > 0) {
        await client.spreadsheets.values.append({
          spreadsheetId: params.spreadsheetId,
          range: `'${params.worksheetName}'!A:V`,
          valueInputOption: 'USER_ENTERED',
          insertDataOption: 'INSERT_ROWS',
          requestBody: {
            values: appends,
          },
        });
      }

      return {
        ok: true,
        syncedLeadIds,
        failedLeadIds: [],
        rowMap,
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Google Sheets sync error';
      if (attempt < maxAttempts) {
        await sleep(300 * attempt);
      }
    }
  }

  return {
    ok: false,
    syncedLeadIds: [],
    failedLeadIds: params.leads.map((l) => ({
      leadId: l.id,
      error: lastError ?? 'Sync failed',
    })),
    rowMap: {},
    error: lastError,
  };
}

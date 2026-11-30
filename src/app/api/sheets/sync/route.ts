import { NextResponse } from 'next/server';
import { getActiveSession } from '@/lib/auth/session';
import { ScoutRepository } from '@/lib/store/repository';
import { syncLeadsToGoogleSheet } from '@/lib/sheets/google-sheets';

export async function GET() {
  const session = await getActiveSession();
  if (!session.authenticated || !session.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const repo = new ScoutRepository({
    userId: session.userId,
    isDemo: false,
  });
  const history = await repo.listSheetSyncHistory(40);
  return NextResponse.json({ history });
}

export async function POST(request: Request) {
  const session = await getActiveSession();
  if (!session.authenticated || !session.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      leadIds?: string[];
      spreadsheetId?: string;
      worksheetName?: string;
    };

    const repo = new ScoutRepository({
      userId: session.userId,
      isDemo: false,
    });

    const [allLeads, integrations] = await Promise.all([
      repo.listLeads(),
      repo.listIntegrations(),
    ]);
    const sheetsInteg = integrations.find((i) => i.provider_key === 'google_sheets');

    const spreadsheetId =
      body.spreadsheetId?.trim() ||
      (sheetsInteg?.config?.spreadsheetId as string | undefined)?.trim() ||
      process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim() ||
      '';
    const worksheetName =
      body.worksheetName?.trim() ||
      (sheetsInteg?.config?.worksheetName as string | undefined)?.trim() ||
      process.env.GOOGLE_SHEETS_WORKSHEET_NAME?.trim() ||
      'SCOUT Leads';

    if (!spreadsheetId) {
      return NextResponse.json(
        { error: 'Google Spreadsheet ID is not configured. Set it on the Integrations page.' },
        { status: 400 }
      );
    }

    const targets = body.leadIds?.length
      ? allLeads.filter((l) => body.leadIds!.includes(l.id))
      : allLeads.filter((l) => l.google_sheets_sync_status !== 'synced');

    if (targets.length === 0) {
      return NextResponse.json({
        ok: true,
        syncedCount: 0,
        message: 'All leads are already synchronized.',
      });
    }

    const syncRes = await syncLeadsToGoogleSheet({
      spreadsheetId,
      worksheetName,
      leads: targets,
    });

    for (const id of syncRes.syncedLeadIds) {
      const rowNum = syncRes.rowMap[id];
      await repo.updateLead(id, {
        google_sheets_sync_status: 'synced',
        sheet_row_id: rowNum ? String(rowNum) : null,
      });
      await repo.recordSheetSync({
        lead_id: id,
        run_id: null,
        spreadsheet_id: spreadsheetId,
        worksheet_name: worksheetName,
        status: 'synced',
        row_number: rowNum ?? null,
        attempt_count: 1,
        error_message: null,
        synced_at: new Date().toISOString(),
      });
    }

    for (const fail of syncRes.failedLeadIds) {
      await repo.updateLead(fail.leadId, { google_sheets_sync_status: 'failed' });
      await repo.recordSheetSync({
        lead_id: fail.leadId,
        run_id: null,
        spreadsheet_id: spreadsheetId,
        worksheet_name: worksheetName,
        status: 'failed',
        row_number: null,
        attempt_count: 3,
        error_message: fail.error,
        synced_at: null,
      });
    }

    if (!syncRes.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: syncRes.error,
          syncedCount: syncRes.syncedLeadIds.length,
          failedCount: syncRes.failedLeadIds.length,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      syncedCount: syncRes.syncedLeadIds.length,
      failedCount: syncRes.failedLeadIds.length,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Sync failed' },
      { status: 500 }
    );
  }
}

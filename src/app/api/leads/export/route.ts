import { NextResponse } from 'next/server';
import { getActiveSession } from '@/lib/auth/session';
import { ScoutRepository } from '@/lib/store/repository';
import { SHEET_COLUMNS, formatLeadToSheetRow } from '@/lib/sheets/google-sheets';
import { escapeCsvCell } from '@/lib/utils';

export async function GET() {
  const session = await getActiveSession();
  if (!session.authenticated || !session.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const repo = new ScoutRepository({
    userId: session.userId,
    isDemo: false,
  });
  const leads = await repo.listLeads();

  const headerLine = SHEET_COLUMNS.map(escapeCsvCell).join(',');
  const rowLines = leads.map((lead) =>
    formatLeadToSheetRow(lead, '').map(escapeCsvCell).join(',')
  );

  const csv = [headerLine, ...rowLines].join('\r\n');
  const filename = `scout-leads-${new Date().toISOString().slice(0, 10)}.csv`;

  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}

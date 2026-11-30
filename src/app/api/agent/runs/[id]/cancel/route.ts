import { NextResponse } from 'next/server';
import { getActiveSession } from '@/lib/auth/session';
import { ScoutRepository } from '@/lib/store/repository';

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getActiveSession();
  if (!session.authenticated || !session.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { id } = await context.params;
  const repo = new ScoutRepository({
    userId: session.userId,
    isDemo: false,
  });
  const run = await repo.updateRun(id, { cancel_requested: true });
  if (!run) {
    return NextResponse.json({ error: 'Run not found' }, { status: 404 });
  }
  return NextResponse.json({ ok: true, run });
}

import { NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { runDueSchedulesForUser } from '@/lib/scheduler/due-runner';

export const maxDuration = 60;

export async function POST(request: Request) {
  const cronSecret = process.env.SCOUT_CRON_SECRET?.trim();
  const authHeader = request.headers.get('authorization') || '';

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json(
      { error: 'Supabase admin credentials not configured' },
      { status: 503 }
    );
  }

  const { data: users, error } = await admin.from('users').select('id');
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const results = [];
  for (const user of users ?? []) {
    const res = await runDueSchedulesForUser({
      userId: user.id,
      isDemo: false,
      useAdminClient: true,
    });
    results.push({ userId: user.id, ...res });
  }

  return NextResponse.json({ ok: true, results });
}

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getActiveSession } from '@/lib/auth/session';
import { ScoutRepository } from '@/lib/store/repository';
import { runDueSchedulesForUser } from '@/lib/scheduler/due-runner';

const UpdateScheduleSchema = z.object({
  campaignId: z.string().uuid(),
  enabled: z.boolean().optional(),
  execution_time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  timezone: z.string().min(2).max(80).optional(),
  daily_lead_target: z.number().int().min(1).max(500).optional(),
});

export async function GET() {
  const session = await getActiveSession();
  if (!session.authenticated || !session.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const repo = new ScoutRepository({
    userId: session.userId,
    isDemo: false,
  });
  const schedules = await repo.listSchedules();
  return NextResponse.json({ schedules });
}

export async function PATCH(request: Request) {
  const session = await getActiveSession();
  if (!session.authenticated || !session.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const parsed = UpdateScheduleSchema.parse(body);
    const repo = new ScoutRepository({
      userId: session.userId,
      isDemo: false,
    });
    const { campaignId, ...patch } = parsed;
    const schedule = await repo.upsertSchedule(campaignId, patch);
    await repo.updateCampaign(campaignId, {
      ...(patch.execution_time !== undefined ? { execution_time: patch.execution_time } : {}),
      ...(patch.timezone !== undefined ? { timezone: patch.timezone } : {}),
      ...(patch.daily_lead_target !== undefined
        ? { daily_lead_target: patch.daily_lead_target }
        : {}),
    });
    return NextResponse.json({ schedule });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update schedule' },
      { status: 400 }
    );
  }
}

export async function POST() {
  const session = await getActiveSession();
  if (!session.authenticated || !session.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const result = await runDueSchedulesForUser({
    userId: session.userId,
    isDemo: false,
  });
  return NextResponse.json({ ok: true, ...result });
}

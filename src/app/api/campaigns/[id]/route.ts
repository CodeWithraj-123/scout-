import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getActiveSession } from '@/lib/auth/session';
import { ScoutRepository } from '@/lib/store/repository';

const UpdateCampaignSchema = z.object({
  status: z.enum(['active', 'paused', 'archived']).optional(),
  daily_lead_target: z.number().int().min(1).max(500).optional(),
  execution_time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  timezone: z.string().min(2).max(80).optional(),
});

export async function GET(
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
  const campaign = await repo.getCampaign(id);
  if (!campaign) {
    return NextResponse.json({ error: 'Campaign not found' }, { status: 404 });
  }
  return NextResponse.json({ campaign });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getActiveSession();
  if (!session.authenticated || !session.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { id } = await context.params;
  try {
    const body = await request.json();
    const parsed = UpdateCampaignSchema.parse(body);
    const repo = new ScoutRepository({
      userId: session.userId,
      isDemo: false,
    });
    const campaign = await repo.updateCampaign(id, parsed);
    if (
      parsed.status !== undefined ||
      parsed.daily_lead_target !== undefined ||
      parsed.execution_time !== undefined ||
      parsed.timezone !== undefined
    ) {
      await repo.upsertSchedule(id, {
        ...(parsed.status !== undefined ? { enabled: parsed.status === 'active' } : {}),
        ...(parsed.daily_lead_target !== undefined
          ? { daily_lead_target: parsed.daily_lead_target }
          : {}),
        ...(parsed.execution_time !== undefined
          ? { execution_time: parsed.execution_time }
          : {}),
        ...(parsed.timezone !== undefined ? { timezone: parsed.timezone } : {}),
      });
    }
    return NextResponse.json({ campaign });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Update failed' },
      { status: 400 }
    );
  }
}

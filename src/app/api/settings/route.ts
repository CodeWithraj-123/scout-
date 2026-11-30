import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getActiveSession } from '@/lib/auth/session';
import { ScoutRepository } from '@/lib/store/repository';

const UpdateSettingsSchema = z.object({
  full_name: z.string().max(120).nullable().optional(),
  agency_name: z.string().min(1).max(120).optional(),
  default_timezone: z.string().min(2).max(80).optional(),
  default_execution_time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  default_daily_target: z.number().int().min(1).max(500).optional(),
  scoring_weights: z
    .object({
      opportunity: z.number().int().min(0).max(100),
      relevance: z.number().int().min(0).max(100),
      contact: z.number().int().min(0).max(100),
      confidence: z.number().int().min(0).max(100),
    })
    .optional(),
  theme: z.enum(['dark', 'light']).optional(),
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
  const profile = await repo.getProfile();
  return NextResponse.json({ profile });
}

export async function PATCH(request: Request) {
  const session = await getActiveSession();
  if (!session.authenticated || !session.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = UpdateSettingsSchema.parse(body);

    if (parsed.scoring_weights) {
      const sum =
        parsed.scoring_weights.opportunity +
        parsed.scoring_weights.relevance +
        parsed.scoring_weights.contact +
        parsed.scoring_weights.confidence;
      if (sum !== 100) {
        return NextResponse.json(
          { error: `Scoring weights must total 100 points (currently ${sum}).` },
          { status: 400 }
        );
      }
    }

    const repo = new ScoutRepository({
      userId: session.userId,
      isDemo: false,
    });
    const profile = await repo.updateProfile(parsed);
    return NextResponse.json({ profile });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update settings' },
      { status: 400 }
    );
  }
}

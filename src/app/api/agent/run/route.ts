import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getActiveSession } from '@/lib/auth/session';
import { ScoutRepository } from '@/lib/store/repository';
import { executeScoutAgentRun } from '@/agent/runner';
import { checkRateLimit } from '@/lib/security/rate-limit';

export const maxDuration = 60;

const RunAgentSchema = z.object({
  campaignId: z.string().uuid().optional(),
  niche: z.string().min(2).max(100).optional(),
  categories: z.array(z.string()).optional(),
  city: z.string().min(1).max(80).optional(),
  state: z.string().max(80).nullable().optional(),
  country: z.string().min(2).max(80).optional(),
  area: z.string().max(80).nullable().optional(),
  leadCount: z.number().int().min(1).max(200).optional(),
  websiteStatusPreference: z
    .enum([
      'any',
      'Official Website Found',
      'No Official Website Found',
      'Social Media Only',
      'Website Unreachable',
      'Website Needs Review',
      'Unable to Verify',
    ])
    .optional(),
  minLeadScore: z.number().int().min(0).max(100).optional(),
  maxSearchAttempts: z.number().int().min(1).max(25).optional(),
  maxApiBudget: z.number().int().min(5).max(500).optional(),
  preferredSources: z
    .array(z.enum(['osm_overpass', 'web_search', 'csv_import']))
    .optional(),
});

export async function POST(request: Request) {
  const session = await getActiveSession();
  if (!session.authenticated || !session.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const rl = checkRateLimit(`agent_run:${session.userId}`, 5, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded. Wait a moment before starting another SCOUT run.' },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const parsed = RunAgentSchema.parse(body);

    const repo = new ScoutRepository({
      userId: session.userId,
      isDemo: false,
    });

    let campaign = null;
    if (parsed.campaignId) {
      campaign = await repo.getCampaign(parsed.campaignId);
      if (!campaign) {
        return NextResponse.json({ error: 'Campaign not found' }, { status: 404 });
      }
    }

    const result = await executeScoutAgentRun({
      repo,
      isDemo: false,
      triggerType: campaign ? 'manual' : 'search',
      campaign,
      adHocConfig: campaign
        ? undefined
        : {
            niche: parsed.niche ?? 'Dental Clinics',
            categories: parsed.categories ?? [],
            city: parsed.city ?? 'New Delhi',
            state: parsed.state ?? null,
            country: parsed.country ?? 'India',
            area: parsed.area ?? null,
            leadCount: parsed.leadCount ?? 5,
            websiteStatusPreference: parsed.websiteStatusPreference ?? 'any',
            minLeadScore: parsed.minLeadScore ?? 50,
            maxSearchAttempts: parsed.maxSearchAttempts ?? 5,
            maxApiBudget: parsed.maxApiBudget ?? 40,
            preferredSources: parsed.preferredSources ?? ['osm_overpass'],
          },
      timeoutMs: 25_000,
    });

    const { eventsByRun } = await repo.listRunsWithEvents(10);

    return NextResponse.json({
      run: result.run,
      savedLeads: result.savedLeads,
      shortfallReason: result.shortfallReason ?? null,
      events: eventsByRun[result.run.id] ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to run SCOUT agent' },
      { status: 400 }
    );
  }
}

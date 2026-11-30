import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getActiveSession } from '@/lib/auth/session';
import { ScoutRepository } from '@/lib/store/repository';

const CreateCampaignSchema = z.object({
  name: z.string().min(2).max(120),
  niche: z.string().min(2).max(100),
  categories: z.array(z.string().min(1)).default([]),
  country: z.string().min(2).max(80),
  state: z.string().max(80).nullable().optional(),
  city: z.string().min(1).max(80),
  area: z.string().max(80).nullable().optional(),
  search_radius_km: z.number().int().min(1).max(100).nullable().optional(),
  daily_lead_target: z.number().int().min(1).max(500).default(10),
  min_rating: z.number().min(0).max(5).nullable().optional(),
  min_review_count: z.number().int().min(0).nullable().optional(),
  website_criteria: z
    .array(
      z.enum([
        'no_website',
        'redesign',
        'social_only',
        'ecommerce',
        'usability_issues',
      ])
    )
    .min(1)
    .default(['no_website', 'redesign', 'social_only']),
  preferred_sources: z
    .array(z.enum(['osm_overpass', 'web_search', 'csv_import']))
    .min(1)
    .default(['osm_overpass']),
  execution_time: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .default('08:00'),
  timezone: z.string().min(2).max(80).default('Asia/Kolkata'),
  max_search_attempts: z.number().int().min(1).max(50).default(8),
  max_api_budget: z.number().int().min(5).max(1000).default(60),
  status: z.enum(['active', 'paused', 'archived']).default('active'),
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
  const campaigns = await repo.listCampaigns();
  return NextResponse.json({ campaigns });
}

export async function POST(request: Request) {
  const session = await getActiveSession();
  if (!session.authenticated || !session.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = CreateCampaignSchema.parse(body);
    const repo = new ScoutRepository({
      userId: session.userId,
      isDemo: false,
    });
    const campaign = await repo.createCampaign({
      name: parsed.name,
      niche: parsed.niche,
      categories: parsed.categories,
      country: parsed.country,
      state: parsed.state ?? null,
      city: parsed.city,
      area: parsed.area ?? null,
      search_radius_km: parsed.search_radius_km ?? 10,
      daily_lead_target: parsed.daily_lead_target,
      min_rating: parsed.min_rating ?? null,
      min_review_count: parsed.min_review_count ?? null,
      website_criteria: parsed.website_criteria,
      preferred_sources: parsed.preferred_sources,
      execution_time: parsed.execution_time,
      timezone: parsed.timezone,
      max_search_attempts: parsed.max_search_attempts,
      max_api_budget: parsed.max_api_budget,
      status: parsed.status,
    });
    return NextResponse.json({ campaign }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Invalid campaign payload' },
      { status: 400 }
    );
  }
}

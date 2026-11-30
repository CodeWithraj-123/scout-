import { NextResponse } from 'next/server';
import { getActiveSession } from '@/lib/auth/session';
import { ScoutRepository } from '@/lib/store/repository';
import { parseCsvToCandidates } from '@/lib/providers/csv-import';
import {
  extractDomain,
  findDuplicateLead,
  normalizeAddress,
  normalizeBusinessName,
  normalizePhone,
} from '@/lib/dedup/normalize';
import { calculateLeadScore } from '@/lib/scoring/lead-scorer';
import { heuristicQualification } from '@/lib/ai/gemini-qualifier';
import { formatDateISO } from '@/lib/utils';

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
  return NextResponse.json({ leads });
}

export async function POST(request: Request) {
  const session = await getActiveSession();
  if (!session.authenticated || !session.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      csvText?: string;
      campaignId?: string | null;
      defaultCategory?: string;
    };

    if (!body.csvText?.trim()) {
      return NextResponse.json({ error: 'CSV content is required' }, { status: 400 });
    }

    const candidates = parseCsvToCandidates(
      body.csvText,
      body.defaultCategory || 'Imported Business'
    );
    if (candidates.length === 0) {
      return NextResponse.json(
        { error: 'No valid rows found. Ensure a "Business Name" or "Name" header exists.' },
        { status: 400 }
      );
    }

    const repo = new ScoutRepository({
      userId: session.userId,
      isDemo: false,
    });
    const existing = await repo.listLeads();
    const existingForDedup = [...existing];
    let importedCount = 0;
    let duplicateCount = 0;

    for (const candidate of candidates) {
      const dup = findDuplicateLead(
        {
          provider: candidate.provider,
          providerBusinessId: candidate.providerBusinessId,
          businessName: candidate.businessName,
          phone: candidate.phone,
          officialWebsite: candidate.listedWebsite,
          address: candidate.address,
          city: candidate.city,
        },
        existingForDedup
      );
      if (dup.isDuplicate) {
        duplicateCount++;
        continue;
      }

      const websiteStatus = candidate.listedWebsite
        ? 'Official Website Found'
        : candidate.socialUrls.length > 0
        ? 'Social Media Only'
        : 'Unable to Verify';

      const { totalScore, breakdown } = calculateLeadScore({
        candidate,
        targetNiche: candidate.category,
        targetCategories: [candidate.category],
        targetCriteria: ['no_website', 'redesign'],
        websiteStatus,
        confidenceScore: candidate.listedWebsite ? 75 : 55,
        audit: null,
      });

      const qual = heuristicQualification({
        candidate,
        niche: candidate.category,
        criteria: ['no_website', 'redesign'],
        websiteStatus,
        computedScore: totalScore,
        confidenceScore: candidate.listedWebsite ? 75 : 55,
        audit: null,
      });

      const saved = await repo.saveLeadWithAudit(
        {
          campaign_id: body.campaignId ?? null,
          business_name: candidate.businessName,
          normalized_name: normalizeBusinessName(candidate.businessName),
          category: candidate.category,
          address: candidate.address,
          normalized_address: normalizeAddress(candidate.address),
          city: candidate.city,
          state: candidate.state,
          country: candidate.country,
          phone: candidate.phone,
          normalized_phone: normalizePhone(candidate.phone),
          email: candidate.email,
          official_website: candidate.listedWebsite,
          website_domain: extractDomain(candidate.listedWebsite),
          website_status: websiteStatus,
          social_urls: candidate.socialUrls,
          listing_url: candidate.listingUrl,
          rating: candidate.rating,
          review_count: candidate.reviewCount,
          lead_score: totalScore,
          score_breakdown: breakdown,
          confidence_score: candidate.listedWebsite ? 75 : 55,
          qualification_status: 'qualified',
          opportunity_summary: qual.opportunity_summary,
          recommended_service: qual.recommended_service,
          website_audit_summary: 'Imported via CSV (live audit not yet run)',
          outreach_angle: qual.outreach_angle,
          outreach_whatsapp: qual.outreach_whatsapp,
          outreach_instagram: qual.outreach_instagram,
          outreach_email: qual.outreach_email,
          source_urls: candidate.listingUrl ? [candidate.listingUrl] : [],
          verification_evidence: { importedFromCsv: true },
          verified_at: new Date().toISOString(),
          discovery_date: formatDateISO(),
          lead_status: 'New',
          google_sheets_sync_status: 'pending',
          sheet_row_id: null,
        },
        {
          providerName: candidate.provider,
          providerBusinessId: candidate.providerBusinessId,
          listingUrl: candidate.listingUrl,
          rawAttribution: candidate.rawAttribution,
          rawPayload: candidate.rawPayload,
        },
        null
      );

      existingForDedup.push(saved);
      importedCount++;
    }

    return NextResponse.json({
      ok: true,
      importedCount,
      duplicateCount,
      totalRows: candidates.length,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'CSV import failed' },
      { status: 400 }
    );
  }
}

import type {
  AgentRun,
  Campaign,
  CandidateBusiness,
  DiscoveryProviderKey,
  Lead,
  ScoringWeights,
  WebsiteCriterion,
  WebsiteStatus,
} from '@/types/scout';
import { ScoutRepository } from '@/lib/store/repository';
import { getDiscoveryProviders } from '@/lib/providers';
import type { BusinessDiscoveryProvider } from '@/lib/providers/types';
import {
  deduplicateCandidatesBatch,
  extractDomain,
  findDuplicateLead,
  normalizeAddress,
  normalizeBusinessName,
  normalizePhone,
} from '@/lib/dedup/normalize';
import { verifyBusinessWebsite } from '@/lib/verification/website-verifier';
import { calculateLeadScore, DEFAULT_SCORING_WEIGHTS } from '@/lib/scoring/lead-scorer';
import { qualifyLeadWithGemini } from '@/lib/ai/gemini-qualifier';
import { syncLeadsToGoogleSheet } from '@/lib/sheets/google-sheets';
import { formatDateISO, redactSecrets } from '@/lib/utils';

export interface RunAgentInput {
  repo: ScoutRepository;
  isDemo?: boolean;
  customProviders?: BusinessDiscoveryProvider[];
  triggerType: 'manual' | 'scheduled' | 'search';
  campaign?: Campaign | null;
  scheduleId?: string | null;
  adHocConfig?: {
    niche: string;
    categories: string[];
    city: string;
    state?: string | null;
    country: string;
    area?: string | null;
    radiusKm?: number | null;
    leadCount: number;
    websiteStatusPreference?: WebsiteStatus | 'any';
    minLeadScore?: number;
    websiteCriteria?: WebsiteCriterion[];
    preferredSources?: DiscoveryProviderKey[];
    maxSearchAttempts?: number;
    maxApiBudget?: number;
  };
  timeoutMs?: number;
  onProgress?: (event: {
    step: string;
    message: string;
    stats: {
      discovered: number;
      qualified: number;
      duplicates: number;
      failedVerifications: number;
      apiCallsUsed: number;
    };
  }) => void;
}

export interface RunAgentResult {
  run: AgentRun;
  savedLeads: Lead[];
  shortfallReason?: string;
}

export function generateAdaptiveQueries(params: {
  niche: string;
  categories: string[];
  area?: string | null;
  city: string;
  state?: string | null;
  country: string;
  maxAttempts: number;
}): Array<{ text: string; categoryFocus: string; areaFocus: string | null }> {
  const queries: Array<{ text: string; categoryFocus: string; areaFocus: string | null }> = [];
  const cats = params.categories.length > 0 ? params.categories : [params.niche];

  if (params.area) {
    queries.push({
      text: `${params.niche} in ${params.area}, ${params.city}, ${params.country}`,
      categoryFocus: params.niche,
      areaFocus: params.area,
    });
  }

  for (const cat of cats) {
    queries.push({
      text: `${cat} in ${params.city}${params.state ? `, ${params.state}` : ''}, ${params.country}`,
      categoryFocus: cat,
      areaFocus: null,
    });
  }

  // Broader fallbacks if initial targeted queries yield too few new leads
  queries.push({
    text: `${params.niche} near ${params.city}, ${params.country}`,
    categoryFocus: params.niche,
    areaFocus: null,
  });

  if (params.state) {
    queries.push({
      text: `${params.niche} in ${params.state}, ${params.country}`,
      categoryFocus: params.niche,
      areaFocus: null,
    });
  }

  return queries.slice(0, Math.max(1, params.maxAttempts));
}

function matchesWebsitePreference(
  actual: WebsiteStatus,
  preference: WebsiteStatus | 'any' | undefined,
  criteria: WebsiteCriterion[]
): boolean {
  if (preference && preference !== 'any') {
    return actual === preference;
  }
  if (criteria.length === 0) return true;
  if (actual === 'No Official Website Found' && criteria.includes('no_website')) return true;
  if (actual === 'Social Media Only' && (criteria.includes('social_only') || criteria.includes('no_website'))) return true;
  if (actual === 'WebsiteNeedsReview' as never || actual === 'Website Needs Review') {
    return criteria.includes('redesign') || criteria.includes('usability_issues');
  }
  if (actual === 'Website Unreachable') {
    return criteria.includes('redesign') || criteria.includes('usability_issues');
  }
  if (actual === 'Unable to Verify') {
    return criteria.includes('no_website') || criteria.includes('redesign');
  }
  if (actual === 'Official Website Found') {
    return criteria.includes('ecommerce') || criteria.includes('redesign');
  }
  return true;
}

export async function executeScoutAgentRun(input: RunAgentInput): Promise<RunAgentResult> {
  const { repo, isDemo } = input;
  const campaign = input.campaign ?? null;
  const cfg = campaign
    ? {
        niche: campaign.niche,
        categories: campaign.categories,
        city: campaign.city,
        state: campaign.state,
        country: campaign.country,
        area: campaign.area,
        radiusKm: campaign.search_radius_km,
        leadCount: campaign.daily_lead_target,
        minRating: campaign.min_rating,
        minReviewCount: campaign.min_review_count,
        websiteStatusPreference: 'any' as const,
        minLeadScore: 50,
        websiteCriteria: campaign.website_criteria,
        preferredSources: campaign.preferred_sources,
        maxSearchAttempts: campaign.max_search_attempts,
        maxApiBudget: campaign.max_api_budget,
      }
    : {
        niche: input.adHocConfig?.niche ?? 'Dental Clinics',
        categories: input.adHocConfig?.categories ?? [],
        city: input.adHocConfig?.city ?? 'New Delhi',
        state: input.adHocConfig?.state ?? null,
        country: input.adHocConfig?.country ?? 'India',
        area: input.adHocConfig?.area ?? null,
        radiusKm: input.adHocConfig?.radiusKm ?? 10,
        leadCount: input.adHocConfig?.leadCount ?? 10,
        minRating: null,
        minReviewCount: null,
        websiteStatusPreference: input.adHocConfig?.websiteStatusPreference ?? 'any',
        minLeadScore: input.adHocConfig?.minLeadScore ?? 50,
        websiteCriteria: input.adHocConfig?.websiteCriteria ?? [
          'no_website',
          'redesign',
          'social_only',
          'usability_issues',
        ],
        preferredSources: input.adHocConfig?.preferredSources ?? ['osm_overpass'],
        maxSearchAttempts: input.adHocConfig?.maxSearchAttempts ?? 6,
        maxApiBudget: input.adHocConfig?.maxApiBudget ?? 50,
      };

  const startedAt = new Date().toISOString();
  const timeoutMs = input.timeoutMs ?? 120_000;
  const deadline = Date.now() + timeoutMs;

  const run = await repo.createRun({
    campaign_id: campaign?.id ?? null,
    schedule_id: input.scheduleId ?? null,
    trigger_type: input.triggerType,
    status: 'running',
    scheduled_for: input.triggerType === 'scheduled' ? startedAt : null,
    started_at: startedAt,
    completed_at: null,
    leads_requested: cfg.leadCount,
    leads_discovered: 0,
    qualified_leads: 0,
    duplicate_leads: 0,
    failed_verifications: 0,
    api_calls_used: 0,
    sheets_synced_count: 0,
    sheets_failed_count: 0,
    checkpoint: { attempt: 0 },
    summary: null,
    error_message: null,
    cancel_requested: false,
    lock_id: null,
  });

  const logEvent = async (
    stepName: string,
    eventType: 'info' | 'success' | 'warning' | 'error',
    message: string,
    metadata: Record<string, unknown> = {}
  ) => {
    const cleanMsg = redactSecrets(message);
    await repo.appendRunEvent(run.id, stepName, eventType, cleanMsg, metadata);
  };

  let leadsDiscovered = 0;
  let qualifiedLeadsCount = 0;
  let duplicateLeadsCount = 0;
  let failedVerifications = 0;
  let apiCallsUsed = 0;
  let sheetsSyncedCount = 0;
  let sheetsFailedCount = 0;
  const savedLeads: Lead[] = [];

  try {
    const [profile, existingLeads, providerKeysMap, integrations] = await Promise.all([
      repo.getProfile(),
      repo.listLeads(),
      repo.getProviderKeysForExistingLeads(),
      repo.listIntegrations(),
    ]);

    const weights: ScoringWeights = profile?.scoring_weights ?? DEFAULT_SCORING_WEIGHTS;
    const enabledProviders: Partial<Record<DiscoveryProviderKey, boolean>> = {};
    for (const integ of integrations) {
      enabledProviders[integ.provider_key as DiscoveryProviderKey] = integ.enabled;
    }

    const providers = getDiscoveryProviders({
      preferredSources: cfg.preferredSources,
      enabledProviders,
      customProviders: input.customProviders,
    });

    const queries = generateAdaptiveQueries({
      niche: cfg.niche,
      categories: cfg.categories,
      area: cfg.area,
      city: cfg.city,
      state: cfg.state,
      country: cfg.country,
      maxAttempts: cfg.maxSearchAttempts,
    });

    await logEvent(
      'plan_search',
      'info',
      `Planned ${queries.length} adaptive search step(s) targeting ${cfg.leadCount} leads for "${cfg.niche}" in ${cfg.city}, ${cfg.country}.`,
      { providers: providers.map((p) => p.key), isDemo }
    );

    const existingForDedup = existingLeads.map((l) => ({
      ...l,
      providerKeys: providerKeysMap.get(l.id) ?? [],
    }));

    let allowWebSearchLookup = enabledProviders['web_search'] !== false;
    let attemptIndex = 0;

    for (const q of queries) {
      attemptIndex++;
      if (savedLeads.length >= cfg.leadCount) break;
      if (apiCallsUsed >= cfg.maxApiBudget) {
        await logEvent('budget_limit', 'warning', `Stopped at configured API budget limit (${cfg.maxApiBudget}).`);
        break;
      }
      if (Date.now() > deadline) {
        await logEvent('timeout', 'warning', 'Stopped safely before execution timeout.');
        break;
      }

      const freshRun = await repo.getRun(run.id);
      if (freshRun?.cancel_requested) {
        await logEvent('cancelled', 'warning', 'Execution cancelled by user request.');
        await repo.updateRun(run.id, {
          status: 'cancelled',
          completed_at: new Date().toISOString(),
          leads_discovered: leadsDiscovered,
          qualified_leads: qualifiedLeadsCount,
          duplicate_leads: duplicateLeadsCount,
          failed_verifications: failedVerifications,
          api_calls_used: apiCallsUsed,
          summary: `Cancelled after discovering ${savedLeads.length} qualified lead(s).`,
        });
        return {
          run: (await repo.getRun(run.id)) ?? run,
          savedLeads,
          shortfallReason: 'Run was cancelled before reaching target.',
        };
      }

      const batchCandidates: CandidateBusiness[] = [];
      for (const provider of providers) {
        if (apiCallsUsed >= cfg.maxApiBudget) break;
        try {
          const result = await provider.discover({
            niche: cfg.niche,
            categories: [q.categoryFocus, ...cfg.categories],
            city: cfg.city,
            state: cfg.state,
            country: cfg.country,
            area: q.areaFocus,
            radiusKm: cfg.radiusKm,
            limit: Math.max(cfg.leadCount * 2, 12),
            searchQueryText: q.text,
            attempt: attemptIndex,
          });
          apiCallsUsed += result.apiCallsUsed;
          batchCandidates.push(...result.candidates);

          await logEvent(
            'discover',
            result.warning ? 'warning' : 'info',
            `Attempt ${attemptIndex}: "${q.text}" via ${provider.displayName} returned ${result.candidates.length} candidate(s).${result.warning ? ` Note: ${result.warning}` : ''}`,
            { provider: provider.key, count: result.candidates.length }
          );
        } catch (err) {
          await logEvent(
            'provider_error',
            'error',
            `Provider ${provider.displayName} failed on attempt ${attemptIndex}: ${err instanceof Error ? err.message : 'Unknown error'}`
          );
        }
      }

      const { unique: batchUnique, duplicatesRemoved: intraBatchDupes } =
        deduplicateCandidatesBatch(batchCandidates);
      duplicateLeadsCount += intraBatchDupes;
      leadsDiscovered += batchUnique.length;

      for (const candidate of batchUnique) {
        if (savedLeads.length >= cfg.leadCount) break;
        if (Date.now() > deadline) break;

        // Rating & review count gates where available
        if (
          cfg.minRating !== null &&
          cfg.minRating !== undefined &&
          candidate.rating !== null &&
          candidate.rating < cfg.minRating
        ) {
          continue;
        }
        if (
          cfg.minReviewCount !== null &&
          cfg.minReviewCount !== undefined &&
          candidate.reviewCount !== null &&
          candidate.reviewCount < cfg.minReviewCount
        ) {
          continue;
        }

        // Check duplicates against persisted leads
        const dupCheck = findDuplicateLead(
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

        if (dupCheck.isDuplicate) {
          duplicateLeadsCount++;
          continue;
        }

        // Verify website & audit
        let verification;
        try {
          if (apiCallsUsed >= cfg.maxApiBudget) {
            allowWebSearchLookup = false;
          }
          verification = await verifyBusinessWebsite(candidate, {
            isDemo: Boolean(isDemo),
            allowWebSearchLookup,
          });
          apiCallsUsed += verification.apiCallsUsed;
        } catch (err) {
          failedVerifications++;
          await logEvent(
            'verify_error',
            'warning',
            `Verification failed for ${candidate.businessName}: ${err instanceof Error ? err.message : 'Error'}`
          );
          continue;
        }

        // Re-check duplicate if verification discovered an official website domain
        if (verification.officialWebsite) {
          const domainDup = findDuplicateLead(
            {
              businessName: candidate.businessName,
              officialWebsite: verification.officialWebsite,
              address: candidate.address,
              city: candidate.city,
            },
            existingForDedup
          );
          if (domainDup.isDuplicate) {
            duplicateLeadsCount++;
            continue;
          }
        }

        // Check website status filter preference
        if (
          !matchesWebsitePreference(
            verification.websiteStatus,
            cfg.websiteStatusPreference,
            cfg.websiteCriteria
          )
        ) {
          continue;
        }

        const { totalScore, breakdown } = calculateLeadScore({
          candidate,
          targetNiche: cfg.niche,
          targetCategories: cfg.categories,
          targetCriteria: cfg.websiteCriteria,
          websiteStatus: verification.websiteStatus,
          confidenceScore: verification.confidenceScore,
          audit: verification.audit,
          weights,
        });

        const qualification = await qualifyLeadWithGemini({
          candidate,
          niche: cfg.niche,
          criteria: cfg.websiteCriteria,
          websiteStatus: verification.websiteStatus,
          computedScore: totalScore,
          confidenceScore: verification.confidenceScore,
          audit: verification.audit,
          isDemo: Boolean(isDemo),
        });

        if (qualification.usedAi) {
          apiCallsUsed += 1;
        }

        const finalScore = Math.round(
          totalScore * 0.65 + qualification.result.lead_score * 0.35
        );

        if (
          qualification.result.qualification_status === 'rejected' ||
          finalScore < (cfg.minLeadScore ?? 0)
        ) {
          await logEvent(
            'qualify_reject',
            'info',
            `Filtered out ${candidate.businessName} (score ${finalScore}, status: ${qualification.result.qualification_status}).`
          );
          continue;
        }

        const normName = normalizeBusinessName(candidate.businessName);
        const normPhone = normalizePhone(candidate.phone);
        const domain = extractDomain(verification.officialWebsite);
        const normAddress = normalizeAddress(candidate.address);
        const auditSummary = verification.audit
          ? verification.audit.issues_observed.length > 0
            ? verification.audit.issues_observed.join('; ')
            : 'Website reachable with no major issues flagged'
          : `No website audit performed (${verification.websiteStatus})`;

        const saved = await repo.saveLeadWithAudit(
          {
            campaign_id: campaign?.id ?? null,
            business_name: candidate.businessName,
            normalized_name: normName,
            category: candidate.category,
            address: candidate.address,
            normalized_address: normAddress,
            city: candidate.city,
            state: candidate.state,
            country: candidate.country,
            phone: candidate.phone,
            normalized_phone: normPhone,
            email: candidate.email,
            official_website: verification.officialWebsite,
            website_domain: domain,
            website_status: verification.websiteStatus,
            social_urls: verification.socialUrls,
            listing_url: candidate.listingUrl,
            rating: candidate.rating,
            review_count: candidate.reviewCount,
            lead_score: finalScore,
            score_breakdown: breakdown,
            confidence_score: verification.confidenceScore,
            qualification_status: qualification.result.qualification_status,
            opportunity_summary: qualification.result.opportunity_summary,
            recommended_service: qualification.result.recommended_service,
            website_audit_summary: auditSummary,
            outreach_angle: qualification.result.outreach_angle,
            outreach_whatsapp: qualification.result.outreach_whatsapp,
            outreach_instagram: qualification.result.outreach_instagram,
            outreach_email: qualification.result.outreach_email,
            source_urls: verification.sourceUrls,
            verification_evidence: {
              ...verification.verificationEvidence,
              usedAiModel: qualification.usedAi,
              aiNote: qualification.aiNote ?? null,
              supportingEvidence: qualification.result.supporting_evidence,
            },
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
          verification.audit
        );

        savedLeads.push(saved);
        qualifiedLeadsCount++;
        existingForDedup.push({
          ...saved,
          providerKeys: [`${candidate.provider}:${candidate.providerBusinessId}`],
        });

        await logEvent(
          'lead_saved',
          'success',
          `Saved qualified lead: ${saved.business_name} (${saved.website_status}, score ${saved.lead_score}).`,
          { leadId: saved.id, score: saved.lead_score }
        );

        await repo.updateRun(run.id, {
          leads_discovered: leadsDiscovered,
          qualified_leads: qualifiedLeadsCount,
          duplicate_leads: duplicateLeadsCount,
          failed_verifications: failedVerifications,
          api_calls_used: apiCallsUsed,
        });

        input.onProgress?.({
          step: 'save',
          message: `Saved ${saved.business_name}`,
          stats: {
            discovered: leadsDiscovered,
            qualified: qualifiedLeadsCount,
            duplicates: duplicateLeadsCount,
            failedVerifications,
            apiCallsUsed,
          },
        });
      }

      // Checkpoint after each query attempt
      await repo.updateRun(run.id, {
        leads_discovered: leadsDiscovered,
        qualified_leads: qualifiedLeadsCount,
        duplicate_leads: duplicateLeadsCount,
        failed_verifications: failedVerifications,
        api_calls_used: apiCallsUsed,
        checkpoint: {
          attempt: attemptIndex,
          lastQuery: q.text,
          savedCount: savedLeads.length,
        },
      });
    }

    // Step 16: Sync qualified leads to Google Sheets if configured and enabled
    const sheetsInteg = integrations.find((i) => i.provider_key === 'google_sheets');
    const spreadsheetId =
      (sheetsInteg?.config?.spreadsheetId as string | undefined)?.trim() ||
      process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim() ||
      '';
    const worksheetName =
      (sheetsInteg?.config?.worksheetName as string | undefined)?.trim() ||
      process.env.GOOGLE_SHEETS_WORKSHEET_NAME?.trim() ||
      'SCOUT Leads';
    const autoSync = sheetsInteg ? Boolean(sheetsInteg.enabled && sheetsInteg.config?.autoSync !== false) : Boolean(spreadsheetId);

    if (savedLeads.length > 0 && !isDemo && autoSync && spreadsheetId) {
      const leadsWithCampaignName = savedLeads.map((l) => ({
        ...l,
        campaign_name: campaign?.name ?? 'Manual Search',
      }));
      const syncResult = await syncLeadsToGoogleSheet({
        spreadsheetId,
        worksheetName,
        leads: leadsWithCampaignName,
      });

      for (const leadId of syncResult.syncedLeadIds) {
        const rowNum = syncResult.rowMap[leadId];
        await repo.updateLead(leadId, {
          google_sheets_sync_status: 'synced',
          sheet_row_id: rowNum ? String(rowNum) : null,
        });
        await repo.recordSheetSync({
          lead_id: leadId,
          run_id: run.id,
          spreadsheet_id: spreadsheetId,
          worksheet_name: worksheetName,
          status: 'synced',
          row_number: rowNum ?? null,
          attempt_count: 1,
          error_message: null,
          synced_at: new Date().toISOString(),
        });
        sheetsSyncedCount++;
      }

      for (const fail of syncResult.failedLeadIds) {
        await repo.updateLead(fail.leadId, { google_sheets_sync_status: 'failed' });
        await repo.recordSheetSync({
          lead_id: fail.leadId,
          run_id: run.id,
          spreadsheet_id: spreadsheetId,
          worksheet_name: worksheetName,
          status: 'failed',
          row_number: null,
          attempt_count: 3,
          error_message: fail.error,
          synced_at: null,
        });
        sheetsFailedCount++;
      }

      await logEvent(
        'sheets_sync',
        syncResult.ok ? 'success' : 'warning',
        syncResult.ok
          ? `Synchronized ${sheetsSyncedCount} lead(s) to Google Sheets (${worksheetName}).`
          : `Google Sheets sync error: ${syncResult.error ?? 'Unknown error'}`
      );
    }

    const shortfall = savedLeads.length < cfg.leadCount;
    const shortfallReason = shortfall
      ? `Discovered and verified ${savedLeads.length} of ${cfg.leadCount} requested leads after ${attemptIndex} search attempt(s). Fewer new qualifying businesses were available within the configured providers, deduplication filters, and API budget.`
      : undefined;

    const finalStatus: AgentRun['status'] =
      savedLeads.length === 0 && leadsDiscovered === 0
        ? 'partial'
        : shortfall
        ? 'partial'
        : 'completed';

    const summary = shortfallReason
      ? shortfallReason
      : `Completed target: saved ${savedLeads.length} qualified lead(s), skipped ${duplicateLeadsCount} duplicate(s), used ${apiCallsUsed} API call(s).`;

    await logEvent('complete', shortfall ? 'warning' : 'success', summary);

    const updatedRun = await repo.updateRun(run.id, {
      status: finalStatus,
      completed_at: new Date().toISOString(),
      leads_discovered: leadsDiscovered,
      qualified_leads: qualifiedLeadsCount,
      duplicate_leads: duplicateLeadsCount,
      failed_verifications: failedVerifications,
      api_calls_used: apiCallsUsed,
      sheets_synced_count: sheetsSyncedCount,
      sheets_failed_count: sheetsFailedCount,
      summary,
    });

    return {
      run: updatedRun ?? run,
      savedLeads,
      shortfallReason,
    };
  } catch (err) {
    const errMessage = redactSecrets(
      err instanceof Error ? err.message : 'Agent execution error'
    );
    await logEvent('fatal_error', 'error', errMessage);
    const failedRun = await repo.updateRun(run.id, {
      status: 'failed',
      completed_at: new Date().toISOString(),
      leads_discovered: leadsDiscovered,
      qualified_leads: qualifiedLeadsCount,
      duplicate_leads: duplicateLeadsCount,
      failed_verifications: failedVerifications,
      api_calls_used: apiCallsUsed,
      error_message: errMessage,
      summary: `Run failed: ${errMessage}`,
    });
    return {
      run: failedRun ?? run,
      savedLeads,
      shortfallReason: errMessage,
    };
  }
}

import type {
  CandidateBusiness,
  ScoreBreakdown,
  ScoringWeights,
  WebsiteAudit,
  WebsiteCriterion,
  WebsiteStatus,
} from '@/types/scout';

export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  opportunity: 40,
  relevance: 25,
  contact: 20,
  confidence: 15,
};

export interface ScoreInput {
  candidate: CandidateBusiness;
  targetNiche: string;
  targetCategories: string[];
  targetCriteria: WebsiteCriterion[];
  websiteStatus: WebsiteStatus;
  confidenceScore: number;
  audit: Omit<WebsiteAudit, 'id' | 'lead_id' | 'user_id' | 'audited_at'> | null;
  weights?: ScoringWeights;
}

export function calculateLeadScore(input: ScoreInput): {
  totalScore: number;
  breakdown: ScoreBreakdown;
} {
  const weights = input.weights ?? DEFAULT_SCORING_WEIGHTS;
  const reasons: string[] = [];

  // 1. Website Development Opportunity (up to weights.opportunity, default 40)
  let opportunityRatio = 0.25;
  switch (input.websiteStatus) {
    case 'No Official Website Found':
      opportunityRatio = 1.0;
      reasons.push('No official website discovered — strong new-build opportunity');
      break;
    case 'Social Media Only':
      opportunityRatio = 0.95;
      reasons.push('Relies solely on social media without an official domain');
      break;
    case 'Website Unreachable':
      opportunityRatio = 0.85;
      reasons.push('Listed website is currently unreachable or returning errors');
      break;
    case 'Website Needs Review': {
      const issues = input.audit?.issues_observed.length ?? 2;
      opportunityRatio = Math.min(0.85, 0.45 + issues * 0.1);
      reasons.push(`Website audit observed ${issues} usability/technical issue(s)`);
      break;
    }
    case 'Unable to Verify':
      opportunityRatio = 0.65;
      reasons.push('Listing omitted website; external verification pending');
      break;
    case 'Official Website Found': {
      const issues = input.audit?.issues_observed.length ?? 0;
      if (input.targetCriteria.includes('ecommerce') && issues > 0) {
        opportunityRatio = 0.5;
        reasons.push('Official site present; potential e-commerce or conversion upgrade');
      } else {
        opportunityRatio = Math.min(0.45, 0.15 + issues * 0.1);
        reasons.push('Official website is active with minimal observed issues');
      }
      break;
    }
  }
  const opportunity = Math.round(weights.opportunity * opportunityRatio);

  // 2. Business Relevance & Activity (up to weights.relevance, default 25)
  const haystack = `${input.candidate.businessName} ${input.candidate.category}`.toLowerCase();
  const terms = [input.targetNiche, ...input.targetCategories]
    .join(' ')
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2);
  const matchedTerms = terms.filter((t) => haystack.includes(t)).length;
  let relevanceRatio = matchedTerms > 0 ? 0.65 : 0.35;
  if (input.candidate.rating && input.candidate.rating >= 4.0) {
    relevanceRatio += 0.15;
  }
  if (input.candidate.reviewCount && input.candidate.reviewCount >= 15) {
    relevanceRatio += 0.2;
  } else if (input.candidate.address) {
    relevanceRatio += 0.1;
  }
  relevanceRatio = Math.min(1, relevanceRatio);
  const relevance = Math.round(weights.relevance * relevanceRatio);
  reasons.push(
    matchedTerms > 0
      ? `Matches target niche (${input.candidate.category})`
      : `Partial category relevance (${input.candidate.category})`
  );

  // 3. Public Contact Availability (up to weights.contact, default 20)
  let contactRatio = 0;
  const contactChannels: string[] = [];
  if (input.candidate.phone) {
    contactRatio += 0.55;
    contactChannels.push('phone');
  }
  if (input.candidate.email) {
    contactRatio += 0.35;
    contactChannels.push('email');
  }
  if (input.candidate.socialUrls.length > 0) {
    contactRatio += 0.2;
    contactChannels.push('social profile');
  }
  contactRatio = Math.min(1, contactRatio);
  const contact = Math.round(weights.contact * contactRatio);
  reasons.push(
    contactChannels.length > 0
      ? `Public contact channels available: ${contactChannels.join(', ')}`
      : 'No public phone, email, or social link found in listing'
  );

  // 4. Verification Confidence (up to weights.confidence, default 15)
  const confidenceRatio = Math.max(0, Math.min(1, input.confidenceScore / 100));
  const confidence = Math.round(weights.confidence * confidenceRatio);
  reasons.push(`Verification confidence estimated at ${input.confidenceScore}%`);

  const totalScore = Math.max(
    0,
    Math.min(100, opportunity + relevance + contact + confidence)
  );

  const priority: ScoreBreakdown['priority'] =
    totalScore >= 80 ? 'High' : totalScore >= 60 ? 'Medium' : 'Low';

  return {
    totalScore,
    breakdown: {
      opportunity,
      relevance,
      contact,
      confidence,
      reasons,
      priority,
    },
  };
}

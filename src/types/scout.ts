export type WebsiteStatus =
  | 'Official Website Found'
  | 'No Official Website Found'
  | 'Social Media Only'
  | 'Website Unreachable'
  | 'Website Needs Review'
  | 'Unable to Verify';

export type LeadStatus =
  | 'New'
  | 'To Contact'
  | 'Contacted'
  | 'Follow-up'
  | 'Interested'
  | 'Not Interested'
  | 'Converted'
  | 'Archived';

export type QualificationStatus = 'qualified' | 'needs_review' | 'rejected';

export type WebsiteCriterion =
  | 'no_website'
  | 'redesign'
  | 'social_only'
  | 'ecommerce'
  | 'usability_issues';

export type DiscoveryProviderKey =
  | 'osm_overpass'
  | 'web_search'
  | 'csv_import';

export type CampaignStatus = 'active' | 'paused' | 'archived';

export type AgentRunStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'partial'
  | 'failed'
  | 'cancelled';

export type SheetSyncStatus = 'pending' | 'synced' | 'failed' | 'skipped';

export interface ScoringWeights {
  opportunity: number; // default 40
  relevance: number;   // default 25
  contact: number;     // default 20
  confidence: number;  // default 15
}

export interface ScoreBreakdown {
  opportunity: number;
  relevance: number;
  contact: number;
  confidence: number;
  reasons: string[];
  priority: 'High' | 'Medium' | 'Low';
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  agency_name: string;
  default_timezone: string;
  default_execution_time: string;
  default_daily_target: number;
  scoring_weights: ScoringWeights;
  theme: 'dark' | 'light';
  created_at: string;
  updated_at: string;
}

export interface Campaign {
  id: string;
  user_id: string;
  name: string;
  niche: string;
  categories: string[];
  country: string;
  state: string | null;
  city: string;
  area: string | null;
  search_radius_km: number | null;
  daily_lead_target: number;
  min_rating: number | null;
  min_review_count: number | null;
  website_criteria: WebsiteCriterion[];
  preferred_sources: DiscoveryProviderKey[];
  execution_time: string;
  timezone: string;
  max_search_attempts: number;
  max_api_budget: number;
  status: CampaignStatus;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface ScheduleRecord {
  id: string;
  campaign_id: string;
  user_id: string;
  enabled: boolean;
  execution_time: string;
  timezone: string;
  daily_lead_target: number;
  lock_token: string | null;
  locked_until: string | null;
  last_scheduled_for: string | null;
  last_run_at: string | null;
  next_run_at: string | null;
  created_at: string;
  updated_at: string;
  campaign?: Campaign;
}

export interface WebsiteAudit {
  id: string;
  lead_id: string;
  user_id: string;
  target_url: string;
  final_url: string | null;
  reachable: boolean;
  status_code: number | null;
  https_available: boolean;
  has_viewport_meta: boolean | null;
  page_title: string | null;
  meta_description: string | null;
  contact_visible: boolean | null;
  response_time_ms: number | null;
  has_clear_cta: boolean | null;
  has_booking_or_enquiry: boolean | null;
  broken_links_count: number;
  issues_observed: string[];
  audit_evidence: Record<string, unknown>;
  audited_at: string;
}

export interface LeadSource {
  id: string;
  lead_id: string;
  user_id: string;
  provider_name: DiscoveryProviderKey;
  provider_business_id: string;
  listing_url: string | null;
  raw_attribution: string | null;
  raw_payload: Record<string, unknown>;
  discovered_at: string;
}

export interface LeadNote {
  id: string;
  lead_id: string;
  user_id: string;
  content: string;
  created_at: string;
  updated_at: string;
}

export interface Lead {
  id: string;
  user_id: string;
  campaign_id: string | null;
  is_demo: boolean;
  business_name: string;
  normalized_name: string;
  category: string;
  address: string | null;
  normalized_address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  phone: string | null;
  normalized_phone: string | null;
  email: string | null;
  official_website: string | null;
  website_domain: string | null;
  website_status: WebsiteStatus;
  social_urls: string[];
  listing_url: string | null;
  rating: number | null;
  review_count: number | null;
  lead_score: number;
  score_breakdown: ScoreBreakdown;
  confidence_score: number;
  qualification_status: QualificationStatus;
  opportunity_summary: string | null;
  recommended_service: string | null;
  website_audit_summary: string | null;
  outreach_angle: string | null;
  outreach_whatsapp: string | null;
  outreach_instagram: string | null;
  outreach_email: string | null;
  source_urls: string[];
  verification_evidence: Record<string, unknown>;
  verified_at: string | null;
  discovery_date: string;
  lead_status: LeadStatus;
  google_sheets_sync_status: SheetSyncStatus;
  sheet_row_id: string | null;
  created_at: string;
  updated_at: string;
  campaign_name?: string;
}

export interface AgentRun {
  id: string;
  user_id: string;
  campaign_id: string | null;
  schedule_id: string | null;
  trigger_type: 'manual' | 'scheduled' | 'search';
  status: AgentRunStatus;
  is_demo: boolean;
  scheduled_for: string | null;
  started_at: string;
  completed_at: string | null;
  leads_requested: number;
  leads_discovered: number;
  qualified_leads: number;
  duplicate_leads: number;
  failed_verifications: number;
  api_calls_used: number;
  sheets_synced_count: number;
  sheets_failed_count: number;
  checkpoint: Record<string, unknown>;
  summary: string | null;
  error_message: string | null;
  cancel_requested: boolean;
  lock_id: string | null;
  created_at: string;
  campaign_name?: string;
}

export interface AgentRunEvent {
  id: string;
  run_id: string;
  user_id: string;
  step_name: string;
  event_type: 'info' | 'success' | 'warning' | 'error';
  message: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface IntegrationRecord {
  id: string;
  user_id: string;
  provider_key: string;
  display_name: string;
  enabled: boolean;
  config: Record<string, unknown>;
  status: 'connected' | 'unconfigured' | 'error' | 'rate_limited';
  last_tested_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface SheetSyncRecord {
  id: string;
  user_id: string;
  lead_id: string;
  run_id: string | null;
  spreadsheet_id: string;
  worksheet_name: string;
  status: 'synced' | 'failed';
  row_number: number | null;
  attempt_count: number;
  error_message: string | null;
  synced_at: string | null;
  created_at: string;
}

export interface CandidateBusiness {
  provider: DiscoveryProviderKey;
  providerBusinessId: string;
  businessName: string;
  category: string;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  phone: string | null;
  email: string | null;
  listedWebsite: string | null;
  socialUrls: string[];
  listingUrl: string | null;
  rating: number | null;
  reviewCount: number | null;
  rawAttribution: string;
  rawPayload: Record<string, unknown>;
}

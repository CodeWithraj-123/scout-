-- SCOUT Autonomous AI Lead Generation Agent
-- Complete PostgreSQL / Supabase Schema Migration
-- Includes all 11 required tables, RLS policies, indexes, and deduplication constraints.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. USERS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  agency_name TEXT DEFAULT 'SCOUT Agency',
  default_timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  default_execution_time TEXT NOT NULL DEFAULT '08:00',
  default_daily_target INTEGER NOT NULL DEFAULT 10 CHECK (default_daily_target BETWEEN 1 AND 500),
  scoring_weights JSONB NOT NULL DEFAULT '{"opportunity": 40, "relevance": 25, "contact": 20, "confidence": 15}'::jsonb,
  theme TEXT NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. CAMPAIGNS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  niche TEXT NOT NULL,
  categories TEXT[] NOT NULL DEFAULT '{}',
  country TEXT NOT NULL,
  state TEXT,
  city TEXT NOT NULL,
  area TEXT,
  search_radius_km INTEGER DEFAULT 10 CHECK (search_radius_km IS NULL OR (search_radius_km >= 1 AND search_radius_km <= 100)),
  daily_lead_target INTEGER NOT NULL DEFAULT 10 CHECK (daily_lead_target BETWEEN 1 AND 500),
  min_rating NUMERIC(2,1) CHECK (min_rating IS NULL OR (min_rating >= 0 AND min_rating <= 5)),
  min_review_count INTEGER CHECK (min_review_count IS NULL OR min_review_count >= 0),
  website_criteria TEXT[] NOT NULL DEFAULT ARRAY['no_website', 'redesign', 'social_only', 'ecommerce', 'usability_issues'],
  preferred_sources TEXT[] NOT NULL DEFAULT ARRAY['osm_overpass'],
  execution_time TEXT NOT NULL DEFAULT '08:00',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  max_search_attempts INTEGER NOT NULL DEFAULT 8 CHECK (max_search_attempts BETWEEN 1 AND 50),
  max_api_budget INTEGER NOT NULL DEFAULT 60 CHECK (max_api_budget BETWEEN 5 AND 1000),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'archived')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 3. SCHEDULES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  execution_time TEXT NOT NULL DEFAULT '08:00',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  daily_lead_target INTEGER NOT NULL DEFAULT 10 CHECK (daily_lead_target BETWEEN 1 AND 500),
  lock_token TEXT,
  locked_until TIMESTAMPTZ,
  last_scheduled_for DATE,
  last_run_at TIMESTAMPTZ,
  next_run_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (campaign_id)
);

-- ============================================================================
-- 4. LEADS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES public.campaigns(id) ON DELETE SET NULL,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  business_name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  category TEXT NOT NULL,
  address TEXT,
  normalized_address TEXT,
  city TEXT,
  state TEXT,
  country TEXT,
  phone TEXT,
  normalized_phone TEXT,
  email TEXT,
  official_website TEXT,
  website_domain TEXT,
  website_status TEXT NOT NULL CHECK (
    website_status IN (
      'Official Website Found',
      'No Official Website Found',
      'Social Media Only',
      'Website Unreachable',
      'Website Needs Review',
      'Unable to Verify'
    )
  ),
  social_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  listing_url TEXT,
  rating NUMERIC(2,1),
  review_count INTEGER,
  lead_score INTEGER NOT NULL DEFAULT 0 CHECK (lead_score BETWEEN 0 AND 100),
  score_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
  confidence_score INTEGER NOT NULL DEFAULT 0 CHECK (confidence_score BETWEEN 0 AND 100),
  qualification_status TEXT NOT NULL DEFAULT 'qualified' CHECK (qualification_status IN ('qualified', 'needs_review', 'rejected')),
  opportunity_summary TEXT,
  recommended_service TEXT,
  website_audit_summary TEXT,
  outreach_angle TEXT,
  outreach_whatsapp TEXT,
  outreach_instagram TEXT,
  outreach_email TEXT,
  source_urls TEXT[] NOT NULL DEFAULT '{}',
  verification_evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
  verified_at TIMESTAMPTZ,
  discovery_date DATE NOT NULL DEFAULT CURRENT_DATE,
  lead_status TEXT NOT NULL DEFAULT 'New' CHECK (
    lead_status IN (
      'New',
      'To Contact',
      'Contacted',
      'Follow-up',
      'Interested',
      'Not Interested',
      'Converted',
      'Archived'
    )
  ),
  google_sheets_sync_status TEXT NOT NULL DEFAULT 'pending' CHECK (
    google_sheets_sync_status IN ('pending', 'synced', 'failed', 'skipped')
  ),
  sheet_row_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Duplicate prevention unique partial indexes (scoped by user_id & is_demo so demo never collides with real)
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_dedup_phone
  ON public.leads (user_id, is_demo, normalized_phone)
  WHERE normalized_phone IS NOT NULL AND normalized_phone <> '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_dedup_domain
  ON public.leads (user_id, is_demo, website_domain)
  WHERE website_domain IS NOT NULL AND website_domain <> '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_dedup_name_address
  ON public.leads (user_id, is_demo, normalized_name, COALESCE(normalized_address, ''), COALESCE(city, ''));

-- ============================================================================
-- 5. LEAD SOURCES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.lead_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  provider_name TEXT NOT NULL,
  provider_business_id TEXT NOT NULL,
  listing_url TEXT,
  raw_attribution TEXT,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  discovered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, provider_name, provider_business_id)
);

-- ============================================================================
-- 6. WEBSITE AUDITS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.website_audits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  target_url TEXT NOT NULL,
  final_url TEXT,
  reachable BOOLEAN NOT NULL DEFAULT FALSE,
  status_code INTEGER,
  https_available BOOLEAN NOT NULL DEFAULT FALSE,
  has_viewport_meta BOOLEAN,
  page_title TEXT,
  meta_description TEXT,
  contact_visible BOOLEAN,
  response_time_ms INTEGER,
  has_clear_cta BOOLEAN,
  has_booking_or_enquiry BOOLEAN,
  broken_links_count INTEGER NOT NULL DEFAULT 0,
  issues_observed TEXT[] NOT NULL DEFAULT '{}',
  audit_evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
  audited_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 7. AGENT RUNS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.agent_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES public.campaigns(id) ON DELETE SET NULL,
  schedule_id UUID REFERENCES public.schedules(id) ON DELETE SET NULL,
  trigger_type TEXT NOT NULL DEFAULT 'manual' CHECK (trigger_type IN ('manual', 'scheduled', 'search')),
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('pending', 'running', 'completed', 'partial', 'failed', 'cancelled')),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  scheduled_for TIMESTAMPTZ,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  leads_requested INTEGER NOT NULL DEFAULT 10,
  leads_discovered INTEGER NOT NULL DEFAULT 0,
  qualified_leads INTEGER NOT NULL DEFAULT 0,
  duplicate_leads INTEGER NOT NULL DEFAULT 0,
  failed_verifications INTEGER NOT NULL DEFAULT 0,
  api_calls_used INTEGER NOT NULL DEFAULT 0,
  sheets_synced_count INTEGER NOT NULL DEFAULT 0,
  sheets_failed_count INTEGER NOT NULL DEFAULT 0,
  checkpoint JSONB NOT NULL DEFAULT '{}'::jsonb,
  summary TEXT,
  error_message TEXT,
  cancel_requested BOOLEAN NOT NULL DEFAULT FALSE,
  lock_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 8. AGENT RUN EVENTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.agent_run_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL REFERENCES public.agent_runs(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  step_name TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('info', 'success', 'warning', 'error')),
  message TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 9. INTEGRATIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  provider_key TEXT NOT NULL,
  display_name TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'unconfigured' CHECK (status IN ('connected', 'unconfigured', 'error', 'rate_limited')),
  last_tested_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, provider_key)
);

-- ============================================================================
-- 10. SHEET SYNC RECORDS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.sheet_sync_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  run_id UUID REFERENCES public.agent_runs(id) ON DELETE SET NULL,
  spreadsheet_id TEXT NOT NULL,
  worksheet_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('synced', 'failed')),
  row_number INTEGER,
  attempt_count INTEGER NOT NULL DEFAULT 1,
  error_message TEXT,
  synced_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 11. LEAD NOTES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.lead_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- INDEXES
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_campaigns_user_status ON public.campaigns(user_id, status);
CREATE INDEX IF NOT EXISTS idx_schedules_due ON public.schedules(enabled, next_run_at);
CREATE INDEX IF NOT EXISTS idx_leads_user_date ON public.leads(user_id, is_demo, discovery_date DESC);
CREATE INDEX IF NOT EXISTS idx_leads_campaign ON public.leads(campaign_id);
CREATE INDEX IF NOT EXISTS idx_leads_status ON public.leads(user_id, lead_status);
CREATE INDEX IF NOT EXISTS idx_leads_website_status ON public.leads(user_id, website_status);
CREATE INDEX IF NOT EXISTS idx_leads_score ON public.leads(user_id, lead_score DESC);
CREATE INDEX IF NOT EXISTS idx_lead_sources_lead ON public.lead_sources(lead_id);
CREATE INDEX IF NOT EXISTS idx_website_audits_lead ON public.website_audits(lead_id);
CREATE INDEX IF NOT EXISTS idx_agent_runs_user ON public.agent_runs(user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_run_events_run ON public.agent_run_events(run_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_sheet_sync_lead ON public.sheet_sync_records(lead_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lead_notes_lead ON public.lead_notes(lead_id, created_at DESC);

-- ============================================================================
-- UPDATED_AT TRIGGERS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN SELECT unnest(ARRAY['users', 'campaigns', 'schedules', 'leads', 'integrations', 'lead_notes'])
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_updated_at ON public.%s;', tbl, tbl);
    EXECUTE format('CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON public.%s FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', tbl, tbl);
  END LOOP;
END $$;

-- Automatically provision public.users profile on Supabase Auth signup
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.users (id, email, full_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', '')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

REVOKE EXECUTE ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA public TO authenticated, anon, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.users, public.campaigns, public.schedules, public.leads, public.lead_sources, public.website_audits, public.agent_runs, public.agent_run_events, public.integrations, public.sheet_sync_records, public.lead_notes TO authenticated;
GRANT ALL PRIVILEGES ON public.users, public.campaigns, public.schedules, public.leads, public.lead_sources, public.website_audits, public.agent_runs, public.agent_run_events, public.integrations, public.sheet_sync_records, public.lead_notes TO service_role;

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_audits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_run_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sheet_sync_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_notes ENABLE ROW LEVEL SECURITY;

-- Users policies
CREATE POLICY "Users view own profile" ON public.users FOR SELECT TO authenticated USING ((select auth.uid()) = id);
CREATE POLICY "Users update own profile" ON public.users FOR UPDATE TO authenticated USING ((select auth.uid()) = id) WITH CHECK ((select auth.uid()) = id);
CREATE POLICY "Users insert own profile" ON public.users FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = id);

-- Explicit TO authenticated ownership policies for user_id-owned tables
CREATE POLICY "Own campaigns all" ON public.campaigns FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Own schedules all" ON public.schedules FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Own leads all" ON public.leads FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Own lead_sources all" ON public.lead_sources FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Own website_audits all" ON public.website_audits FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Own agent_runs all" ON public.agent_runs FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Own agent_run_events all" ON public.agent_run_events FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Own integrations all" ON public.integrations FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Own sheet_sync_records all" ON public.sheet_sync_records FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Own lead_notes all" ON public.lead_notes FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

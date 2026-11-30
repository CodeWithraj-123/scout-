# SCOUT Architecture

## High-Level Stack

- **Frontend & API Layer:** Next.js App Router, TypeScript, Tailwind CSS, Lucide Icons, Recharts, Zod.
- **Database & Auth:** Supabase PostgreSQL with Row Level Security (RLS) and Supabase Auth.
- **AI Qualification:** Google GenAI SDK (`@google/genai`) with structured JSON + Zod validation.
- **Discovery Providers:** Modular `BusinessDiscoveryProvider` registry (`osm_overpass`, `google_places`, `web_search`, `csv_import`, `demo`).
- **Website Verification & Audit:** SSRF-guarded HTTP fetch + `cheerio` HTML inspection.
- **Sync:** Google Sheets API v4 (Service Account, `Lead ID`-keyed upsert).
- **Autonomous Runner & Scheduler:** `src/agent/runner.ts` invoked from Next.js API routes or standalone `scripts/run-agent.ts` via GitHub Actions.

## Database Schema (11 Tables)

Defined in [`supabase/migrations/001_initial_schema.sql`](./supabase/migrations/001_initial_schema.sql):

1. `users` — Profile, timezone/execution defaults, theme, and scoring weights.
2. `campaigns` — Niche, categories, target geography, daily target, criteria, sources, budgets.
3. `schedules` — Per-campaign daily execution schedule, lock token/expiry, last scheduled date.
4. `leads` — Verified business details, website status, scores, outreach drafts, CRM status, partial unique indexes for deduplication.
5. `lead_sources` — Provider attribution and unique `(user_id, provider_name, provider_business_id)` constraint.
6. `website_audits` — Observed HTTPS, HTTP status, viewport meta, title/description, contact visibility, CTA, response timing.
7. `agent_runs` — Run metrics, checkpoints, cancellation flag, API call usage, summary.
8. `agent_run_events` — Step-by-step audit trail of queries, discoveries, errors, and saves.
9. `integrations` — Non-secret provider configuration and test status.
10. `sheet_sync_records` — Audit log of Google Sheets row updates/appends and errors.
11. `lead_notes` — User CRM notes attached to leads.

## Security & Data Quality Controls

- **Row-Level Security:** All 11 tables enforce `auth.uid() = user_id` policies.
- **Demo Isolation:** Demo records carry `is_demo = true` and are strictly segregated from live `is_demo = false` records.
- **SSRF Protection (`src/lib/security/ssrf.ts`):** Blocks `localhost`, `.local`/`.internal` hostnames, IPv4/IPv6 loopback/private/link-local/metadata ranges (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`, `fc00::/7`, `fe80::/10`), and re-validates HTTP redirects.
- **Prompt Injection Defense:** External scraped/listing fields are stripped of control characters/delimiters and wrapped in `<untrusted_external_data>` XML blocks; Gemini outputs are Zod-validated and verified `website_status` cannot be overwritten by the model.
- **Secret Redaction:** `redactSecrets()` masks API keys, JWTs, PEM blocks, and Bearer tokens before writing event logs.
- **No Unsolicited Messaging:** Outreach drafts require manual review and copy-paste; SCOUT never auto-sends WhatsApp, Instagram, or email messages.

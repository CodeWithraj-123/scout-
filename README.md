# SCOUT — Autonomous AI Lead Generation Agent

**Discover. Qualify. Connect.**

SCOUT is an autonomous business discovery, website verification, and lead qualification agent built specifically for website development agencies.

## What SCOUT Does

1. Discovers local or niche businesses using permitted sources (OpenStreetMap & Overpass API, optional Google Places API, optional licensed web search APIs, or user-provided CSV imports).
2. Verifies whether each business has an official website (distinguishing official domains from social media profiles and directory listings, and never classifying a business as website-less solely because a listing omitted a URL).
3. Performs an SSRF-protected lightweight website audit (reachability, HTTPS, response timing, mobile viewport tag, metadata, contact visibility, CTAs, and booking/enquiry cues).
4. Qualifies and scores each business (`0–100`) using **Gemini API** (with Zod schema validation, prompt-injection delimiters, and deterministic fallback).
5. Prevents duplicates across runs and campaigns using provider IDs, normalized phone numbers, domains, and branch-aware name+address matching.
6. Stores leads in **Supabase PostgreSQL** (with Row Level Security) and synchronizes them to **Google Sheets** using stable `Lead ID` row matching.
7. Runs manually on-demand or automatically every morning (default `08:00 AM Asia/Kolkata`) via **GitHub Actions** and a standalone TypeScript runner.

## Quick Start

```bash
npm install
cp .env.example .env.local
npm run dev
```

Visit `http://localhost:3000/login`. You can sign in with Supabase Auth or click **Launch Demo Mode** to explore the full 11-page dashboard and agent lifecycle using isolated sample records without any API keys.

## Documentation Index

- [ARCHITECTURE.md](./ARCHITECTURE.md) — System design, database schema, security controls, and free-tier architecture.
- [AGENT_WORKFLOW.md](./AGENT_WORKFLOW.md) — How SCOUT implements Agentic AI concepts across its 20-step execution loop.
- [API_SETUP.md](./API_SETUP.md) — Obtaining free-tier keys for Supabase, Gemini, OSM Overpass, and optional search/places APIs.
- [GOOGLE_SHEETS_SETUP.md](./GOOGLE_SHEETS_SETUP.md) — Setting up a Google Cloud service account and spreadsheet sharing.
- [SCHEDULER_SETUP.md](./SCHEDULER_SETUP.md) — Configuring GitHub Actions daily scheduling and timezones.
- [FREE_DEPLOYMENT.md](./FREE_DEPLOYMENT.md) — Deploying on Vercel + Supabase + GitHub Actions with zero paid tiers.

## Known Limitations

- **Incomplete public directory data:** Community sources like OpenStreetMap do not include user ratings/reviews and may omit phone numbers or emails.
- **API quotas:** Free-tier Gemini, Google Places, and web search APIs enforce per-minute and daily quotas; SCOUT enforces configurable API budgets and bounded retries.
- **Scheduler timing:** Free GitHub Actions cron workflows may experience queuing delays and are not guaranteed to start at the exact minute.
- **Lead shortfalls:** SCOUT never invents businesses or contact info; if fewer verified qualifying leads exist than requested, it saves the actual discovered count and explains the shortfall.

# Free-Tier Deployment Guide

SCOUT is engineered to run end-to-end on zero-cost free tiers for personal agency use and learning.

## Recommended Free-Tier Stack

| Component | Service | Free-Tier Limits & Notes |
|---|---|---|
| Dashboard & API | Vercel Hobby | 100 GB bandwidth/mo; Hobby cron is limited to 1x/day so SCOUT uses GitHub Actions for scheduling. |
| Database & Auth | Supabase Free | 500 MB DB, 50,000 MAUs, RLS included. Inactive projects pause after 7 days of zero traffic (daily scheduled runs keep it active). |
| Scheduled Agent | GitHub Actions | Unmetered on public repos; 2,000 Linux mins/mo on private repos. |
| AI Qualification | Gemini API Free Tier | Free-tier eligible models (e.g., `gemini-2.5-flash`) with RPM/RPD caps; prompts may be reviewed on free tier. |
| Discovery | OSM & Overpass API | Free community infrastructure; SCOUT caches queries and stays well below fair-use guidelines. |
| Sync | Google Sheets API v4 | Free within 60 writes/min/user & 300 writes/min/project quotas. |

## Deployment Steps

1. **Supabase:**
   - Create a free Supabase project.
   - Open **SQL Editor** and run [`supabase/migrations/001_initial_schema.sql`](./supabase/migrations/001_initial_schema.sql).
   - Under **Authentication → Providers**, keep Email enabled.
2. **Vercel:**
   - Import the repository into Vercel.
   - Add all environment variables from `.env.example` (never expose `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, or Google service account keys with `NEXT_PUBLIC_`).
   - Deploy.
3. **GitHub Actions:**
   - Add the repository secrets listed in [SCHEDULER_SETUP.md](./SCHEDULER_SETUP.md).
4. **Test with 5 Leads First:**
   - Log in, open **Find Leads** (or create a test campaign with `daily_lead_target = 5`), run SCOUT, and verify Supabase + Google Sheets rows before scaling to 25–200 leads/day.

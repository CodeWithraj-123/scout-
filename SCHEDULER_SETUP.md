# Automatic Daily Scheduler Setup

SCOUT runs scheduled campaigns automatically every morning (default **08:00 AM Asia/Kolkata**) without requiring your laptop to stay switched on.

## How It Works

1. **GitHub Actions Cron (`.github/workflows/daily-scout.yml`):**
   - Triggers every 30 minutes (`*/30 * * * *`) on free `ubuntu-latest` runners.
   - Executes `npx tsx scripts/run-agent.ts --due` directly in GitHub Actions so long-running discovery/verification tasks are not constrained by Vercel Hobby serverless timeouts.
2. **Timezone-Aware Due Check (`src/lib/scheduler/due-runner.ts`):**
   - Checks each enabled schedule's `execution_time` against the current time in its configured `timezone`.
   - Verifies `last_scheduled_for !== today` and acquires a `lock_token` / `locked_until` lock so overlapping triggers never run the same campaign twice in one day.
3. **Optional HTTP Cron Endpoint (`POST /api/cron/run-due`):**
   - Protected by `Authorization: Bearer <SCOUT_CRON_SECRET>` for external cron services or manual triggers.

## Setup Steps

1. Push your SCOUT repository to GitHub.
2. In GitHub **Settings → Secrets and variables → Actions**, add:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `GEMINI_API_KEY`
   - `GOOGLE_SERVICE_ACCOUNT_EMAIL`
   - `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`
   - `GOOGLE_SHEETS_SPREADSHEET_ID`
   - Optional: `GOOGLE_PLACES_API_KEY`, `SERPER_API_KEY`, `TAVILY_API_KEY`, `BRAVE_SEARCH_API_KEY`
3. Test manually via GitHub **Actions → SCOUT Daily Scheduled Agent → Run workflow**.

## Important Free-Tier Scheduling Limitations

- **Queueing delays:** GitHub Actions `schedule` triggers on the free tier are best-effort and can be delayed by 5–30+ minutes during peak UTC hours.
- **Repository inactivity:** GitHub may automatically disable scheduled workflows on repositories with no commits/activity for 60 days; re-enable from the Actions tab if paused.
- **Private vs Public repos:** Public repositories have unmetered standard GitHub-hosted minutes; private repos on GitHub Free include **2,000 Linux minutes/month**.

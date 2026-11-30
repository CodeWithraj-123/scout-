# API Setup & Provider Limitations

## 1. Supabase (Required for Live Mode)

- Sign up at [supabase.com](https://supabase.com), create a project, and copy:
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY` (server-side & GitHub Actions only)
- Apply `supabase/migrations/001_initial_schema.sql` via the Supabase SQL Editor.

## 2. Gemini API (Free Tier)

- Generate an API key in [Google AI Studio](https://aistudio.google.com/).
- Set `GEMINI_API_KEY` and `GEMINI_MODEL=gemini-2.5-flash` (or your project's current free-tier Flash model).
- **Privacy note:** Under the Gemini API free tier, inputs/outputs may be used to improve Google products. Upgrade to a paid billing tier in Google AI Studio if strict data confidentiality is required.
- **Fallback:** If `GEMINI_API_KEY` is absent or rate-limited, SCOUT uses deterministic rule-based qualification and records `usedAiModel: false` in verification evidence.

## 3. OpenStreetMap & Overpass API (No Key Required)

- Enabled by default for business discovery (`osm_overpass`).
- Rate-limited and cached by SCOUT with ODbL attribution (`© OpenStreetMap contributors`).
- **Limitation:** OSM does not store business ratings or review counts, and many nodes lack email/phone tags.

## 4. Optional Google Places API

- Enable **Places API (New)** in Google Cloud and set `GOOGLE_PLACES_API_KEY`.
- Provides ratings and review counts where permitted; subject to Google Cloud billing/free monthly credit limits. SCOUT never forces paid usage if unset.

## 5. Optional Licensed Web Search API

- Configure **one** of `SERPER_API_KEY`, `TAVILY_API_KEY`, or `BRAVE_SEARCH_API_KEY` to allow SCOUT to verify whether businesses without a listed website actually have an unlisted official domain.
- When none is configured, SCOUT conservatively marks unlisted websites as `Unable to Verify` or `Social Media Only` (if social links exist) instead of falsely claiming no website exists.

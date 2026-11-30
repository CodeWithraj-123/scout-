# SCOUT Agentic AI Workflow

SCOUT implements a practical, single-loop autonomous agent (`src/agent/runner.ts`) focused on real business discovery rather than generic chat or unnecessary multi-agent complexity.

## How SCOUT Demonstrates Agentic AI Concepts

1. **Goal-Based Execution:** Each run starts with an explicit target (`daily_lead_target`, niche, geography, website criteria, minimum score) and tracks progress toward that goal.
2. **Planning:** `generateAdaptiveQueries()` builds an ordered query plan combining area-level, category-level, and broader regional queries.
3. **Tool Calling:** The agent dynamically invokes modular discovery providers (OSM Overpass, Google Places, Licensed Web Search), SSRF-safe HTTP website auditor, Gemini qualification API, Supabase persistence, and Google Sheets sync.
4. **Observation:** After each discovery batch, website check, and qualification step, the agent records concrete observations (`agent_run_events`) — candidate counts, HTTP status codes, missing viewport tags, duplicate matches, or provider errors.
5. **Decision-Making:** The agent filters candidates by rating/review thresholds, rejects low-relevance or low-score leads, classifies website statuses conservatively (`Unable to Verify` instead of guessing), and prioritizes leads (`0–100`).
6. **Adaptive Searching:** When initial narrow queries (e.g. specific area) yield duplicates or insufficient leads, SCOUT automatically advances to broader category variations and expanded OSM search radii until the target or execution budget is reached.
7. **Memory & Persistent State:** Leads, source IDs (`lead_sources`), audits, and run checkpoints are persisted in PostgreSQL so repeated runs remember previously discovered businesses and skip duplicates.
8. **Verification:** Listed URLs are actively checked and audited; missing listing URLs trigger optional licensed web search lookups rather than assuming a business lacks a website.
9. **Automation:** Timezone-aware scheduling triggers due campaigns daily via GitHub Actions (`scripts/run-agent.ts`).
10. **Error Recovery:** Bounded retries (`syncLeadsToGoogleSheet`), deterministic AI fallback (`heuristicQualification`), checkpoint updates after each attempt, API budget caps, execution timeouts, and user cancellation (`cancel_requested`) ensure safe partial completion.

/**
 * Standalone TypeScript Agent Runner for SCOUT
 * Used by GitHub Actions or CLI cron jobs for long-running and scheduled execution
 * without requiring a browser session or keeping a local laptop running.
 *
 * Usage:
 *   npx tsx scripts/run-agent.ts --due
 *   npx tsx scripts/run-agent.ts --campaign <campaign_uuid>
 */

import { createSupabaseAdminClient } from '../src/lib/supabase/admin';
import { ScoutRepository } from '../src/lib/store/repository';
import { executeScoutAgentRun } from '../src/agent/runner';
import { runDueSchedulesForUser } from '../src/lib/scheduler/due-runner';

async function main() {
  const args = process.argv.slice(2);
  const campaignArgIdx = args.indexOf('--campaign');
  const targetCampaignId = campaignArgIdx >= 0 ? args[campaignArgIdx + 1] : null;
  const runDue = args.includes('--due') || !targetCampaignId;

  const admin = createSupabaseAdminClient();
  if (!admin) {
    console.error(
      '[SCOUT Runner] NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for standalone execution.'
    );
    process.exit(1);
  }

  if (targetCampaignId) {
    const { data: campaign, error } = await admin
      .from('campaigns')
      .select('*')
      .eq('id', targetCampaignId)
      .single();

    if (error || !campaign) {
      console.error('[SCOUT Runner] Campaign not found:', error?.message);
      process.exit(1);
    }

    const repo = new ScoutRepository({
      userId: campaign.user_id,
      isDemo: Boolean(campaign.is_demo),
      useAdminClient: true,
    });

    const result = await executeScoutAgentRun({
      repo,
      isDemo: Boolean(campaign.is_demo),
      triggerType: 'scheduled',
      campaign,
      timeoutMs: 240_000,
    });

    console.log(
      JSON.stringify(
        {
          runId: result.run.id,
          status: result.run.status,
          qualifiedLeads: result.savedLeads.length,
          summary: result.run.summary,
        },
        null,
        2
      )
    );
    return;
  }

  if (runDue) {
    const { data: users, error } = await admin.from('users').select('id');
    if (error) {
      console.error('[SCOUT Runner] Failed to list users:', error.message);
      process.exit(1);
    }

    const reports = [];
    for (const user of users ?? []) {
      const report = await runDueSchedulesForUser({
        userId: user.id,
        isDemo: false,
        useAdminClient: true,
      });
      reports.push({ userId: user.id, ...report });
    }

    console.log(JSON.stringify({ checkedUsers: reports.length, reports }, null, 2));
  }
}

main().catch((err) => {
  console.error('[SCOUT Runner] Fatal error:', err instanceof Error ? err.message : err);
  process.exit(1);
});

import crypto from 'node:crypto';
import type { ScheduleRecord } from '@/types/scout';
import { formatTimeInZone } from '@/lib/utils';
import { ScoutRepository } from '@/lib/store/repository';
import { executeScoutAgentRun } from '@/agent/runner';
import type { BusinessDiscoveryProvider } from '@/lib/providers/types';

/**
 * Determines whether a schedule is currently due for today in its configured timezone.
 */
export function isScheduleDue(
  schedule: Pick<
    ScheduleRecord,
    'enabled' | 'execution_time' | 'timezone' | 'last_scheduled_for' | 'locked_until'
  >,
  now: Date = new Date()
): { due: boolean; localDate: string; localTime: string; reason: string } {
  const { date: localDate, time: localTime } = formatTimeInZone(
    now,
    schedule.timezone || 'Asia/Kolkata'
  );

  if (!schedule.enabled) {
    return { due: false, localDate, localTime, reason: 'Schedule disabled' };
  }

  if (schedule.locked_until && new Date(schedule.locked_until).getTime() > now.getTime()) {
    return { due: false, localDate, localTime, reason: 'Schedule locked by active run' };
  }

  if (schedule.last_scheduled_for === localDate) {
    return { due: false, localDate, localTime, reason: 'Already executed for today' };
  }

  const targetTime = schedule.execution_time || '08:00';
  if (localTime < targetTime) {
    return {
      due: false,
      localDate,
      localTime,
      reason: `Waiting until ${targetTime} (${schedule.timezone})`,
    };
  }

  return { due: true, localDate, localTime, reason: 'Due for execution' };
}

export async function runDueSchedulesForUser(params: {
  userId: string;
  isDemo: boolean;
  useAdminClient?: boolean;
  now?: Date;
  customProviders?: BusinessDiscoveryProvider[];
}): Promise<{
  checked: number;
  executed: number;
  skipped: Array<{ scheduleId: string; reason: string }>;
  runIds: string[];
}> {
  const repo = new ScoutRepository({
    userId: params.userId,
    isDemo: params.isDemo,
    useAdminClient: params.useAdminClient,
  });

  const now = params.now ?? new Date();
  const schedules = await repo.listSchedules();
  const skipped: Array<{ scheduleId: string; reason: string }> = [];
  const runIds: string[] = [];
  let executed = 0;

  for (const sched of schedules) {
    if (!sched.campaign || sched.campaign.status !== 'active') {
      skipped.push({ scheduleId: sched.id, reason: 'Campaign not active' });
      continue;
    }

    const check = isScheduleDue(sched, now);
    if (!check.due) {
      skipped.push({ scheduleId: sched.id, reason: check.reason });
      continue;
    }

    const lockToken = crypto.randomUUID();
    const lockUntil = new Date(now.getTime() + 10 * 60 * 1000).toISOString();

    await repo.upsertSchedule(sched.campaign_id, {
      lock_token: lockToken,
      locked_until: lockUntil,
    });

    try {
      const campaignWithTarget = {
        ...sched.campaign,
        daily_lead_target: sched.daily_lead_target || sched.campaign.daily_lead_target,
      };
      const result = await executeScoutAgentRun({
        repo,
        isDemo: params.isDemo,
        customProviders: params.customProviders,
        triggerType: 'scheduled',
        campaign: campaignWithTarget,
        scheduleId: sched.id,
      });

      runIds.push(result.run.id);
      executed++;

      await repo.upsertSchedule(sched.campaign_id, {
        lock_token: null,
        locked_until: null,
        last_scheduled_for: check.localDate,
        last_run_at: new Date().toISOString(),
        next_run_at: new Date(now.getTime() + 24 * 3600 * 1000).toISOString(),
      });
    } catch (err) {
      await repo.upsertSchedule(sched.campaign_id, {
        lock_token: null,
        locked_until: null,
      });
      skipped.push({
        scheduleId: sched.id,
        reason: err instanceof Error ? err.message : 'Execution error',
      });
    }
  }

  return {
    checked: schedules.length,
    executed,
    skipped,
    runIds,
  };
}

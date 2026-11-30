'use client';

import React, { useState, useEffect } from 'react';
import { Clock, Play, Info, CheckCircle2 } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
} from '@/components/ui/primitives';
import type { ScheduleRecord } from '@/types/scout';

export default function SchedulesPage() {
  const [schedules, setSchedules] = useState<ScheduleRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [runningDue, setRunningDue] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/schedules');
      const data = await res.json();
      if (Array.isArray(data.schedules)) setSchedules(data.schedules);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetch('/api/schedules')
      .then((res) => res.json())
      .then((data) => {
        if (active && Array.isArray(data.schedules)) setSchedules(data.schedules);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const updateSchedule = async (
    campaignId: string,
    patch: Partial<{
      enabled: boolean;
      execution_time: string;
      timezone: string;
      daily_lead_target: number;
    }>
  ) => {
    await fetch('/api/schedules', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ campaignId, ...patch }),
    });
    setNotice('Schedule updated.');
    await load();
  };

  const triggerDueCheck = async () => {
    setRunningDue(true);
    setNotice(null);
    try {
      const res = await fetch('/api/schedules', { method: 'POST' });
      const data = await res.json();
      setNotice(
        `Checked ${data.checked ?? 0} schedule(s): executed ${data.executed ?? 0}, skipped ${data.skipped?.length ?? 0}.`
      );
      await load();
    } finally {
      setRunningDue(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            Automatic Daily Schedules
          </h1>
          <p className="text-xs text-[var(--scout-muted)] mt-0.5">
            Runs unattended via GitHub Actions cron (default 08:00 AM Asia/Kolkata) without requiring your laptop to stay on.
          </p>
        </div>
        <Button size="sm" onClick={triggerDueCheck} disabled={runningDue}>
          <Play className="h-3.5 w-3.5" />
          {runningDue ? 'Checking Due Runs...' : 'Check & Run Due Schedules'}
        </Button>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 text-xs text-sky-200">
        <Info className="h-4 w-4 shrink-0 mt-0.5 text-sky-400" />
        <span>
          Free hosted schedulers (GitHub Actions / Vercel Hobby) may experience queuing delays and are not guaranteed to trigger at an exact minute. SCOUT uses timezone-aware due checks and database locks to prevent duplicate runs on delayed triggers.
        </span>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-[#A3E635]/30 bg-[#A3E635]/10 px-4 py-2.5 text-xs">
          <CheckCircle2 className="h-4 w-4 text-[var(--scout-accent)]" />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <div className="p-8 text-xs text-[var(--scout-muted)]">Loading schedules...</div>
      ) : schedules.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-xs text-[var(--scout-muted)]">
            No campaign schedules yet. Create a campaign to configure its daily schedule.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {schedules.map((s) => (
            <Card key={s.id}>
              <CardHeader>
                <div className="flex items-center gap-2.5">
                  <Clock className="h-4 w-4 text-[var(--scout-accent)]" />
                  <div>
                    <h2 className="text-sm font-semibold">
                      {s.campaign?.name ?? s.campaign_id}
                    </h2>
                    <p className="text-[11px] text-[var(--scout-muted)]">
                      Last scheduled date: {s.last_scheduled_for ?? 'Never'} • Last run:{' '}
                      {s.last_run_at ? new Date(s.last_run_at).toLocaleString() : 'Never'}
                    </p>
                  </div>
                </div>
                <Badge tone={s.enabled ? 'accent' : 'neutral'}>
                  {s.enabled ? 'Enabled' : 'Disabled'}
                </Badge>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end text-xs">
                <div className="space-y-1">
                  <label className="text-[11px] text-[var(--scout-muted)]">
                    Execution Time
                  </label>
                  <Input
                    type="time"
                    defaultValue={s.execution_time}
                    onBlur={(e) =>
                      e.target.value !== s.execution_time &&
                      updateSchedule(s.campaign_id, {
                        execution_time: e.target.value,
                      })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-[var(--scout-muted)]">
                    Timezone
                  </label>
                  <Input
                    defaultValue={s.timezone}
                    onBlur={(e) =>
                      e.target.value !== s.timezone &&
                      updateSchedule(s.campaign_id, { timezone: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-[var(--scout-muted)]">
                    Daily Lead Target
                  </label>
                  <Input
                    type="number"
                    min={1}
                    max={500}
                    defaultValue={s.daily_lead_target}
                    onBlur={(e) => {
                      const val = Number(e.target.value);
                      if (val > 0 && val !== s.daily_lead_target) {
                        updateSchedule(s.campaign_id, { daily_lead_target: val });
                      }
                    }}
                  />
                </div>
                <div className="flex gap-2">
                  <Button
                    variant={s.enabled ? 'secondary' : 'primary'}
                    size="sm"
                    className="w-full"
                    onClick={() =>
                      updateSchedule(s.campaign_id, { enabled: !s.enabled })
                    }
                  >
                    {s.enabled ? 'Disable Schedule' : 'Enable Schedule'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

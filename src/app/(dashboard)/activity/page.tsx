import React from 'react';
import { redirect } from 'next/navigation';
import { Activity } from 'lucide-react';
import { getActiveSession } from '@/lib/auth/session';
import { ScoutRepository } from '@/lib/store/repository';
import { Badge, Card, CardContent, CardHeader } from '@/components/ui/primitives';

export const dynamic = 'force-dynamic';

export default async function AgentActivityPage() {
  const session = await getActiveSession();
  if (!session.authenticated || !session.userId) {
    redirect('/login');
  }
  const repo = new ScoutRepository({
    userId: session.userId,
    isDemo: false,
  });
  const { runs, eventsByRun } = await repo.listRunsWithEvents(25);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">
          Agent Activity & Execution Logs
        </h1>
        <p className="text-xs text-[var(--scout-muted)] mt-0.5">
          Step-by-step execution history, adaptive queries, provider responses, and sync summaries.
        </p>
      </div>

      {runs.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center text-xs text-[var(--scout-muted)]">
            No agent runs recorded yet. Launch a run from Find Leads or Campaigns.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {runs.map((run) => {
            const events = eventsByRun[run.id] ?? [];
            return (
              <Card key={run.id}>
                <CardHeader>
                  <div className="flex items-center gap-2.5">
                    <Activity className="h-4 w-4 text-[var(--scout-accent)]" />
                    <div>
                      <h2 className="text-sm font-semibold">
                        {run.campaign_name ?? 'Manual Lead Search'}{' '}
                        <span className="text-xs font-normal text-[var(--scout-muted)]">
                          ({run.trigger_type})
                        </span>
                      </h2>
                      <p className="text-[11px] text-[var(--scout-muted)]">
                        Started {new Date(run.started_at).toLocaleString()}
                        {run.completed_at
                          ? ` • Completed ${new Date(run.completed_at).toLocaleString()}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <Badge
                    tone={
                      run.status === 'completed'
                        ? 'accent'
                        : run.status === 'failed'
                        ? 'danger'
                        : 'warning'
                    }
                  >
                    {run.status}
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 rounded-lg bg-[var(--scout-bg)] p-3 text-[11px]">
                    <div>
                      <span className="text-[var(--scout-muted)] block">Requested</span>
                      <strong>{run.leads_requested}</strong>
                    </div>
                    <div>
                      <span className="text-[var(--scout-muted)] block">Discovered</span>
                      <strong>{run.leads_discovered}</strong>
                    </div>
                    <div>
                      <span className="text-[var(--scout-muted)] block">Qualified</span>
                      <strong className="text-[var(--scout-accent)]">
                        {run.qualified_leads}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[var(--scout-muted)] block">Duplicates</span>
                      <strong>{run.duplicate_leads}</strong>
                    </div>
                    <div>
                      <span className="text-[var(--scout-muted)] block">Failed Verify</span>
                      <strong>{run.failed_verifications}</strong>
                    </div>
                    <div>
                      <span className="text-[var(--scout-muted)] block">Sheets Synced</span>
                      <strong>{run.sheets_synced_count}</strong>
                    </div>
                  </div>

                  {run.summary && (
                    <p className="text-xs text-[var(--scout-text)]">{run.summary}</p>
                  )}

                  {events.length > 0 && (
                    <div className="space-y-1.5 border-t border-[var(--scout-border)] pt-3 max-h-60 overflow-y-auto">
                      {events.map((evt) => (
                        <div
                          key={evt.id}
                          className="flex items-start gap-2 text-[11px]"
                        >
                          <span className="font-mono text-[10px] text-[var(--scout-muted)] shrink-0 pt-0.5">
                            {new Date(evt.created_at).toLocaleTimeString()}
                          </span>
                          <Badge
                            tone={
                              evt.event_type === 'success'
                                ? 'accent'
                                : evt.event_type === 'error'
                                ? 'danger'
                                : evt.event_type === 'warning'
                                ? 'warning'
                                : 'neutral'
                            }
                          >
                            {evt.step_name}
                          </Badge>
                          <span className="text-[var(--scout-muted)]">
                            {evt.message}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

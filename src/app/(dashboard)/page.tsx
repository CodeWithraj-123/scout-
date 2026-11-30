import React from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  Users,
  Sparkles,
  Globe,
  AlertTriangle,
  TrendingUp,
  Send,
  HeartHandshake,
  CheckCircle2,
  Target,
  Clock,
  Activity,
  FileSpreadsheet,
  ArrowUpRight,
} from 'lucide-react';
import { getActiveSession } from '@/lib/auth/session';
import { ScoutRepository } from '@/lib/store/repository';
import { formatDateISO } from '@/lib/utils';
import { Badge, Button, Card, CardContent, CardHeader } from '@/components/ui/primitives';
import { OverviewCharts } from '@/components/dashboard/OverviewCharts';

export const dynamic = 'force-dynamic';

export default async function OverviewDashboardPage() {
  const session = await getActiveSession();
  if (!session.authenticated || !session.userId) {
    redirect('/login');
  }
  const repo = new ScoutRepository({
    userId: session.userId,
    isDemo: false,
  });

  const [leads, campaigns, schedules, runsRes] = await Promise.all([
    repo.listLeads(),
    repo.listCampaigns(),
    repo.listSchedules(),
    repo.listRunsWithEvents(6),
  ]);

  const today = formatDateISO();
  const totalLeads = leads.length;
  const leadsToday = leads.filter((l) => l.discovery_date === today).length;
  const withoutWebsite = leads.filter(
    (l) =>
      l.website_status === 'No Official Website Found' ||
      l.website_status === 'Social Media Only'
  ).length;
  const needsReview = leads.filter(
    (l) =>
      l.website_status === 'Website Needs Review' ||
      l.website_status === 'Website Unreachable' ||
      l.website_status === 'Unable to Verify'
  ).length;
  const highPotential = leads.filter((l) => l.lead_score >= 80).length;
  const contacted = leads.filter((l) => l.lead_status === 'Contacted').length;
  const interested = leads.filter((l) => l.lead_status === 'Interested').length;
  const converted = leads.filter((l) => l.lead_status === 'Converted').length;
  const activeCampaigns = campaigns.filter((c) => c.status === 'active').length;

  const enabledSchedules = schedules
    .filter((s) => s.enabled)
    .sort((a, b) => (a.next_run_at ?? '9999').localeCompare(b.next_run_at ?? '9999'));
  const nextSchedule = enabledSchedules[0] ?? null;

  const lastRun = runsRes.runs[0] ?? null;
  const syncedCount = leads.filter((l) => l.google_sheets_sync_status === 'synced').length;
  const pendingSyncCount = leads.filter((l) => l.google_sheets_sync_status === 'pending').length;
  const failedSyncCount = leads.filter((l) => l.google_sheets_sync_status === 'failed').length;

  // Daily chart aggregation
  const byDate = new Map<string, number>();
  for (const l of leads) {
    byDate.set(l.discovery_date, (byDate.get(l.discovery_date) ?? 0) + 1);
  }
  const dailySeries = Array.from(byDate.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-14)
    .map(([date, count]) => ({ date: date.slice(5), count }));

  // Category aggregation
  const byCat = new Map<string, number>();
  for (const l of leads) {
    byCat.set(l.category, (byCat.get(l.category) ?? 0) + 1);
  }
  const categorySeries = Array.from(byCat.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, count]) => ({ name, count }));

  // Score buckets
  const scoreSeries = [
    {
      bucket: 'High (80–100)',
      count: leads.filter((l) => l.lead_score >= 80).length,
      color: '#A3E635',
    },
    {
      bucket: 'Medium (60–79)',
      count: leads.filter((l) => l.lead_score >= 60 && l.lead_score < 80).length,
      color: '#38BDF8',
    },
    {
      bucket: 'Low (<60)',
      count: leads.filter((l) => l.lead_score < 60).length,
      color: '#94A3B8',
    },
  ];

  const kpis = [
    { label: 'Total Leads', value: totalLeads, icon: Users },
    { label: 'Discovered Today', value: leadsToday, icon: Sparkles },
    { label: 'No Official Site / Social', value: withoutWebsite, icon: Globe },
    { label: 'Needs Website Review', value: needsReview, icon: AlertTriangle },
    { label: 'High Potential (80+)', value: highPotential, icon: TrendingUp },
    { label: 'Contacted', value: contacted, icon: Send },
    { label: 'Interested', value: interested, icon: HeartHandshake },
    { label: 'Converted', value: converted, icon: CheckCircle2 },
    { label: 'Active Campaigns', value: activeCampaigns, icon: Target },
    {
      label: 'Next Scheduled Run',
      value: nextSchedule ? `${nextSchedule.execution_time}` : 'None',
      sub: nextSchedule ? nextSchedule.timezone : 'No active schedule',
      icon: Clock,
    },
    {
      label: 'Last Agent Status',
      value: lastRun ? lastRun.status : 'Idle',
      sub: lastRun ? `${lastRun.qualified_leads} qualified` : 'No runs recorded',
      icon: Activity,
    },
    {
      label: 'Google Sheets Sync',
      value: `${syncedCount}/${totalLeads}`,
      sub:
        failedSyncCount > 0
          ? `${failedSyncCount} failed`
          : pendingSyncCount > 0
          ? `${pendingSyncCount} pending`
          : 'Up to date',
      icon: FileSpreadsheet,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Overview Dashboard</h1>
          <p className="text-xs text-[var(--scout-muted)] mt-0.5">
            Live database metrics for discovered, verified, and qualified leads.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/campaigns/new">
            <Button variant="secondary" size="sm">
              Create Campaign
            </Button>
          </Link>
          <Link href="/find-leads">
            <Button variant="primary" size="sm">
              Run SCOUT
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label} className="bg-[var(--scout-surface)]">
              <CardContent className="p-3.5">
                <div className="flex items-center justify-between text-[var(--scout-muted)]">
                  <span className="text-[11px] font-medium truncate">{kpi.label}</span>
                  <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--scout-accent)]" />
                </div>
                <div className="mt-2 text-lg font-semibold tracking-tight capitalize">
                  {kpi.value}
                </div>
                {kpi.sub && (
                  <p className="mt-0.5 text-[10px] text-[var(--scout-muted)] truncate">
                    {kpi.sub}
                  </p>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Charts */}
      <OverviewCharts
        dailySeries={dailySeries}
        categorySeries={categorySeries}
        scoreSeries={scoreSeries}
      />

      {/* Recent Leads & Recent Agent Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Card className="xl:col-span-2">
          <CardHeader>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--scout-muted)]">
              Recent Qualified Leads
            </h3>
            <Link
              href="/leads"
              className="inline-flex items-center gap-1 text-xs text-[var(--scout-accent)] hover:underline"
            >
              View all <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <div className="overflow-x-auto">
            {leads.length === 0 ? (
              <div className="p-8 text-center text-xs text-[var(--scout-muted)]">
                No leads discovered yet. Click <strong>Run SCOUT</strong> to launch your first discovery run.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--scout-border)] text-[var(--scout-muted)]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Business</th>
                    <th className="px-4 py-2.5 font-medium">Category</th>
                    <th className="px-4 py-2.5 font-medium">Website Status</th>
                    <th className="px-4 py-2.5 font-medium">Score</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--scout-border)]">
                  {leads.slice(0, 6).map((lead) => (
                    <tr
                      key={lead.id}
                      className="hover:bg-[var(--scout-surface-elevated)]/60 transition-colors"
                    >
                      <td className="px-4 py-2.5 font-medium">
                        <Link
                          href={`/leads/${lead.id}`}
                          className="hover:text-[var(--scout-accent)]"
                        >
                          {lead.business_name}
                        </Link>
                        <div className="text-[10px] text-[var(--scout-muted)]">
                          {[lead.city, lead.country].filter(Boolean).join(', ')}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-[var(--scout-muted)]">
                        {lead.category}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge
                          tone={
                            lead.website_status === 'No Official Website Found' ||
                            lead.website_status === 'Social Media Only'
                              ? 'accent'
                              : lead.website_status === 'Official Website Found'
                              ? 'neutral'
                              : 'warning'
                          }
                        >
                          {lead.website_status}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 font-semibold">{lead.lead_score}</td>
                      <td className="px-4 py-2.5">
                        <Badge tone="info">{lead.lead_status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--scout-muted)]">
              Recent Agent Activity
            </h3>
            <Link
              href="/activity"
              className="inline-flex items-center gap-1 text-xs text-[var(--scout-accent)] hover:underline"
            >
              Logs <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {runsRes.runs.length === 0 ? (
              <p className="text-xs text-[var(--scout-muted)] py-4 text-center">
                No agent executions recorded yet.
              </p>
            ) : (
              runsRes.runs.slice(0, 5).map((run) => (
                <div
                  key={run.id}
                  className="rounded-lg border border-[var(--scout-border)] bg-[var(--scout-bg)] p-3 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium truncate">
                      {run.campaign_name ?? 'Manual Search'}
                    </span>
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
                  </div>
                  <p className="text-[11px] text-[var(--scout-muted)] line-clamp-2">
                    {run.summary ?? 'Running discovery & verification...'}
                  </p>
                  <div className="flex items-center justify-between text-[10px] text-[var(--scout-muted)] pt-1">
                    <span>
                      {run.qualified_leads}/{run.leads_requested} leads
                    </span>
                    <span>{new Date(run.started_at).toLocaleString()}</span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

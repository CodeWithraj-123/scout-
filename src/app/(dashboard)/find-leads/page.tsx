'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Play,
  Square,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Radar,
  ExternalLink,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  Select,
} from '@/components/ui/primitives';
import type { AgentRun, AgentRunEvent, Campaign, Lead, WebsiteStatus } from '@/types/scout';

const PIPELINE_STEPS = [
  { key: 'plan_search', label: 'Planning search' },
  { key: 'discover', label: 'Discovering businesses' },
  { key: 'verify', label: 'Verifying websites' },
  { key: 'dedup', label: 'Checking duplicates' },
  { key: 'qualify', label: 'Qualifying leads' },
  { key: 'lead_saved', label: 'Saving results' },
  { key: 'sheets_sync', label: 'Synchronizing Google Sheets' },
];

export default function FindLeadsPage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>('');
  const [niche, setNiche] = useState('Dental Clinics');
  const [city, setCity] = useState('New Delhi');
  const [state, setState] = useState('Delhi');
  const [country, setCountry] = useState('India');
  const [area, setArea] = useState('');
  const [leadCount, setLeadCount] = useState(5);
  const [websitePref, setWebsitePref] = useState<WebsiteStatus | 'any'>('any');
  const [sourceMode, setSourceMode] = useState<'osm_overpass' | 'web_search' | 'both'>('osm_overpass');
  const [minScore, setMinScore] = useState(55);
  const [maxAttempts, setMaxAttempts] = useState(5);
  const [maxBudget, setMaxBudget] = useState(40);
  const [running, setRunning] = useState(false);
  const [activePhase, setActivePhase] = useState<number>(-1);
  const [runResult, setRunResult] = useState<{
    run: AgentRun;
    savedLeads: Lead[];
    shortfallReason: string | null;
    events: AgentRunEvent[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/campaigns')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.campaigns)) setCampaigns(d.campaigns);
      })
      .catch(() => {});
  }, []);

  const handleRunScout = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setRunResult(null);
    setRunning(true);
    setActivePhase(0);

    const phaseTimer = setInterval(() => {
      setActivePhase((prev) => (prev < PIPELINE_STEPS.length - 1 ? prev + 1 : prev));
    }, 1800);

    try {
      const payload = selectedCampaignId
        ? { campaignId: selectedCampaignId }
        : {
            niche,
            categories: [niche],
            city,
            state: state || null,
            country,
            area: area || null,
            leadCount,
            websiteStatusPreference: websitePref,
            minLeadScore: minScore,
            maxSearchAttempts: maxAttempts,
            maxApiBudget: maxBudget,
            preferredSources:
              sourceMode === 'both'
                ? ['osm_overpass', 'web_search']
                : [sourceMode],
          };

      const res = await fetch('/api/agent/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Agent execution failed');
      }

      setActivePhase(PIPELINE_STEPS.length);
      setRunResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Execution failed');
    } finally {
      clearInterval(phaseTimer);
      setRunning(false);
    }
  };

  const handleCancel = async () => {
    if (runResult?.run?.id) {
      await fetch(`/api/agent/runs/${runResult.run.id}/cancel`, { method: 'POST' });
    }
    setRunning(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Find Leads</h1>
          <p className="text-xs text-[var(--scout-muted)] mt-0.5">
            Run an autonomous discovery, website verification, and AI qualification cycle.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card className="lg:col-span-1">
          <CardHeader>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--scout-muted)]">
              Search Configuration
            </h2>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleRunScout} className="space-y-3.5">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--scout-muted)]">
                  Run Existing Campaign (Optional)
                </label>
                <Select
                  value={selectedCampaignId}
                  onChange={(e) => setSelectedCampaignId(e.target.value)}
                >
                  <option value="">Custom Ad-hoc Search</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.daily_lead_target} leads)
                    </option>
                  ))}
                </Select>
              </div>

              {!selectedCampaignId && (
                <>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[var(--scout-muted)]">
                      Business Niche
                    </label>
                    <Input
                      required
                      value={niche}
                      onChange={(e) => setNiche(e.target.value)}
                      placeholder="e.g. Dental Clinics, Beauty Salons"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[var(--scout-muted)]">
                        City
                      </label>
                      <Input
                        required
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[var(--scout-muted)]">
                        Country
                      </label>
                      <Input
                        required
                        value={country}
                        onChange={(e) => setCountry(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[var(--scout-muted)]">
                        State / Region
                      </label>
                      <Input
                        value={state}
                        onChange={(e) => setState(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[var(--scout-muted)]">
                        Specific Area
                      </label>
                      <Input
                        value={area}
                        onChange={(e) => setArea(e.target.value)}
                        placeholder="e.g. South Delhi"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[var(--scout-muted)]">
                        Lead Target
                      </label>
                      <Select
                        value={String(leadCount)}
                        onChange={(e) => setLeadCount(Number(e.target.value))}
                      >
                        <option value="5">5 (Quick Test)</option>
                        <option value="10">10</option>
                        <option value="25">25</option>
                        <option value="50">50</option>
                        <option value="100">100</option>
                        <option value="200">200</option>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[var(--scout-muted)]">
                        Min Lead Score
                      </label>
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        value={minScore}
                        onChange={(e) => setMinScore(Number(e.target.value))}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[var(--scout-muted)]">
                      Website Status Preference
                    </label>
                    <Select
                      value={websitePref}
                      onChange={(e) =>
                        setWebsitePref(e.target.value as WebsiteStatus | 'any')
                      }
                    >
                      <option value="any">Any Opportunity</option>
                      <option value="No Official Website Found">
                        No Official Website Found
                      </option>
                      <option value="Social Media Only">Social Media Only</option>
                      <option value="Website Needs Review">Website Needs Review</option>
                      <option value="Website Unreachable">Website Unreachable</option>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[var(--scout-muted)]">
                      Discovery Source
                    </label>
                    <Select
                      value={sourceMode}
                      onChange={(e) =>
                        setSourceMode(
                          e.target.value as 'osm_overpass' | 'web_search' | 'both'
                        )
                      }
                    >
                      <option value="osm_overpass">
                        OpenStreetMap (Unlimited ₹0)
                      </option>
                      <option value="web_search">
                        Google Maps via Serper (Needs SERPER_API_KEY)
                      </option>
                      <option value="both">
                        Both (OpenStreetMap + Serper)
                      </option>
                    </Select>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[var(--scout-muted)]">
                        Max Search Attempts
                      </label>
                      <Input
                        type="number"
                        min={1}
                        max={25}
                        value={maxAttempts}
                        onChange={(e) => setMaxAttempts(Number(e.target.value))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-[var(--scout-muted)]">
                        Max API Budget
                      </label>
                      <Input
                        type="number"
                        min={5}
                        max={500}
                        value={maxBudget}
                        onChange={(e) => setMaxBudget(Number(e.target.value))}
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="flex items-center gap-2 pt-2">
                <Button type="submit" className="flex-1" disabled={running}>
                  {running ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Running SCOUT...
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" /> Run SCOUT
                    </>
                  )}
                </Button>
                {running && (
                  <Button type="button" variant="danger" onClick={handleCancel}>
                    <Square className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </form>
          </CardContent>
        </Card>

        <div className="lg:col-span-2 space-y-4">
          {/* Pipeline Status */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Radar
                  className={`h-4 w-4 text-[var(--scout-accent)] ${
                    running ? 'animate-spin' : ''
                  }`}
                />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--scout-muted)]">
                  Agent Execution Pipeline
                </h2>
              </div>
              {runResult && (
                <Badge
                  tone={
                    runResult.run.status === 'completed'
                      ? 'accent'
                      : runResult.run.status === 'failed'
                      ? 'danger'
                      : 'warning'
                  }
                >
                  {runResult.run.status}
                </Badge>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                {PIPELINE_STEPS.map((step, idx) => {
                  const done = activePhase > idx || (!running && runResult !== null);
                  const active = running && activePhase === idx;
                  return (
                    <div
                      key={step.key}
                      className={`rounded-lg border p-2.5 text-[11px] transition-colors ${
                        active
                          ? 'border-[var(--scout-accent)] bg-[#A3E635]/10 text-[var(--scout-text)]'
                          : done
                          ? 'border-[#A3E635]/30 bg-[var(--scout-bg)] text-[var(--scout-text)]'
                          : 'border-[var(--scout-border)] bg-[var(--scout-bg)] text-[var(--scout-muted)]'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-mono text-[10px]">0{idx + 1}</span>
                        {active ? (
                          <Loader2 className="h-3 w-3 animate-spin text-[var(--scout-accent)]" />
                        ) : done ? (
                          <CheckCircle2 className="h-3 w-3 text-[var(--scout-accent)]" />
                        ) : null}
                      </div>
                      <p className="font-medium leading-tight">{step.label}</p>
                    </div>
                  );
                })}
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {runResult && (
                <div className="rounded-lg border border-[var(--scout-border)] bg-[var(--scout-bg)] p-3.5 space-y-2 text-xs">
                  <div className="flex flex-wrap gap-4">
                    <span>
                      Discovered: <strong>{runResult.run.leads_discovered}</strong>
                    </span>
                    <span>
                      Qualified & Saved:{' '}
                      <strong className="text-[var(--scout-accent)]">
                        {runResult.run.qualified_leads}
                      </strong>
                    </span>
                    <span>
                      Duplicates Skipped:{' '}
                      <strong>{runResult.run.duplicate_leads}</strong>
                    </span>
                    <span>
                      API Calls: <strong>{runResult.run.api_calls_used}</strong>
                    </span>
                  </div>
                  {runResult.shortfallReason && (
                    <p className="text-amber-300 text-[11px]">
                      {runResult.shortfallReason}
                    </p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Discovered Leads */}
          {runResult && (
            <Card>
              <CardHeader>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--scout-muted)]">
                  Saved Leads From This Run ({runResult.savedLeads.length})
                </h3>
                <Link
                  href="/leads"
                  className="text-xs text-[var(--scout-accent)] hover:underline"
                >
                  Open All Leads
                </Link>
              </CardHeader>
              <div className="overflow-x-auto">
                {runResult.savedLeads.length === 0 ? (
                  <p className="p-6 text-center text-xs text-[var(--scout-muted)]">
                    No new qualifying leads were added in this run. Check the event log below for details.
                  </p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--scout-border)] text-[var(--scout-muted)]">
                      <tr>
                        <th className="px-4 py-2.5">Business</th>
                        <th className="px-4 py-2.5">Website Status</th>
                        <th className="px-4 py-2.5">Contact</th>
                        <th className="px-4 py-2.5">Score</th>
                        <th className="px-4 py-2.5">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--scout-border)]">
                      {runResult.savedLeads.map((lead) => (
                        <tr key={lead.id}>
                          <td className="px-4 py-2.5 font-medium">
                            {lead.business_name}
                            <div className="text-[10px] text-[var(--scout-muted)]">
                              {lead.recommended_service}
                            </div>
                          </td>
                          <td className="px-4 py-2.5">
                            <Badge tone="accent">{lead.website_status}</Badge>
                          </td>
                          <td className="px-4 py-2.5 text-[var(--scout-muted)]">
                            {lead.phone || lead.email || '—'}
                          </td>
                          <td className="px-4 py-2.5 font-semibold">
                            {lead.lead_score}
                          </td>
                          <td className="px-4 py-2.5">
                            <Link
                              href={`/leads/${lead.id}`}
                              className="inline-flex items-center gap-1 text-[var(--scout-accent)] hover:underline"
                            >
                              Inspect <ExternalLink className="h-3 w-3" />
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </Card>
          )}

          {/* Execution Event Feed */}
          {runResult && runResult.events.length > 0 && (
            <Card>
              <CardHeader>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--scout-muted)]">
                  Execution Event Log
                </h3>
              </CardHeader>
              <CardContent className="space-y-2 max-h-72 overflow-y-auto">
                {runResult.events.map((evt) => (
                  <div
                    key={evt.id}
                    className="flex items-start gap-2.5 text-xs border-b border-[var(--scout-border)]/50 pb-2 last:border-none"
                  >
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
                    <span className="flex-1 text-[var(--scout-text)]">
                      {evt.message}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

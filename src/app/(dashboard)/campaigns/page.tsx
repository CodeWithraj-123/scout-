'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Play, Plus, Pause, Archive, Loader2 } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
} from '@/components/ui/primitives';
import type { Campaign } from '@/types/scout';

export default function CampaignsPage() {
  const router = useRouter();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/campaigns');
      const data = await res.json();
      if (Array.isArray(data.campaigns)) setCampaigns(data.campaigns);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetch('/api/campaigns')
      .then((res) => res.json())
      .then((data) => {
        if (active && Array.isArray(data.campaigns)) setCampaigns(data.campaigns);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const toggleStatus = async (c: Campaign, nextStatus: Campaign['status']) => {
    await fetch(`/api/campaigns/${c.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    await load();
  };

  const runNow = async (c: Campaign) => {
    setRunningId(c.id);
    setNotice(null);
    try {
      const res = await fetch('/api/agent/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaignId: c.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice(data.error || 'Run failed');
      } else {
        setNotice(
          `Campaign "${c.name}" finished (${data.run.status}): ${data.run.qualified_leads} qualified lead(s) saved.`
        );
        router.refresh();
      }
    } finally {
      setRunningId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Campaigns</h1>
          <p className="text-xs text-[var(--scout-muted)] mt-0.5">
            Configure target niches, locations, daily targets, and data sources.
          </p>
        </div>
        <Link href="/campaigns/new">
          <Button size="sm">
            <Plus className="h-4 w-4" /> Create Campaign
          </Button>
        </Link>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#A3E635]/30 bg-[#A3E635]/10 px-4 py-2.5 text-xs text-[var(--scout-text)]">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-xs text-[var(--scout-muted)]">Loading campaigns...</div>
      ) : campaigns.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center space-y-3">
            <p className="text-sm font-medium">No campaigns configured yet</p>
            <p className="text-xs text-[var(--scout-muted)]">
              Create your first campaign (e.g., Dental Clinics in Delhi or Beauty Salons in Dubai).
            </p>
            <Link href="/campaigns/new">
              <Button size="sm">Create First Campaign</Button>
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {campaigns.map((c) => (
            <Card key={c.id} className="flex flex-col justify-between">
              <CardHeader>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold truncate">{c.name}</h2>
                  <p className="text-[11px] text-[var(--scout-muted)] truncate">
                    {c.niche} • {[c.area, c.city, c.country].filter(Boolean).join(', ')}
                  </p>
                </div>
                <Badge
                  tone={
                    c.status === 'active'
                      ? 'accent'
                      : c.status === 'paused'
                      ? 'warning'
                      : 'neutral'
                  }
                >
                  {c.status}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-md bg-[var(--scout-bg)] p-2">
                    <span className="text-[var(--scout-muted)] block">Daily Target</span>
                    <strong>{c.daily_lead_target} leads</strong>
                  </div>
                  <div className="rounded-md bg-[var(--scout-bg)] p-2">
                    <span className="text-[var(--scout-muted)] block">Schedule</span>
                    <strong>
                      {c.execution_time} ({c.timezone})
                    </strong>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1">
                  {c.preferred_sources.map((src) => (
                    <Badge key={src} tone="neutral">
                      {src}
                    </Badge>
                  ))}
                  {c.website_criteria.slice(0, 3).map((cr) => (
                    <Badge key={cr} tone="info">
                      {cr.replace(/_/g, ' ')}
                    </Badge>
                  ))}
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-[var(--scout-border)]">
                  <Button
                    size="sm"
                    className="flex-1"
                    disabled={runningId === c.id}
                    onClick={() => runNow(c)}
                  >
                    {runningId === c.id ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Running...
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" /> Run Now
                      </>
                    )}
                  </Button>
                  {c.status === 'active' ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => toggleStatus(c, 'paused')}
                      title="Pause campaign"
                    >
                      <Pause className="h-3.5 w-3.5" />
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => toggleStatus(c, 'active')}
                      title="Activate campaign"
                    >
                      <Play className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  {c.status !== 'archived' && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => toggleStatus(c, 'archived')}
                      title="Archive campaign"
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

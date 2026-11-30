'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Search,
  Download,
  Upload,
  FileSpreadsheet,
  ExternalLink,
  Phone,
  Mail,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  Select,
  Textarea,
} from '@/components/ui/primitives';
import type { Campaign, Lead, LeadStatus, WebsiteStatus } from '@/types/scout';

const LEAD_STATUSES: LeadStatus[] = [
  'New',
  'To Contact',
  'Contacted',
  'Follow-up',
  'Interested',
  'Not Interested',
  'Converted',
  'Archived',
];

const WEBSITE_STATUSES: WebsiteStatus[] = [
  'No Official Website Found',
  'Social Media Only',
  'Website Needs Review',
  'Website Unreachable',
  'Official Website Found',
  'Unable to Verify',
];

export default function AllLeadsPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [nicheFilter, setNicheFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [campaignFilter, setCampaignFilter] = useState('');
  const [websiteFilter, setWebsiteFilter] = useState('');
  const [scoreFilter, setScoreFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [sortBy, setSortBy] = useState<'score_desc' | 'date_desc' | 'name_asc'>('score_desc');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // CSV Import drawer
  const [showImport, setShowImport] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [importing, setImporting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [leadsRes, campRes] = await Promise.all([
        fetch('/api/leads'),
        fetch('/api/campaigns'),
      ]);
      const leadsJson = await leadsRes.json();
      const campJson = await campRes.json();
      if (Array.isArray(leadsJson.leads)) setLeads(leadsJson.leads);
      if (Array.isArray(campJson.campaigns)) setCampaigns(campJson.campaigns);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([fetch('/api/leads'), fetch('/api/campaigns')])
      .then(async ([leadsRes, campRes]) => {
        const leadsJson = await leadsRes.json();
        const campJson = await campRes.json();
        if (!active) return;
        if (Array.isArray(leadsJson.leads)) setLeads(leadsJson.leads);
        if (Array.isArray(campJson.campaigns)) setCampaigns(campJson.campaigns);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredLeads = useMemo(() => {
    let list = [...leads];
    const q = search.toLowerCase().trim();
    if (q) {
      list = list.filter(
        (l) =>
          l.business_name.toLowerCase().includes(q) ||
          (l.city ?? '').toLowerCase().includes(q) ||
          l.category.toLowerCase().includes(q) ||
          (l.phone ?? '').toLowerCase().includes(q)
      );
    }
    if (nicheFilter) {
      list = list.filter((l) => l.category === nicheFilter);
    }
    if (locationFilter) {
      list = list.filter((l) => (l.city ?? '') === locationFilter);
    }
    if (campaignFilter) {
      list = list.filter((l) => l.campaign_id === campaignFilter);
    }
    if (websiteFilter) {
      list = list.filter((l) => l.website_status === websiteFilter);
    }
    if (statusFilter) {
      list = list.filter((l) => l.lead_status === statusFilter);
    }
    if (dateFilter) {
      list = list.filter((l) => l.discovery_date === dateFilter);
    }
    if (scoreFilter === 'high') list = list.filter((l) => l.lead_score >= 80);
    if (scoreFilter === 'medium')
      list = list.filter((l) => l.lead_score >= 60 && l.lead_score < 80);
    if (scoreFilter === 'low') list = list.filter((l) => l.lead_score < 60);

    list.sort((a, b) => {
      if (sortBy === 'score_desc') return b.lead_score - a.lead_score;
      if (sortBy === 'name_asc') return a.business_name.localeCompare(b.business_name);
      return b.discovery_date.localeCompare(a.discovery_date);
    });
    return list;
  }, [
    leads,
    search,
    nicheFilter,
    locationFilter,
    campaignFilter,
    websiteFilter,
    scoreFilter,
    statusFilter,
    dateFilter,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredLeads.length / pageSize));
  const paginated = filteredLeads.slice((page - 1) * pageSize, page * pageSize);

  const uniqueCategories = Array.from(new Set(leads.map((l) => l.category))).sort();
  const uniqueCities = Array.from(
    new Set(leads.map((l) => l.city).filter((c): c is string => Boolean(c)))
  ).sort();

  const handleStatusChange = async (leadId: string, lead_status: LeadStatus) => {
    setLeads((prev) =>
      prev.map((l) => (l.id === leadId ? { ...l, lead_status } : l))
    );
    await fetch(`/api/leads/${leadId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lead_status }),
    });
  };

  const handleSyncSheets = async () => {
    setSyncing(true);
    setNotice(null);
    try {
      const res = await fetch('/api/sheets/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice(data.error || 'Google Sheets sync failed.');
      } else {
        setNotice(
          data.message ||
            `Synchronized ${data.syncedCount ?? 0} lead(s) to Google Sheets.`
        );
        await loadData();
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleCsvImport = async () => {
    if (!csvText.trim()) return;
    setImporting(true);
    setNotice(null);
    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csvText }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice(data.error || 'CSV import failed');
      } else {
        setNotice(
          `Imported ${data.importedCount} lead(s); skipped ${data.duplicateCount} duplicate(s).`
        );
        setCsvText('');
        setShowImport(false);
        await loadData();
      }
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">All Leads & Mini CRM</h1>
          <p className="text-xs text-[var(--scout-muted)] mt-0.5">
            {filteredLeads.length} matching lead(s) across your discovered pipeline.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowImport((v) => !v)}
          >
            <Upload className="h-3.5 w-3.5" /> Import CSV
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              window.location.assign('/api/leads/export');
            }}
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleSyncSheets}
            disabled={syncing}
          >
            {syncing ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="h-3.5 w-3.5" />
            )}
            Sync Google Sheets
          </Button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-[var(--scout-border)] bg-[var(--scout-surface)] px-4 py-2.5 text-xs text-[var(--scout-text)]">
          {notice}
        </div>
      )}

      {showImport && (
        <Card>
          <CardHeader>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--scout-muted)]">
              Import User-Provided CSV Businesses
            </h2>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-[var(--scout-muted)]">
              Paste CSV rows with headers such as: <code>Business Name,Category,Phone,Email,Address,City,Country,Website</code>
            </p>
            <Textarea
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={'Business Name,Category,Phone,City,Country,Website\n"Apex Dental",Dental Clinic,+919811100000,New Delhi,India,'}
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setShowImport(false)}>
                Cancel
              </Button>
              <Button size="sm" onClick={handleCsvImport} disabled={importing}>
                {importing ? 'Importing...' : 'Import & Deduplicate'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Filter Bar */}
      <Card>
        <CardContent className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8 gap-2.5">
          <div className="relative xl:col-span-2">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-[var(--scout-muted)]" />
            <Input
              className="pl-9"
              placeholder="Search business, city, phone..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <Select
            value={nicheFilter}
            onChange={(e) => {
              setNicheFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Categories</option>
            {uniqueCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>

          <Select
            value={locationFilter}
            onChange={(e) => {
              setLocationFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Cities</option>
            {uniqueCities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>

          <Select
            value={campaignFilter}
            onChange={(e) => {
              setCampaignFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Campaigns</option>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>

          <Select
            value={websiteFilter}
            onChange={(e) => {
              setWebsiteFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Website States</option>
            {WEBSITE_STATUSES.map((ws) => (
              <option key={ws} value={ws}>
                {ws}
              </option>
            ))}
          </Select>

          <Select
            value={scoreFilter}
            onChange={(e) => {
              setScoreFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Scores</option>
            <option value="high">High (80–100)</option>
            <option value="medium">Medium (60–79)</option>
            <option value="low">Low (&lt;60)</option>
          </Select>

          <Select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All CRM Statuses</option>
            {LEAD_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </Select>
        </CardContent>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--scout-border)] px-3.5 py-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[var(--scout-muted)]">Date Found:</span>
            <Input
              type="date"
              className="h-7 w-36 text-xs"
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setPage(1);
              }}
            />
            {dateFilter && (
              <button
                type="button"
                className="text-[11px] text-[var(--scout-accent)] hover:underline cursor-pointer"
                onClick={() => setDateFilter('')}
              >
                Clear
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[var(--scout-muted)]">Sort:</span>
            <Select
              className="h-7 w-40 text-xs"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'score_desc' | 'date_desc' | 'name_asc')
              }
            >
              <option value="score_desc">Highest Score</option>
              <option value="date_desc">Newest Discovered</option>
              <option value="name_asc">Business Name (A–Z)</option>
            </Select>
          </div>
        </div>
      </Card>

      {/* Table */}
      <Card>
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-10 text-center text-xs text-[var(--scout-muted)]">
              Loading leads...
            </div>
          ) : paginated.length === 0 ? (
            <div className="p-10 text-center text-xs text-[var(--scout-muted)]">
              No leads match your current filters.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--scout-border)] text-[var(--scout-muted)]">
                <tr>
                  <th className="px-4 py-3 font-medium">Business & Location</th>
                  <th className="px-4 py-3 font-medium">Category</th>
                  <th className="px-4 py-3 font-medium">Contact & Links</th>
                  <th className="px-4 py-3 font-medium">Website Status</th>
                  <th className="px-4 py-3 font-medium">Score</th>
                  <th className="px-4 py-3 font-medium">CRM Status</th>
                  <th className="px-4 py-3 font-medium">Sheet</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--scout-border)]">
                {paginated.map((lead) => (
                  <tr
                    key={lead.id}
                    className="hover:bg-[var(--scout-surface-elevated)]/50 transition-colors"
                  >
                    <td className="px-4 py-3">
                      <Link
                        href={`/leads/${lead.id}`}
                        className="font-semibold text-[var(--scout-text)] hover:text-[var(--scout-accent)]"
                      >
                        {lead.business_name}
                      </Link>
                      <div className="text-[11px] text-[var(--scout-muted)]">
                        {[lead.city, lead.country].filter(Boolean).join(', ') || '—'}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[var(--scout-muted)]">
                      {lead.category}
                    </td>
                    <td className="px-4 py-3 space-y-1">
                      {lead.phone && (
                        <div className="flex items-center gap-1 text-[11px]">
                          <Phone className="h-3 w-3 text-[var(--scout-muted)]" />
                          <span>{lead.phone}</span>
                        </div>
                      )}
                      {lead.email && (
                        <div className="flex items-center gap-1 text-[11px]">
                          <Mail className="h-3 w-3 text-[var(--scout-muted)]" />
                          <a
                            href={`mailto:${lead.email}`}
                            className="hover:underline"
                          >
                            {lead.email}
                          </a>
                        </div>
                      )}
                      <div className="flex items-center gap-2 text-[11px]">
                        {lead.official_website && (
                          <a
                            href={lead.official_website}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 text-[var(--scout-accent)] hover:underline"
                          >
                            Website <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        )}
                        {lead.listing_url && (
                          <a
                            href={lead.listing_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 text-[var(--scout-muted)] hover:underline"
                          >
                            Listing <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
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
                    <td className="px-4 py-3">
                      <span className="font-semibold">{lead.lead_score}</span>
                      <span className="text-[10px] text-[var(--scout-muted)] block">
                        Conf {lead.confidence_score}%
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Select
                        className="h-7 w-32 text-xs"
                        value={lead.lead_status}
                        onChange={(e) =>
                          handleStatusChange(lead.id, e.target.value as LeadStatus)
                        }
                      >
                        {LEAD_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </Select>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        tone={
                          lead.google_sheets_sync_status === 'synced'
                            ? 'accent'
                            : lead.google_sheets_sync_status === 'failed'
                            ? 'danger'
                            : 'neutral'
                        }
                      >
                        {lead.google_sheets_sync_status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-[var(--scout-border)] px-4 py-2.5 text-xs text-[var(--scout-muted)]">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

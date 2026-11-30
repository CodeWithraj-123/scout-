'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  ExternalLink,
  Copy,
  Check,
  ShieldAlert,
  MessageSquare,
  Globe,
  Phone,
  Mail,
  MapPin,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Select,
  Textarea,
} from '@/components/ui/primitives';
import type {
  Lead,
  LeadNote,
  LeadStatus,
  SheetSyncRecord,
  WebsiteAudit,
} from '@/types/scout';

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

export default function LeadDetailsPage() {
  const params = useParams<{ id: string }>();
  const leadId = params.id;

  const [lead, setLead] = useState<Lead | null>(null);
  const [audits, setAudits] = useState<WebsiteAudit[]>([]);
  const [notes, setNotes] = useState<LeadNote[]>([]);
  const [syncRecords, setSyncRecords] = useState<SheetSyncRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [newNote, setNewNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [channel, setChannel] = useState<'whatsapp' | 'instagram' | 'email'>('whatsapp');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch(`/api/leads/${leadId}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.lead) {
          setLead(d.lead);
          setAudits(d.audits ?? []);
          setNotes(d.notes ?? []);
          setSyncRecords(d.syncRecords ?? []);
        }
      })
      .finally(() => setLoading(false));
  }, [leadId]);

  const handleStatusChange = async (status: LeadStatus) => {
    if (!lead) return;
    setLead({ ...lead, lead_status: status });
    await fetch(`/api/leads/${lead.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lead_status: status }),
    });
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNote.trim() || !lead) return;
    setSavingNote(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: newNote.trim() }),
      });
      const data = await res.json();
      if (data.note) {
        setNotes((prev) => [data.note, ...prev]);
        setNewNote('');
      }
    } finally {
      setSavingNote(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-xs text-[var(--scout-muted)]">Loading lead dossier...</div>
    );
  }

  if (!lead) {
    return (
      <div className="space-y-3 p-6">
        <p className="text-sm">Lead not found.</p>
        <Link href="/leads" className="text-xs text-[var(--scout-accent)] hover:underline">
          Back to All Leads
        </Link>
      </div>
    );
  }

  const draftText =
    channel === 'whatsapp'
      ? lead.outreach_whatsapp ?? ''
      : channel === 'instagram'
      ? lead.outreach_instagram ?? ''
      : lead.outreach_email ?? '';

  const copyDraft = async () => {
    await navigator.clipboard.writeText(draftText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const latestAudit = audits[0] ?? null;
  const breakdown = lead.score_breakdown;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <Link
            href="/leads"
            className="inline-flex items-center gap-1 text-xs text-[var(--scout-muted)] hover:text-[var(--scout-text)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to All Leads
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight">
              {lead.business_name}
            </h1>
            <Badge tone="accent">{lead.website_status}</Badge>
            <Badge tone="info">Score {lead.lead_score}/100</Badge>
          </div>
          <p className="text-xs text-[var(--scout-muted)]">
            {lead.category} • Discovered {lead.discovery_date}
            {lead.campaign_name ? ` • ${lead.campaign_name}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Select
            className="w-40"
            value={lead.lead_status}
            onChange={(e) => handleStatusChange(e.target.value as LeadStatus)}
          >
            {LEAD_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left column: Profile & Score Breakdown */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--scout-muted)]">
                Verified Business Profile
              </h2>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex items-start gap-2">
                <MapPin className="h-4 w-4 shrink-0 text-[var(--scout-muted)] mt-0.5" />
                <span>
                  {[lead.address, lead.city, lead.state, lead.country]
                    .filter(Boolean)
                    .join(', ') || 'No address recorded'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="h-4 w-4 shrink-0 text-[var(--scout-muted)]" />
                <span>{lead.phone ?? 'No public phone'}</span>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 shrink-0 text-[var(--scout-muted)]" />
                <span>{lead.email ?? 'No public email'}</span>
              </div>
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 shrink-0 text-[var(--scout-muted)]" />
                {lead.official_website ? (
                  <a
                    href={lead.official_website}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--scout-accent)] hover:underline truncate"
                  >
                    {lead.official_website} <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <span className="text-[var(--scout-muted)]">
                    No official website verified
                  </span>
                )}
              </div>

              {lead.social_urls.length > 0 && (
                <div className="pt-1 space-y-1">
                  <p className="text-[11px] font-medium text-[var(--scout-muted)]">
                    Social Profiles:
                  </p>
                  {lead.social_urls.map((s) => (
                    <a
                      key={s}
                      href={s}
                      target="_blank"
                      rel="noreferrer"
                      className="block text-[11px] text-[var(--scout-info)] hover:underline truncate"
                    >
                      {s}
                    </a>
                  ))}
                </div>
              )}

              {lead.listing_url && (
                <div className="pt-1">
                  <a
                    href={lead.listing_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-[var(--scout-muted)] hover:text-[var(--scout-text)]"
                  >
                    View Source Listing <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--scout-muted)]">
                Score Breakdown ({lead.lead_score}/100)
              </h2>
              <Badge tone="accent">{breakdown?.priority ?? 'Medium'} Priority</Badge>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {[
                { label: 'Website Opportunity', val: breakdown?.opportunity ?? 0, max: 40 },
                { label: 'Business Relevance', val: breakdown?.relevance ?? 0, max: 25 },
                { label: 'Public Contact', val: breakdown?.contact ?? 0, max: 20 },
                { label: 'Verification Confidence', val: breakdown?.confidence ?? 0, max: 15 },
              ].map((row) => (
                <div key={row.label} className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[var(--scout-muted)]">{row.label}</span>
                    <span className="font-medium">
                      {row.val} / {row.max}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[var(--scout-bg)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--scout-accent)] rounded-full"
                      style={{ width: `${Math.min(100, (row.val / row.max) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}

              {breakdown?.reasons?.length ? (
                <ul className="pt-2 space-y-1 text-[11px] text-[var(--scout-muted)] list-disc pl-4">
                  {breakdown.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              ) : null}
              <p className="text-[10px] text-[var(--scout-muted)] pt-1">
                Scores are prioritization estimates based on observed signals, not guarantees of purchase intent.
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Right 2 columns: Opportunity, Audit, Outreach, Notes */}
        <div className="lg:col-span-2 space-y-4">
          <Card>
            <CardHeader>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--scout-muted)]">
                Qualification & Website Audit
              </h2>
              <span className="text-[11px] text-[var(--scout-muted)]">
                Confidence: {lead.confidence_score}%
              </span>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div>
                <p className="text-[11px] text-[var(--scout-muted)]">Recommended Service</p>
                <p className="font-semibold text-sm text-[var(--scout-accent)] mt-0.5">
                  {lead.recommended_service ?? 'Website Consultation'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--scout-muted)]">Opportunity Summary</p>
                <p className="mt-0.5 leading-relaxed">
                  {lead.opportunity_summary ?? '—'}
                </p>
              </div>

              {latestAudit && (
                <div className="rounded-lg border border-[var(--scout-border)] bg-[var(--scout-bg)] p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">Observed Website Audit</span>
                    <span className="text-[11px] text-[var(--scout-muted)]">
                      HTTP {latestAudit.status_code ?? 'N/A'} •{' '}
                      {latestAudit.response_time_ms ?? '—'} ms
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    <div>HTTPS: {latestAudit.https_available ? 'Yes' : 'No'}</div>
                    <div>
                      Mobile Viewport:{' '}
                      {latestAudit.has_viewport_meta === null
                        ? 'N/A'
                        : latestAudit.has_viewport_meta
                        ? 'Yes'
                        : 'Missing'}
                    </div>
                    <div>
                      Contact Visible:{' '}
                      {latestAudit.contact_visible === null
                        ? 'N/A'
                        : latestAudit.contact_visible
                        ? 'Yes'
                        : 'No'}
                    </div>
                    <div>
                      Booking/Enquiry:{' '}
                      {latestAudit.has_booking_or_enquiry === null
                        ? 'N/A'
                        : latestAudit.has_booking_or_enquiry
                        ? 'Yes'
                        : 'No'}
                    </div>
                  </div>
                  {latestAudit.issues_observed.length > 0 && (
                    <ul className="list-disc pl-4 text-[11px] text-amber-300 space-y-0.5">
                      {latestAudit.issues_observed.map((iss, i) => (
                        <li key={i}>{iss}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Personalized Outreach Generator */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-[var(--scout-accent)]" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--scout-muted)]">
                  Personalized Outreach Drafts (Review Required)
                </h2>
              </div>
              <Button variant="secondary" size="sm" onClick={copyDraft}>
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--scout-accent)]" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" /> Copy Draft
                  </>
                )}
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex gap-1.5">
                {(['whatsapp', 'instagram', 'email'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setChannel(tab)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer ${
                      channel === tab
                        ? 'bg-[var(--scout-accent)] text-[var(--scout-accent-fg)]'
                        : 'bg-[var(--scout-bg)] text-[var(--scout-muted)] border border-[var(--scout-border)]'
                    }`}
                  >
                    {tab === 'instagram' ? 'Instagram DM' : tab}
                  </button>
                ))}
              </div>
              <Textarea rows={5} readOnly value={draftText} />
              <div className="flex items-center gap-2 text-[11px] text-[var(--scout-muted)]">
                <ShieldAlert className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <span>
                  SCOUT never sends messages automatically. Review and personalize this draft before sending.
                </span>
              </div>
            </CardContent>
          </Card>

          {/* CRM Notes & Sync History */}
          <Card>
            <CardHeader>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--scout-muted)]">
                Notes & Sync History
              </h2>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddNote} className="flex gap-2">
                <Textarea
                  rows={2}
                  placeholder="Add call notes, follow-up reminders, or client feedback..."
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                />
                <Button type="submit" size="sm" disabled={savingNote}>
                  {savingNote ? 'Saving...' : 'Add Note'}
                </Button>
              </form>

              <div className="space-y-2">
                {notes.length === 0 ? (
                  <p className="text-xs text-[var(--scout-muted)]">No notes yet.</p>
                ) : (
                  notes.map((n) => (
                    <div
                      key={n.id}
                      className="rounded-lg border border-[var(--scout-border)] bg-[var(--scout-bg)] p-2.5 text-xs"
                    >
                      <p>{n.content}</p>
                      <p className="mt-1 text-[10px] text-[var(--scout-muted)]">
                        {new Date(n.created_at).toLocaleString()}
                      </p>
                    </div>
                  ))
                )}
              </div>

              {syncRecords.length > 0 && (
                <div className="border-t border-[var(--scout-border)] pt-3 space-y-1.5 text-xs">
                  <p className="text-[11px] font-medium text-[var(--scout-muted)]">
                    Google Sheets Sync History
                  </p>
                  {syncRecords.map((sr) => (
                    <div
                      key={sr.id}
                      className="flex items-center justify-between text-[11px]"
                    >
                      <span>
                        {sr.worksheet_name} (Row {sr.row_number ?? '—'})
                      </span>
                      <Badge tone={sr.status === 'synced' ? 'accent' : 'danger'}>
                        {sr.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

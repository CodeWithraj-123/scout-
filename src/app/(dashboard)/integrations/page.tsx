'use client';

import React, { useState, useEffect } from 'react';
import {
  Plug,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  FileSpreadsheet,
  HelpCircle,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
} from '@/components/ui/primitives';
import type { IntegrationRecord, SheetSyncRecord } from '@/types/scout';

interface EnvInfo {
  supabaseConfigured: boolean;
  supabaseAdminConfigured: boolean;
  geminiConfigured: boolean;
  geminiModel: string;
  googleSheetsConfigured: boolean;
  webSearchConfigured: boolean;
  webSearchProvider: string | null;
  cronSecretConfigured: boolean;
  serviceAccountEmailHint: string | null;
  defaultSpreadsheetId: string;
  defaultWorksheetName: string;
}

export default function IntegrationsPage() {
  const [env, setEnv] = useState<EnvInfo | null>(null);
  const [records, setRecords] = useState<IntegrationRecord[]>([]);
  const [syncHistory, setSyncHistory] = useState<SheetSyncRecord[]>([]);
  const [spreadsheetId, setSpreadsheetId] = useState('');
  const [worksheetName, setWorksheetName] = useState('SCOUT Leads');
  const [autoSync, setAutoSync] = useState(true);
  const [testingKey, setTestingKey] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<Record<string, { ok: boolean; msg: string }>>({});

  const load = async () => {
    const [intRes, histRes] = await Promise.all([
      fetch('/api/integrations'),
      fetch('/api/sheets/sync'),
    ]);
    const intData = await intRes.json();
    const histData = await histRes.json();

    if (intData.environment) {
      setEnv(intData.environment);
      const savedSheet = (intData.integrations as IntegrationRecord[])?.find(
        (i) => i.provider_key === 'google_sheets'
      );
      setSpreadsheetId(
        (savedSheet?.config?.spreadsheetId as string) ||
          intData.environment.defaultSpreadsheetId ||
          ''
      );
      setWorksheetName(
        (savedSheet?.config?.worksheetName as string) ||
          intData.environment.defaultWorksheetName ||
          'SCOUT Leads'
      );
      setAutoSync(savedSheet ? savedSheet.enabled : true);
    }
    if (Array.isArray(intData.integrations)) setRecords(intData.integrations);
    if (Array.isArray(histData.history)) setSyncHistory(histData.history);
  };

  useEffect(() => {
    void (async () => {
      const [intRes, histRes] = await Promise.all([
        fetch('/api/integrations'),
        fetch('/api/sheets/sync'),
      ]);
      const intData = await intRes.json();
      const histData = await histRes.json();

      if (intData.environment) {
        setEnv(intData.environment);
        const savedSheet = (intData.integrations as IntegrationRecord[])?.find(
          (i) => i.provider_key === 'google_sheets'
        );
        setSpreadsheetId(
          (savedSheet?.config?.spreadsheetId as string) ||
            intData.environment.defaultSpreadsheetId ||
            ''
        );
        setWorksheetName(
          (savedSheet?.config?.worksheetName as string) ||
            intData.environment.defaultWorksheetName ||
            'SCOUT Leads'
        );
        setAutoSync(savedSheet ? savedSheet.enabled : true);
      }
      if (Array.isArray(intData.integrations)) setRecords(intData.integrations);
      if (Array.isArray(histData.history)) setSyncHistory(histData.history);
    })();
  }, []);

  const testProvider = async (
    providerKey: string,
    displayName: string,
    config: Record<string, unknown> = {}
  ) => {
    setTestingKey(providerKey);
    try {
      const res = await fetch('/api/integrations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'test',
          providerKey,
          displayName,
          enabled: providerKey === 'google_sheets' ? autoSync : true,
          config,
        }),
      });
      const data = await res.json();
      setFeedback((prev) => ({
        ...prev,
        [providerKey]: { ok: Boolean(data.ok), msg: data.message || data.error || '' },
      }));
      await load();
    } finally {
      setTestingKey(null);
    }
  };

  const saveSheetsConfig = async () => {
    await fetch('/api/integrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save',
        providerKey: 'google_sheets',
        displayName: 'Google Sheets API',
        enabled: autoSync,
        config: { spreadsheetId, worksheetName, autoSync },
      }),
    });
    setFeedback((prev) => ({
      ...prev,
      google_sheets: { ok: true, msg: 'Google Sheets settings saved.' },
    }));
    await load();
  };

  const runManualSync = async () => {
    setSyncing(true);
    try {
      const res = await fetch('/api/sheets/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spreadsheetId, worksheetName }),
      });
      const data = await res.json();
      setFeedback((prev) => ({
        ...prev,
        google_sheets: {
          ok: Boolean(data.ok),
          msg: data.ok
            ? data.message || `Synced ${data.syncedCount} lead(s).`
            : data.error || 'Sync failed.',
        },
      }));
      await load();
    } finally {
      setSyncing(false);
    }
  };

  const cards = [
    {
      key: 'gemini',
      name: 'Gemini API',
      desc: `Structured AI qualification & outreach drafting (${env?.geminiModel ?? 'gemini-2.5-flash'}).`,
      configured: env?.geminiConfigured ?? false,
      envVars: 'GEMINI_API_KEY, GEMINI_MODEL',
    },
    {
      key: 'supabase',
      name: 'Supabase PostgreSQL & Auth',
      desc: 'Primary relational database, RLS ownership policies, and authentication.',
      configured: env?.supabaseConfigured ?? false,
      envVars: 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY',
    },
    {
      key: 'osm_overpass',
      name: 'OpenStreetMap & Overpass API',
      desc: 'Free public business discovery source with ODbL attribution & caching (no card).',
      configured: true,
      envVars: 'No API key required (OVERPASS_API_URL optional)',
    },
    {
      key: 'web_search',
      name: 'Free Web Search API (Tavily / Serper)',
      desc: `Verifies unlisted official websites (${env?.webSearchProvider ?? 'Tavily 1,000/mo free, no card'}).`,
      configured: env?.webSearchConfigured ?? false,
      envVars: 'TAVILY_API_KEY (recommended) or SERPER_API_KEY',
    },
    {
      key: 'scheduler',
      name: 'Scheduled Execution (GitHub Actions)',
      desc: 'Automated daily 8:00 AM runner via GitHub Actions workflow & /api/cron/run-due.',
      configured: env?.supabaseAdminConfigured ?? false,
      envVars: 'SUPABASE_SERVICE_ROLE_KEY, SCOUT_CRON_SECRET',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Integrations</h1>
        <p className="text-xs text-[var(--scout-muted)] mt-0.5">
          All API credentials remain strictly server-side via environment variables. Test connections and manage Google Sheets sync below.
        </p>
      </div>

      {/* Google Sheets Dedicated Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-[var(--scout-accent)]" />
            <div>
              <h2 className="text-sm font-semibold">Google Sheets Integration</h2>
              <p className="text-[11px] text-[var(--scout-muted)]">
                Service Account:{' '}
                {env?.serviceAccountEmailHint ?? 'Not configured (set GOOGLE_SERVICE_ACCOUNT_EMAIL)'}
              </p>
            </div>
          </div>
          <Badge tone={env?.googleSheetsConfigured ? 'accent' : 'warning'}>
            {env?.googleSheetsConfigured ? 'Credentials Loaded' : 'Needs Env Credentials'}
          </Badge>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] text-[var(--scout-muted)]">
                Spreadsheet ID
              </label>
              <Input
                placeholder="1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms"
                value={spreadsheetId}
                onChange={(e) => setSpreadsheetId(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-[var(--scout-muted)]">
                Worksheet Tab Name
              </label>
              <Input
                value={worksheetName}
                onChange={(e) => setWorksheetName(e.target.value)}
              />
            </div>
            <div className="flex items-end gap-2">
              <label className="flex items-center gap-2 h-9 px-3 rounded-lg border border-[var(--scout-border)] bg-[var(--scout-bg)] cursor-pointer w-full">
                <input
                  type="checkbox"
                  checked={autoSync}
                  onChange={(e) => setAutoSync(e.target.checked)}
                />
                <span>Auto-sync qualified leads</span>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={saveSheetsConfig}>
              Save Sheet Settings
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={testingKey === 'google_sheets'}
              onClick={() =>
                testProvider('google_sheets', 'Google Sheets API', {
                  spreadsheetId,
                  worksheetName,
                  autoSync,
                })
              }
            >
              {testingKey === 'google_sheets' ? 'Testing...' : 'Test Connection'}
            </Button>
            <Button size="sm" onClick={runManualSync} disabled={syncing}>
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing...' : 'Sync Unsynced Leads'}
            </Button>
          </div>

          {feedback.google_sheets && (
            <div
              className={`rounded-lg border p-2.5 text-xs ${
                feedback.google_sheets.ok
                  ? 'border-[#A3E635]/30 bg-[#A3E635]/10 text-[#A3E635]'
                  : 'border-red-500/30 bg-red-500/10 text-red-300'
              }`}
            >
              {feedback.google_sheets.msg}
            </div>
          )}

          <div className="rounded-lg border border-[var(--scout-border)] bg-[var(--scout-bg)] p-3 space-y-1 text-[11px] text-[var(--scout-muted)]">
            <p className="font-semibold text-[var(--scout-text)] flex items-center gap-1.5">
              <HelpCircle className="h-3.5 w-3.5 text-[var(--scout-accent)]" />
              Service Account Setup Summary
            </p>
            <p>
              1. Create a Google Cloud Service Account with Google Sheets API enabled and download its JSON key.
            </p>
            <p>
              2. Set <code>GOOGLE_SERVICE_ACCOUNT_EMAIL</code> and <code>GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY</code> in your server environment.
            </p>
            <p>
              3. Open your target Google Sheet and click <strong>Share</strong> to grant <strong>Editor</strong> access to the service account email.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Provider Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {cards.map((card) => {
          const rec = records.find((r) => r.provider_key === card.key);
          const fb = feedback[card.key];
          return (
            <Card key={card.key} className="flex flex-col justify-between">
              <CardHeader>
                <div className="flex items-center gap-2 min-w-0">
                  <Plug className="h-4 w-4 text-[var(--scout-accent)] shrink-0" />
                  <h3 className="text-sm font-semibold truncate">{card.name}</h3>
                </div>
                <Badge tone={card.configured ? 'accent' : 'neutral'}>
                  {card.configured ? 'Configured' : 'Unconfigured'}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <p className="text-[var(--scout-muted)]">{card.desc}</p>
                <p className="text-[10px] font-mono text-[var(--scout-muted)] bg-[var(--scout-bg)] p-2 rounded">
                  Env: {card.envVars}
                </p>

                {fb && (
                  <div
                    className={`flex items-start gap-1.5 text-[11px] ${
                      fb.ok ? 'text-[#A3E635]' : 'text-red-300'
                    }`}
                  >
                    {fb.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    )}
                    <span>{fb.msg}</span>
                  </div>
                )}

                {!fb && rec?.last_error && (
                  <p className="text-[11px] text-amber-300">{rec.last_error}</p>
                )}

                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  disabled={testingKey === card.key}
                  onClick={() => testProvider(card.key, card.name)}
                >
                  {testingKey === card.key ? 'Testing...' : 'Test Connection'}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Sync History */}
      {syncHistory.length > 0 && (
        <Card>
          <CardHeader>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--scout-muted)]">
              Recent Google Sheets Sync Records
            </h2>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--scout-border)] text-[var(--scout-muted)]">
                <tr>
                  <th className="px-4 py-2.5">Lead ID</th>
                  <th className="px-4 py-2.5">Worksheet</th>
                  <th className="px-4 py-2.5">Row</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--scout-border)]">
                {syncHistory.slice(0, 12).map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2 font-mono text-[11px]">
                      {s.lead_id.slice(0, 8)}...
                    </td>
                    <td className="px-4 py-2">{s.worksheet_name}</td>
                    <td className="px-4 py-2">{s.row_number ?? '—'}</td>
                    <td className="px-4 py-2">
                      <Badge tone={s.status === 'synced' ? 'accent' : 'danger'}>
                        {s.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-2 text-[var(--scout-muted)]">
                      {new Date(s.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

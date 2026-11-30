'use client';

import React, { useState, useEffect } from 'react';
import { Save } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  Select,
} from '@/components/ui/primitives';
import type { UserProfile } from '@/types/scout';

export default function SettingsPage() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [agencyName, setAgencyName] = useState('SCOUT Agency');
  const [fullName, setFullName] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [execTime, setExecTime] = useState('08:00');
  const [dailyTarget, setDailyTarget] = useState(10);
  const [wOpp, setWOpp] = useState(40);
  const [wRel, setWRel] = useState(25);
  const [wCon, setWCon] = useState(20);
  const [wConf, setWConf] = useState(15);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/settings')
      .then((r) => r.json())
      .then((d) => {
        if (d.profile) {
          const p = d.profile as UserProfile;
          setProfile(p);
          setAgencyName(p.agency_name);
          setFullName(p.full_name ?? '');
          setTimezone(p.default_timezone);
          setExecTime(p.default_execution_time);
          setDailyTarget(p.default_daily_target);
          setWOpp(p.scoring_weights?.opportunity ?? 40);
          setWRel(p.scoring_weights?.relevance ?? 25);
          setWCon(p.scoring_weights?.contact ?? 20);
          setWConf(p.scoring_weights?.confidence ?? 15);
          setTheme(p.theme ?? 'dark');
        }
      });
  }, []);

  const totalWeights = wOpp + wRel + wCon + wConf;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agency_name: agencyName,
          full_name: fullName || null,
          default_timezone: timezone,
          default_execution_time: execTime,
          default_daily_target: dailyTarget,
          scoring_weights: {
            opportunity: wOpp,
            relevance: wRel,
            contact: wCon,
            confidence: wConf,
          },
          theme,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update failed');
      window.localStorage.setItem('scout_theme', theme);
      document.documentElement.setAttribute('data-theme', theme);
      setNotice('Settings saved.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
        <p className="text-xs text-[var(--scout-muted)] mt-0.5">
          Configure workspace defaults, lead scoring weights, and appearance.
        </p>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#A3E635]/30 bg-[#A3E635]/10 px-4 py-2.5 text-xs">
          {notice}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-5">
        <Card>
          <CardHeader>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--scout-muted)]">
              Workspace & Schedule Defaults
            </h2>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <label className="text-[var(--scout-muted)]">Agency Name</label>
              <Input
                value={agencyName}
                onChange={(e) => setAgencyName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[var(--scout-muted)]">Your Name</label>
              <Input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[var(--scout-muted)]">Default Timezone</label>
              <Input
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[var(--scout-muted)]">
                Default Daily Execution Time
              </label>
              <Input
                type="time"
                value={execTime}
                onChange={(e) => setExecTime(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[var(--scout-muted)]">
                Default Daily Lead Target
              </label>
              <Input
                type="number"
                min={1}
                max={500}
                value={dailyTarget}
                onChange={(e) => setDailyTarget(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[var(--scout-muted)]">Theme</label>
              <Select
                value={theme}
                onChange={(e) => setTheme(e.target.value as 'dark' | 'light')}
              >
                <option value="dark">Dark Charcoal (#10141C)</option>
                <option value="light">Light Mode</option>
              </Select>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--scout-muted)]">
              Lead Scoring Weights (Must Total 100)
            </h2>
            <span
              className={`text-xs font-semibold ${
                totalWeights === 100 ? 'text-[var(--scout-accent)]' : 'text-red-400'
              }`}
            >
              Total: {totalWeights} / 100
            </span>
          </CardHeader>
          <CardContent className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="space-y-1.5">
              <label className="text-[var(--scout-muted)]">Opportunity</label>
              <Input
                type="number"
                min={0}
                max={100}
                value={wOpp}
                onChange={(e) => setWOpp(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[var(--scout-muted)]">Relevance</label>
              <Input
                type="number"
                min={0}
                max={100}
                value={wRel}
                onChange={(e) => setWRel(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[var(--scout-muted)]">Public Contact</label>
              <Input
                type="number"
                min={0}
                max={100}
                value={wCon}
                onChange={(e) => setWCon(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[var(--scout-muted)]">Confidence</label>
              <Input
                type="number"
                min={0}
                max={100}
                value={wConf}
                onChange={(e) => setWConf(Number(e.target.value))}
              />
            </div>
          </CardContent>
        </Card>

        <div className="flex items-center justify-between">
          <span className="text-xs text-[var(--scout-muted)]">
            Account: {profile?.email ?? 'Authenticated'}
          </span>
          <Button type="submit" disabled={saving || totalWeights !== 100}>
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </Button>
        </div>
      </form>
    </div>
  );
}

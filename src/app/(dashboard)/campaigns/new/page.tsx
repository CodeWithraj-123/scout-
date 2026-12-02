'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Sparkles } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  Select,
} from '@/components/ui/primitives';
import type { DiscoveryProviderKey, WebsiteCriterion } from '@/types/scout';

const PRESETS = [
  {
    label: 'Dental Clinics (Delhi)',
    name: 'Dental Clinics Without Websites — Delhi',
    niche: 'Dental Clinics',
    categories: 'Dental Clinic, Orthodontist',
    country: 'India',
    state: 'Delhi',
    city: 'New Delhi',
    area: 'South Delhi',
    criteria: ['no_website', 'social_only', 'usability_issues'] as WebsiteCriterion[],
  },
  {
    label: 'Beauty Salons (Dubai)',
    name: 'Beauty Salons Without Websites — Dubai',
    niche: 'Beauty Salons',
    categories: 'Beauty Salon, Hair & Spa',
    country: 'UAE',
    state: 'Dubai',
    city: 'Dubai',
    area: 'Jumeirah',
    criteria: ['no_website', 'social_only'] as WebsiteCriterion[],
  },
  {
    label: 'Interior Designers (Mumbai)',
    name: 'Interior Designers Needing Redesign — Mumbai',
    niche: 'Interior Designers',
    categories: 'Interior Designer, Architecture Studio',
    country: 'India',
    state: 'Maharashtra',
    city: 'Mumbai',
    area: 'Bandra West',
    criteria: ['redesign', 'usability_issues'] as WebsiteCriterion[],
  },
  {
    label: 'Jewellery Wholesalers',
    name: 'Jewellery Wholesalers Needing E-Commerce',
    niche: 'Jewellery Wholesalers',
    categories: 'Jewellery Store, Jewellery Wholesaler',
    country: 'India',
    state: 'Maharashtra',
    city: 'Mumbai',
    area: 'Zaveri Bazaar',
    criteria: ['ecommerce', 'no_website'] as WebsiteCriterion[],
  },
  {
    label: 'Restaurants (Online Menus)',
    name: 'Restaurants Needing Online Menus & Websites',
    niche: 'Restaurants',
    categories: 'Restaurant, Cafe',
    country: 'India',
    state: 'Karnataka',
    city: 'Bengaluru',
    area: 'Indiranagar',
    criteria: ['no_website', 'social_only', 'redesign'] as WebsiteCriterion[],
  },
];

export default function CreateCampaignPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [niche, setNiche] = useState('');
  const [categories, setCategories] = useState('');
  const [country, setCountry] = useState('India');
  const [state, setState] = useState('');
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [radiusKm, setRadiusKm] = useState(10);
  const [dailyTarget, setDailyTarget] = useState(10);
  const [minRating, setMinRating] = useState('');
  const [minReviews, setMinReviews] = useState('');
  const [criteria, setCriteria] = useState<WebsiteCriterion[]>([
    'no_website',
    'redesign',
    'social_only',
  ]);
  const [sources, setSources] = useState<DiscoveryProviderKey[]>([
    'web_search',
    'osm_overpass',
  ]);
  const [executionTime, setExecutionTime] = useState('08:00');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [maxAttempts, setMaxAttempts] = useState(8);
  const [maxBudget, setMaxBudget] = useState(60);
  const [status, setStatus] = useState<'active' | 'paused'>('active');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyPreset = (p: (typeof PRESETS)[number]) => {
    setName(p.name);
    setNiche(p.niche);
    setCategories(p.categories);
    setCountry(p.country);
    setState(p.state);
    setCity(p.city);
    setArea(p.area);
    setCriteria(p.criteria);
  };

  const toggleCriterion = (c: WebsiteCriterion) => {
    setCriteria((prev) =>
      prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]
    );
  };

  const toggleSource = (s: DiscoveryProviderKey) => {
    setSources((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          niche,
          categories: categories
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          country,
          state: state || null,
          city,
          area: area || null,
          search_radius_km: radiusKm,
          daily_lead_target: dailyTarget,
          min_rating: minRating ? Number(minRating) : null,
          min_review_count: minReviews ? Number(minReviews) : null,
          website_criteria: criteria.length ? criteria : ['no_website'],
          preferred_sources: sources.length ? sources : ['osm_overpass'],
          execution_time: executionTime,
          timezone,
          max_search_attempts: maxAttempts,
          max_api_budget: maxBudget,
          status,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create campaign');
      router.push('/campaigns');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <Link
          href="/campaigns"
          className="inline-flex items-center gap-1 text-xs text-[var(--scout-muted)] hover:text-[var(--scout-text)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Campaigns
        </Link>
        <h1 className="text-xl font-semibold tracking-tight mt-1">
          Create Campaign
        </h1>
        <p className="text-xs text-[var(--scout-muted)]">
          Define niche, target geography, website criteria, and daily automation limits.
        </p>
      </div>

      {/* Quick Presets */}
      <div className="space-y-2">
        <p className="text-xs font-medium text-[var(--scout-muted)] flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 text-[var(--scout-accent)]" />
          Example Campaign Presets:
        </p>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <Button
              key={p.label}
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => applyPreset(p)}
            >
              {p.label}
            </Button>
          ))}
        </div>
      </div>

      <Card>
        <CardHeader>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--scout-muted)]">
            Campaign Parameters
          </h2>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--scout-muted)]">
                  Campaign Name
                </label>
                <Input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Dental Clinics Without Websites — Delhi"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--scout-muted)]">
                  Business Niche
                </label>
                <Input
                  required
                  value={niche}
                  onChange={(e) => setNiche(e.target.value)}
                  placeholder="Dental Clinics"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--scout-muted)]">
                Business Categories (comma-separated)
              </label>
              <Input
                value={categories}
                onChange={(e) => setCategories(e.target.value)}
                placeholder="Dental Clinic, Orthodontist, Cosmetic Dentistry"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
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
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--scout-muted)]">
                  State
                </label>
                <Input
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                />
              </div>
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
                  Specific Area
                </label>
                <Input
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="Optional"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--scout-muted)]">
                  Search Radius (km)
                </label>
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={radiusKm}
                  onChange={(e) => setRadiusKm(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--scout-muted)]">
                  Daily Lead Target
                </label>
                <div className="flex gap-1.5">
                  <Input
                    type="number"
                    min={1}
                    max={500}
                    value={dailyTarget}
                    onChange={(e) => setDailyTarget(Number(e.target.value))}
                  />
                </div>
                <div className="flex gap-1 pt-0.5">
                  {[10, 25, 50, 100, 200].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setDailyTarget(n)}
                      className={`rounded px-1.5 py-0.5 text-[10px] border cursor-pointer ${
                        dailyTarget === n
                          ? 'border-[var(--scout-accent)] text-[var(--scout-accent)]'
                          : 'border-[var(--scout-border)] text-[var(--scout-muted)]'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--scout-muted)]">
                  Min Rating (optional)
                </label>
                <Input
                  type="number"
                  step="0.1"
                  min={0}
                  max={5}
                  value={minRating}
                  onChange={(e) => setMinRating(e.target.value)}
                  placeholder="e.g. 4.0"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--scout-muted)]">
                  Min Reviews (optional)
                </label>
                <Input
                  type="number"
                  min={0}
                  value={minReviews}
                  onChange={(e) => setMinReviews(e.target.value)}
                  placeholder="e.g. 15"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-[var(--scout-muted)] block">
                Website Qualification Criteria
              </label>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['no_website', 'No Official Website'],
                    ['redesign', 'Needs Redesign'],
                    ['social_only', 'Social Media Only'],
                    ['ecommerce', 'Needs E-Commerce'],
                    ['usability_issues', 'Usability / Technical Issues'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleCriterion(key)}
                    className={`rounded-lg px-3 py-1.5 text-xs border cursor-pointer ${
                      criteria.includes(key)
                        ? 'border-[var(--scout-accent)] bg-[#A3E635]/15 text-[var(--scout-accent)]'
                        : 'border-[var(--scout-border)] bg-[var(--scout-bg)] text-[var(--scout-muted)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-[var(--scout-muted)] block">
                Preferred Discovery Data Sources
              </label>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['osm_overpass', 'OpenStreetMap / Overpass (Free, No Key)'],
                    ['web_search', 'Free Web Search API (Tavily / Serper)'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleSource(key)}
                    className={`rounded-lg px-3 py-1.5 text-xs border cursor-pointer ${
                      sources.includes(key)
                        ? 'border-[var(--scout-accent)] bg-[#A3E635]/15 text-[var(--scout-accent)]'
                        : 'border-[var(--scout-border)] bg-[var(--scout-bg)] text-[var(--scout-muted)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--scout-muted)]">
                  Execution Time
                </label>
                <Input
                  type="time"
                  value={executionTime}
                  onChange={(e) => setExecutionTime(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--scout-muted)]">
                  Timezone
                </label>
                <Input
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--scout-muted)]">
                  Max Attempts
                </label>
                <Input
                  type="number"
                  min={1}
                  max={50}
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
                  max={1000}
                  value={maxBudget}
                  onChange={(e) => setMaxBudget(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--scout-muted)]">
                  Status
                </label>
                <Select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'active' | 'paused')}
                >
                  <option value="active">Active</option>
                  <option value="paused">Paused</option>
                </Select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Link href="/campaigns">
                <Button type="button" variant="secondary">
                  Cancel
                </Button>
              </Link>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving Campaign...' : 'Save Campaign'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

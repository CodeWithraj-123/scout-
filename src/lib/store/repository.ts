import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AgentRun,
  AgentRunEvent,
  Campaign,
  IntegrationRecord,
  Lead,
  LeadNote,
  LeadStatus,
  ScheduleRecord,
  SheetSyncRecord,
  UserProfile,
  WebsiteAudit,
} from '@/types/scout';
import { createInitialDemoState, type DemoStoreState } from './demo-data';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const DEMO_STORE_FILE = path.join(os.tmpdir(), 'scout-demo-store-v1.json');

async function loadDemoState(): Promise<DemoStoreState> {
  try {
    const raw = await fs.readFile(DEMO_STORE_FILE, 'utf8');
    return JSON.parse(raw) as DemoStoreState;
  } catch {
    const initial = createInitialDemoState();
    await saveDemoState(initial);
    return initial;
  }
}

async function saveDemoState(state: DemoStoreState): Promise<void> {
  await fs.writeFile(DEMO_STORE_FILE, JSON.stringify(state, null, 2), 'utf8');
}

export async function resetDemoState(): Promise<DemoStoreState> {
  const initial = createInitialDemoState();
  await saveDemoState(initial);
  return initial;
}

export interface RepositoryContext {
  userId: string;
  isDemo: boolean;
  useAdminClient?: boolean;
}

export class ScoutRepository {
  private ctx: RepositoryContext;

  constructor(ctx: RepositoryContext) {
    this.ctx = ctx;
  }

  private async getSupabase() {
    if (this.ctx.useAdminClient) {
      return createSupabaseAdminClient();
    }
    return await createSupabaseServerClient();
  }

  private async useLocalDemo(): Promise<boolean> {
    if (!this.ctx.isDemo) return false;
    const sb = await this.getSupabase();
    return sb === null;
  }

  async getProfile(): Promise<UserProfile | null> {
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      return state.profile;
    }
    if (!this.ctx.userId) return null;
    const sb = await this.getSupabase();
    if (!sb) return null;
    const { data } = await sb
      .from('users')
      .select('*')
      .eq('id', this.ctx.userId)
      .maybeSingle();
    return (data as UserProfile | null) ?? null;
  }

  async updateProfile(patch: Partial<UserProfile>): Promise<UserProfile | null> {
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      state.profile = {
        ...state.profile,
        ...patch,
        updated_at: new Date().toISOString(),
      };
      await saveDemoState(state);
      return state.profile;
    }
    const sb = await this.getSupabase();
    if (!sb) return null;
    const { data, error } = await sb
      .from('users')
      .update(patch)
      .eq('id', this.ctx.userId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as UserProfile;
  }

  async listCampaigns(): Promise<Campaign[]> {
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      return state.campaigns.filter((c) => c.is_demo === this.ctx.isDemo);
    }
    if (!this.ctx.userId) return [];
    const sb = await this.getSupabase();
    if (!sb) return [];
    const { data, error } = await sb
      .from('campaigns')
      .select('*')
      .eq('user_id', this.ctx.userId)
      .eq('is_demo', this.ctx.isDemo)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as Campaign[]) ?? [];
  }

  async getCampaign(id: string): Promise<Campaign | null> {
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      return state.campaigns.find((c) => c.id === id && c.is_demo === this.ctx.isDemo) ?? null;
    }
    const sb = await this.getSupabase();
    if (!sb) return null;
    const { data } = await sb
      .from('campaigns')
      .select('*')
      .eq('id', id)
      .eq('user_id', this.ctx.userId)
      .maybeSingle();
    return (data as Campaign | null) ?? null;
  }

  async createCampaign(
    input: Omit<Campaign, 'id' | 'user_id' | 'is_demo' | 'created_at' | 'updated_at'>
  ): Promise<Campaign> {
    const now = new Date().toISOString();
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      const campaign: Campaign = {
        ...input,
        id: crypto.randomUUID(),
        user_id: this.ctx.userId,
        is_demo: this.ctx.isDemo,
        created_at: now,
        updated_at: now,
      };
      state.campaigns.unshift(campaign);
      state.schedules.push({
        id: crypto.randomUUID(),
        campaign_id: campaign.id,
        user_id: this.ctx.userId,
        enabled: campaign.status === 'active',
        execution_time: campaign.execution_time,
        timezone: campaign.timezone,
        daily_lead_target: campaign.daily_lead_target,
        lock_token: null,
        locked_until: null,
        last_scheduled_for: null,
        last_run_at: null,
        next_run_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        created_at: now,
        updated_at: now,
      });
      await saveDemoState(state);
      return campaign;
    }
    const sb = await this.getSupabase();
    if (!sb) throw new Error('Supabase client is not configured');

    const { data, error } = await sb
      .from('campaigns')
      .insert({
        ...input,
        user_id: this.ctx.userId,
        is_demo: this.ctx.isDemo,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    const campaign = data as Campaign;

    await sb.from('schedules').upsert(
      {
        campaign_id: campaign.id,
        user_id: this.ctx.userId,
        enabled: campaign.status === 'active',
        execution_time: campaign.execution_time,
        timezone: campaign.timezone,
        daily_lead_target: campaign.daily_lead_target,
      },
      { onConflict: 'campaign_id' }
    );

    return campaign;
  }

  async updateCampaign(id: string, patch: Partial<Campaign>): Promise<Campaign> {
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      const idx = state.campaigns.findIndex((c) => c.id === id);
      if (idx === -1) throw new Error('Campaign not found');
      state.campaigns[idx] = {
        ...state.campaigns[idx],
        ...patch,
        updated_at: new Date().toISOString(),
      };
      await saveDemoState(state);
      return state.campaigns[idx];
    }
    const sb = await this.getSupabase();
    if (!sb) throw new Error('Supabase client is not configured');
    const { data, error } = await sb
      .from('campaigns')
      .update(patch)
      .eq('id', id)
      .eq('user_id', this.ctx.userId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as Campaign;
  }

  async listSchedules(): Promise<ScheduleRecord[]> {
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      const campaignsById = new Map(state.campaigns.map((c) => [c.id, c]));
      return state.schedules
        .filter((s) => campaignsById.get(s.campaign_id)?.is_demo === this.ctx.isDemo)
        .map((s) => ({
          ...s,
          campaign: campaignsById.get(s.campaign_id),
        }));
    }
    if (!this.ctx.userId) return [];
    const sb = await this.getSupabase();
    if (!sb) return [];
    const { data, error } = await sb
      .from('schedules')
      .select('*, campaign:campaigns(*)')
      .eq('user_id', this.ctx.userId)
      .order('execution_time', { ascending: true });
    if (error) throw new Error(error.message);
    return ((data as ScheduleRecord[]) ?? []).filter(
      (s) => s.campaign?.is_demo === this.ctx.isDemo
    );
  }

  async upsertSchedule(
    campaignId: string,
    patch: Partial<ScheduleRecord>
  ): Promise<ScheduleRecord> {
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      const idx = state.schedules.findIndex((s) => s.campaign_id === campaignId);
      const now = new Date().toISOString();
      if (idx >= 0) {
        state.schedules[idx] = { ...state.schedules[idx], ...patch, updated_at: now };
        await saveDemoState(state);
        return state.schedules[idx];
      }
      const created: ScheduleRecord = {
        id: crypto.randomUUID(),
        campaign_id: campaignId,
        user_id: this.ctx.userId,
        enabled: patch.enabled ?? true,
        execution_time: patch.execution_time ?? '08:00',
        timezone: patch.timezone ?? 'Asia/Kolkata',
        daily_lead_target: patch.daily_lead_target ?? 10,
        lock_token: null,
        locked_until: null,
        last_scheduled_for: null,
        last_run_at: null,
        next_run_at: patch.next_run_at ?? null,
        created_at: now,
        updated_at: now,
      };
      state.schedules.push(created);
      await saveDemoState(state);
      return created;
    }

    const sb = await this.getSupabase();
    if (!sb) throw new Error('Supabase client is not configured');
    const { data, error } = await sb
      .from('schedules')
      .upsert(
        {
          campaign_id: campaignId,
          user_id: this.ctx.userId,
          ...patch,
        },
        { onConflict: 'campaign_id' }
      )
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as ScheduleRecord;
  }

  async listLeads(): Promise<Lead[]> {
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      const cmap = new Map(state.campaigns.map((c) => [c.id, c.name]));
      return state.leads
        .filter((l) => l.is_demo === this.ctx.isDemo)
        .map((l) => ({
          ...l,
          campaign_name: l.campaign_id ? cmap.get(l.campaign_id) : undefined,
        }))
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    }
    if (!this.ctx.userId) return [];
    const sb = await this.getSupabase();
    if (!sb) return [];
    const { data, error } = await sb
      .from('leads')
      .select('*, campaign:campaigns(name)')
      .eq('user_id', this.ctx.userId)
      .eq('is_demo', this.ctx.isDemo)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return ((data as Array<Lead & { campaign?: { name: string } | null }>) ?? []).map(
      (row) => ({
        ...row,
        campaign_name: row.campaign?.name ?? undefined,
      })
    );
  }

  async getLeadDetails(id: string): Promise<{
    lead: Lead | null;
    audits: WebsiteAudit[];
    notes: LeadNote[];
    syncRecords: SheetSyncRecord[];
  }> {
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      const lead = state.leads.find((l) => l.id === id && l.is_demo === this.ctx.isDemo) ?? null;
      if (!lead) return { lead: null, audits: [], notes: [], syncRecords: [] };
      const cmap = new Map(state.campaigns.map((c) => [c.id, c.name]));
      return {
        lead: {
          ...lead,
          campaign_name: lead.campaign_id ? cmap.get(lead.campaign_id) : undefined,
        },
        audits: state.audits.filter((a) => a.lead_id === id),
        notes: state.notes.filter((n) => n.lead_id === id),
        syncRecords: state.sheetSyncRecords.filter((r) => r.lead_id === id),
      };
    }

    const sb = await this.getSupabase();
    if (!sb) return { lead: null, audits: [], notes: [], syncRecords: [] };

    const { data: leadRow } = await sb
      .from('leads')
      .select('*, campaign:campaigns(name)')
      .eq('id', id)
      .eq('user_id', this.ctx.userId)
      .maybeSingle();

    if (!leadRow) return { lead: null, audits: [], notes: [], syncRecords: [] };

    const [auditsRes, notesRes, syncRes] = await Promise.all([
      sb.from('website_audits').select('*').eq('lead_id', id).order('audited_at', { ascending: false }),
      sb.from('lead_notes').select('*').eq('lead_id', id).order('created_at', { ascending: false }),
      sb.from('sheet_sync_records').select('*').eq('lead_id', id).order('created_at', { ascending: false }),
    ]);

    const typedLead = leadRow as Lead & { campaign?: { name: string } | null };
    return {
      lead: {
        ...typedLead,
        campaign_name: typedLead.campaign?.name ?? undefined,
      },
      audits: (auditsRes.data as WebsiteAudit[]) ?? [],
      notes: (notesRes.data as LeadNote[]) ?? [],
      syncRecords: (syncRes.data as SheetSyncRecord[]) ?? [],
    };
  }

  async saveLeadWithAudit(
    leadInput: Omit<Lead, 'id' | 'user_id' | 'is_demo' | 'created_at' | 'updated_at'>,
    sourceInfo: {
      providerName: string;
      providerBusinessId: string;
      listingUrl: string | null;
      rawAttribution: string;
      rawPayload: Record<string, unknown>;
    },
    auditInput?: Omit<WebsiteAudit, 'id' | 'lead_id' | 'user_id' | 'audited_at'> | null
  ): Promise<Lead> {
    const now = new Date().toISOString();
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      const lead: Lead = {
        ...leadInput,
        id: crypto.randomUUID(),
        user_id: this.ctx.userId,
        is_demo: this.ctx.isDemo,
        created_at: now,
        updated_at: now,
      };
      state.leads.unshift(lead);
      if (auditInput) {
        state.audits.unshift({
          ...auditInput,
          id: crypto.randomUUID(),
          lead_id: lead.id,
          user_id: this.ctx.userId,
          audited_at: now,
        });
      }
      await saveDemoState(state);
      return lead;
    }

    const sb = await this.getSupabase();
    if (!sb) throw new Error('Supabase client is not configured');

    const { data, error } = await sb
      .from('leads')
      .insert({
        ...leadInput,
        user_id: this.ctx.userId,
        is_demo: this.ctx.isDemo,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    const saved = data as Lead;

    await sb.from('lead_sources').upsert(
      {
        lead_id: saved.id,
        user_id: this.ctx.userId,
        provider_name: sourceInfo.providerName,
        provider_business_id: sourceInfo.providerBusinessId,
        listing_url: sourceInfo.listingUrl,
        raw_attribution: sourceInfo.rawAttribution,
        raw_payload: sourceInfo.rawPayload,
      },
      { onConflict: 'user_id,provider_name,provider_business_id' }
    );

    if (auditInput) {
      await sb.from('website_audits').insert({
        ...auditInput,
        lead_id: saved.id,
        user_id: this.ctx.userId,
      });
    }

    return saved;
  }

  async updateLead(
    id: string,
    patch: Partial<Pick<Lead, 'lead_status' | 'google_sheets_sync_status' | 'sheet_row_id'>>
  ): Promise<Lead | null> {
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      const idx = state.leads.findIndex((l) => l.id === id);
      if (idx === -1) return null;
      state.leads[idx] = {
        ...state.leads[idx],
        ...patch,
        updated_at: new Date().toISOString(),
      };
      await saveDemoState(state);
      return state.leads[idx];
    }

    const sb = await this.getSupabase();
    if (!sb) return null;
    const { data, error } = await sb
      .from('leads')
      .update(patch)
      .eq('id', id)
      .eq('user_id', this.ctx.userId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as Lead;
  }

  async addLeadNote(leadId: string, content: string): Promise<LeadNote> {
    const now = new Date().toISOString();
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      const note: LeadNote = {
        id: crypto.randomUUID(),
        lead_id: leadId,
        user_id: this.ctx.userId,
        content,
        created_at: now,
        updated_at: now,
      };
      state.notes.unshift(note);
      await saveDemoState(state);
      return note;
    }

    const sb = await this.getSupabase();
    if (!sb) throw new Error('Supabase client is not configured');
    const { data, error } = await sb
      .from('lead_notes')
      .insert({ lead_id: leadId, user_id: this.ctx.userId, content })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as LeadNote;
  }

  async createRun(
    input: Omit<AgentRun, 'id' | 'user_id' | 'is_demo' | 'created_at'>
  ): Promise<AgentRun> {
    const now = new Date().toISOString();
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      const run: AgentRun = {
        ...input,
        id: crypto.randomUUID(),
        user_id: this.ctx.userId,
        is_demo: this.ctx.isDemo,
        created_at: now,
      };
      state.runs.unshift(run);
      await saveDemoState(state);
      return run;
    }

    const sb = await this.getSupabase();
    if (!sb) throw new Error('Supabase client is not configured');
    const { data, error } = await sb
      .from('agent_runs')
      .insert({
        ...input,
        user_id: this.ctx.userId,
        is_demo: this.ctx.isDemo,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as AgentRun;
  }

  async updateRun(id: string, patch: Partial<AgentRun>): Promise<AgentRun | null> {
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      const idx = state.runs.findIndex((r) => r.id === id);
      if (idx === -1) return null;
      state.runs[idx] = { ...state.runs[idx], ...patch };
      await saveDemoState(state);
      return state.runs[idx];
    }

    const sb = await this.getSupabase();
    if (!sb) return null;
    const { data, error } = await sb
      .from('agent_runs')
      .update(patch)
      .eq('id', id)
      .eq('user_id', this.ctx.userId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as AgentRun;
  }

  async getRun(id: string): Promise<AgentRun | null> {
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      return state.runs.find((r) => r.id === id) ?? null;
    }
    const sb = await this.getSupabase();
    if (!sb) return null;
    const { data } = await sb
      .from('agent_runs')
      .select('*')
      .eq('id', id)
      .eq('user_id', this.ctx.userId)
      .maybeSingle();
    return (data as AgentRun | null) ?? null;
  }

  async appendRunEvent(
    runId: string,
    stepName: string,
    eventType: AgentRunEvent['event_type'],
    message: string,
    metadata: Record<string, unknown> = {}
  ): Promise<AgentRunEvent> {
    const now = new Date().toISOString();
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      const event: AgentRunEvent = {
        id: crypto.randomUUID(),
        run_id: runId,
        user_id: this.ctx.userId,
        step_name: stepName,
        event_type: eventType,
        message,
        metadata,
        created_at: now,
      };
      state.events.push(event);
      await saveDemoState(state);
      return event;
    }

    const sb = await this.getSupabase();
    if (!sb) throw new Error('Supabase client is not configured');
    const { data, error } = await sb
      .from('agent_run_events')
      .insert({
        run_id: runId,
        user_id: this.ctx.userId,
        step_name: stepName,
        event_type: eventType,
        message,
        metadata,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as AgentRunEvent;
  }

  async listRunsWithEvents(limit = 20): Promise<{
    runs: AgentRun[];
    eventsByRun: Record<string, AgentRunEvent[]>;
  }> {
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      const cmap = new Map(state.campaigns.map((c) => [c.id, c.name]));
      const runs = state.runs
        .filter((r) => r.is_demo === this.ctx.isDemo)
        .slice(0, limit)
        .map((r) => ({
          ...r,
          campaign_name: r.campaign_id ? cmap.get(r.campaign_id) : undefined,
        }));
      const eventsByRun: Record<string, AgentRunEvent[]> = {};
      for (const run of runs) {
        eventsByRun[run.id] = state.events.filter((e) => e.run_id === run.id);
      }
      return { runs, eventsByRun };
    }

    if (!this.ctx.userId) return { runs: [], eventsByRun: {} };
    const sb = await this.getSupabase();
    if (!sb) return { runs: [], eventsByRun: {} };

    const { data: runRows, error } = await sb
      .from('agent_runs')
      .select('*, campaign:campaigns(name)')
      .eq('user_id', this.ctx.userId)
      .eq('is_demo', this.ctx.isDemo)
      .order('started_at', { ascending: false })
      .limit(limit);
    if (error) throw new Error(error.message);

    const runs = ((runRows as Array<AgentRun & { campaign?: { name: string } | null }>) ?? []).map(
      (r) => ({ ...r, campaign_name: r.campaign?.name ?? undefined })
    );

    const runIds = runs.map((r) => r.id);
    const eventsByRun: Record<string, AgentRunEvent[]> = {};
    if (runIds.length > 0) {
      const { data: evtRows } = await sb
        .from('agent_run_events')
        .select('*')
        .in('run_id', runIds)
        .order('created_at', { ascending: true });
      for (const evt of (evtRows as AgentRunEvent[]) ?? []) {
        if (!eventsByRun[evt.run_id]) eventsByRun[evt.run_id] = [];
        eventsByRun[evt.run_id].push(evt);
      }
    }

    return { runs, eventsByRun };
  }

  async listIntegrations(): Promise<IntegrationRecord[]> {
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      return state.integrations;
    }
    const sb = await this.getSupabase();
    if (!sb) return [];
    const { data } = await sb
      .from('integrations')
      .select('*')
      .eq('user_id', this.ctx.userId)
      .order('provider_key');
    return (data as IntegrationRecord[]) ?? [];
  }

  async upsertIntegration(
    providerKey: string,
    displayName: string,
    patch: Partial<IntegrationRecord>
  ): Promise<IntegrationRecord> {
    const now = new Date().toISOString();
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      const idx = state.integrations.findIndex((i) => i.provider_key === providerKey);
      if (idx >= 0) {
        state.integrations[idx] = {
          ...state.integrations[idx],
          ...patch,
          display_name: displayName,
          updated_at: now,
        };
        await saveDemoState(state);
        return state.integrations[idx];
      }
      const created: IntegrationRecord = {
        id: crypto.randomUUID(),
        user_id: this.ctx.userId,
        provider_key: providerKey,
        display_name: displayName,
        enabled: patch.enabled ?? true,
        config: patch.config ?? {},
        status: patch.status ?? 'unconfigured',
        last_tested_at: patch.last_tested_at ?? null,
        last_error: patch.last_error ?? null,
        created_at: now,
        updated_at: now,
      };
      state.integrations.push(created);
      await saveDemoState(state);
      return created;
    }

    const sb = await this.getSupabase();
    if (!sb) throw new Error('Supabase client is not configured');
    const { data, error } = await sb
      .from('integrations')
      .upsert(
        {
          user_id: this.ctx.userId,
          provider_key: providerKey,
          display_name: displayName,
          ...patch,
        },
        { onConflict: 'user_id,provider_key' }
      )
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as IntegrationRecord;
  }

  async recordSheetSync(
    record: Omit<SheetSyncRecord, 'id' | 'user_id' | 'created_at'>
  ): Promise<SheetSyncRecord> {
    const now = new Date().toISOString();
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      const entry: SheetSyncRecord = {
        ...record,
        id: crypto.randomUUID(),
        user_id: this.ctx.userId,
        created_at: now,
      };
      state.sheetSyncRecords.unshift(entry);
      await saveDemoState(state);
      return entry;
    }

    const sb = await this.getSupabase();
    if (!sb) throw new Error('Supabase client is not configured');
    const { data, error } = await sb
      .from('sheet_sync_records')
      .insert({ ...record, user_id: this.ctx.userId })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as SheetSyncRecord;
  }

  async listSheetSyncHistory(limit = 30): Promise<SheetSyncRecord[]> {
    if (await this.useLocalDemo()) {
      const state = await loadDemoState();
      return state.sheetSyncRecords.slice(0, limit);
    }
    const sb = await this.getSupabase();
    if (!sb) return [];
    const { data } = await sb
      .from('sheet_sync_records')
      .select('*')
      .eq('user_id', this.ctx.userId)
      .order('created_at', { ascending: false })
      .limit(limit);
    return (data as SheetSyncRecord[]) ?? [];
  }

  async getProviderKeysForExistingLeads(): Promise<Map<string, string[]>> {
    const map = new Map<string, string[]>();
    if (await this.useLocalDemo()) {
      return map;
    }
    const sb = await this.getSupabase();
    if (!sb) return map;
    const { data } = await sb
      .from('lead_sources')
      .select('lead_id, provider_name, provider_business_id')
      .eq('user_id', this.ctx.userId);
    for (const row of (data as Array<{ lead_id: string; provider_name: string; provider_business_id: string }>) ?? []) {
      const arr = map.get(row.lead_id) ?? [];
      arr.push(`${row.provider_name}:${row.provider_business_id}`);
      map.set(row.lead_id, arr);
    }
    return map;
  }
}

export async function updateLeadStatusSafe(
  repo: ScoutRepository,
  leadId: string,
  leadStatus: LeadStatus
): Promise<Lead | null> {
  return repo.updateLead(leadId, { lead_status: leadStatus });
}

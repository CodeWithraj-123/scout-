import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  SHEET_COLUMNS,
  formatLeadToSheetRow,
  syncLeadsToGoogleSheet,
} from '../src/lib/sheets/google-sheets';
import { ScoutRepository, resetDemoState } from '../src/lib/store/repository';
import { TEST_STORE_USER_ID } from '../src/lib/store/demo-data';
import type { Lead } from '../src/types/scout';
import type { sheets_v4 } from 'googleapis';

const SAMPLE_LEAD: Lead = {
  id: 'lead-uuid-123',
  user_id: TEST_STORE_USER_ID,
  campaign_id: 'camp-1',
  is_demo: true,
  business_name: 'Bright Smile Clinic',
  normalized_name: 'bright smile clinic',
  category: 'Dental Clinic',
  address: '10 Main St',
  normalized_address: '10 main',
  city: 'New Delhi',
  state: 'Delhi',
  country: 'India',
  phone: '+91 98110 00001',
  normalized_phone: '9811000001',
  email: 'info@brightsmile.example',
  official_website: null,
  website_domain: null,
  website_status: 'No Official Website Found',
  social_urls: ['https://instagram.com/brightsmile'],
  listing_url: 'https://www.openstreetmap.org/node/1',
  rating: 4.7,
  review_count: 55,
  lead_score: 90,
  score_breakdown: {
    opportunity: 40,
    relevance: 22,
    contact: 16,
    confidence: 12,
    reasons: ['No official website'],
    priority: 'High',
  },
  confidence_score: 84,
  qualification_status: 'qualified',
  opportunity_summary: 'Needs official clinic website',
  recommended_service: 'Clinic Website + Booking',
  website_audit_summary: 'No website',
  outreach_angle: 'Free homepage preview',
  outreach_whatsapp: 'Hi Bright Smile team...',
  outreach_instagram: 'Hi Bright Smile...',
  outreach_email: 'Subject: Website...',
  source_urls: ['https://www.openstreetmap.org/node/1'],
  verification_evidence: {},
  verified_at: '2026-11-30T00:00:00Z',
  discovery_date: '2026-11-30',
  lead_status: 'New',
  google_sheets_sync_status: 'pending',
  sheet_row_id: null,
  created_at: '2026-11-30T00:00:00Z',
  updated_at: '2026-11-30T00:00:00Z',
  campaign_name: 'Delhi Dental',
};

describe('Google Sheets Synchronization & Data Ownership', () => {
  beforeEach(async () => {
    await resetDemoState();
  });

  it('formats all 22 required spreadsheet columns cleanly', () => {
    expect(SHEET_COLUMNS).toHaveLength(22);
    const row = formatLeadToSheetRow(SAMPLE_LEAD, 'Call tomorrow');
    expect(row).toHaveLength(22);
    expect(row[0]).toBe('lead-uuid-123');
    expect(row[2]).toBe('Bright Smile Clinic');
    expect(row[20]).toBe('New');
    expect(row[21]).toBe('Call tomorrow');
  });

  it('prevents duplicate rows by updating existing Lead IDs and retries transient errors', async () => {
    let getColCalls = 0;
    const batchUpdateMock = vi.fn().mockResolvedValue({});
    const appendMock = vi.fn().mockResolvedValue({});

    const fakeClient = {
      spreadsheets: {
        get: vi.fn().mockResolvedValue({
          data: { sheets: [{ properties: { title: 'SCOUT Leads' } }] },
        }),
        batchUpdate: vi.fn().mockResolvedValue({}),
        values: {
          get: vi.fn().mockImplementation(async ({ range }: { range: string }) => {
            if (range.includes('A1:V1')) {
              return { data: { values: [[...SHEET_COLUMNS]] } };
            }
            getColCalls++;
            if (getColCalls === 1) {
              throw new Error('Transient 503');
            }
            return { data: { values: [['lead-uuid-123']] } };
          }),
          update: vi.fn().mockResolvedValue({}),
          batchUpdate: batchUpdateMock,
          append: appendMock,
        },
      },
    } as unknown as sheets_v4.Sheets;

    const result = await syncLeadsToGoogleSheet({
      spreadsheetId: 'sheet-123',
      worksheetName: 'SCOUT Leads',
      leads: [SAMPLE_LEAD],
      clientOverride: fakeClient,
    });

    expect(result.ok).toBe(true);
    expect(result.syncedLeadIds).toEqual(['lead-uuid-123']);
    expect(result.rowMap['lead-uuid-123']).toBe(2);
    expect(batchUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        requestBody: expect.objectContaining({
          valueInputOption: 'RAW',
        }),
      })
    );
    expect(appendMock).not.toHaveBeenCalled();
  });

  it('isolates live repository when Supabase is unconfigured and handles campaign ownership', async () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    // Live (non-demo) repository returns empty data rather than leaking demo leads
    const liveRepo = new ScoutRepository({ userId: 'real-user-1', isDemo: false });
    const liveLeads = await liveRepo.listLeads();
    expect(liveLeads).toEqual([]);

    // Demo repository stores & updates campaigns and lead notes cleanly
    const demoRepo = new ScoutRepository({ userId: TEST_STORE_USER_ID, isDemo: true });
    const created = await demoRepo.createCampaign({
      name: 'Owned Campaign',
      niche: 'Restaurants',
      categories: ['Restaurant'],
      country: 'India',
      state: 'Karnataka',
      city: 'Bengaluru',
      area: null,
      search_radius_km: 10,
      daily_lead_target: 10,
      min_rating: null,
      min_review_count: null,
      website_criteria: ['no_website'],
      preferred_sources: ['osm_overpass'],
      execution_time: '08:00',
      timezone: 'Asia/Kolkata',
      max_search_attempts: 4,
      max_api_budget: 25,
      status: 'active',
    });
    expect(created.user_id).toBe(TEST_STORE_USER_ID);
    expect(created.is_demo).toBe(true);

    if (prevUrl) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevKey) process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevKey;
  });
});

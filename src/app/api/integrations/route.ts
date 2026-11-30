import { NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { getActiveSession } from '@/lib/auth/session';
import { getEnvironmentStatus } from '@/lib/config';
import { ScoutRepository } from '@/lib/store/repository';
import { testGoogleSheetsConnection } from '@/lib/sheets/google-sheets';
import { redactSecrets } from '@/lib/utils';

export async function GET() {
  const session = await getActiveSession();
  if (!session.authenticated || !session.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const env = getEnvironmentStatus();
  const repo = new ScoutRepository({
    userId: session.userId,
    isDemo: false,
  });
  const saved = await repo.listIntegrations();

  return NextResponse.json({
    environment: {
      ...env,
      serviceAccountEmailHint: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL
        ? process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL.replace(/(.{4}).*(@.*)/, '$1***$2')
        : null,
      defaultSpreadsheetId: process.env.GOOGLE_SHEETS_SPREADSHEET_ID ?? '',
      defaultWorksheetName: process.env.GOOGLE_SHEETS_WORKSHEET_NAME ?? 'SCOUT Leads',
    },
    integrations: saved,
  });
}

export async function POST(request: Request) {
  const session = await getActiveSession();
  if (!session.authenticated || !session.userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      action: 'save' | 'test';
      providerKey: string;
      displayName: string;
      enabled?: boolean;
      config?: Record<string, unknown>;
    };

    const repo = new ScoutRepository({
      userId: session.userId,
      isDemo: false,
    });

    if (body.action === 'save') {
      const updated = await repo.upsertIntegration(body.providerKey, body.displayName, {
        enabled: body.enabled ?? true,
        config: body.config ?? {},
      });
      return NextResponse.json({ integration: updated });
    }

    let ok = false;
    let message = '';
    let details: Record<string, unknown> = {};

    if (body.providerKey === 'gemini') {
      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        message = 'GEMINI_API_KEY is not set in server environment variables.';
      } else {
        const ai = new GoogleGenAI({ apiKey });
        const primary = process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash';
        const modelsToTry = Array.from(
          new Set([primary, 'gemini-3.7-flash', 'gemini-3.5-flash-lite'])
        );
        let lastErr = '';
        for (const model of modelsToTry) {
          try {
            const res = await ai.models.generateContent({
              model,
              contents: 'Reply with OK',
            });
            if (res.text) {
              ok = true;
              message = `Connected to Gemini (${model})`;
              break;
            }
          } catch (err) {
            lastErr = redactSecrets(err instanceof Error ? err.message : 'Gemini test failed');
          }
        }
        if (!ok) {
          message = lastErr || 'Empty response from Gemini API';
        }
      }
    } else if (body.providerKey === 'google_sheets') {
      const spreadsheetId =
        (body.config?.spreadsheetId as string | undefined)?.trim() ||
        process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim() ||
        '';
      const worksheetName =
        (body.config?.worksheetName as string | undefined)?.trim() ||
        process.env.GOOGLE_SHEETS_WORKSHEET_NAME?.trim() ||
        'SCOUT Leads';
      const testRes = await testGoogleSheetsConnection(spreadsheetId, worksheetName);
      ok = testRes.ok;
      message = testRes.ok
        ? `Connected to "${testRes.spreadsheetTitle}" (${testRes.sheets?.length ?? 0} sheet tab(s))`
        : redactSecrets(testRes.error ?? 'Google Sheets connection failed');
      details = { ...testRes };
    } else if (body.providerKey === 'osm_overpass') {
      try {
        const nomRes = await fetch(
          'https://nominatim.openstreetmap.org/search?format=json&limit=1&q=New+Delhi',
          {
            headers: {
              'User-Agent': 'SCOUT-LeadAgent/1.0 (+https://scout-lead-agent.vercel.app)',
              Accept: 'application/json',
            },
            signal: AbortSignal.timeout(8000),
          }
        );

        const endpoint =
          process.env.OVERPASS_API_URL?.trim() || 'https://overpass-api.de/api/interpreter';
        const opRes = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': 'SCOUT-LeadAgent/1.0 (+https://scout-lead-agent.vercel.app)',
          },
          body: 'data=' + encodeURIComponent('[out:json][timeout:5];out;'),
          signal: AbortSignal.timeout(8000),
        }).catch(() => null);

        if (opRes?.ok) {
          ok = true;
          message = 'Connected to OpenStreetMap Overpass & Nominatim.';
        } else if (nomRes.ok) {
          ok = true;
          message = `Connected to OpenStreetMap Nominatim POI search (Overpass busy: HTTP ${opRes?.status ?? 'timeout'}).`;
        } else {
          message = `OpenStreetMap check failed (Nominatim HTTP ${nomRes.status}).`;
        }
      } catch (err) {
        message = err instanceof Error ? err.message : 'OpenStreetMap unreachable';
      }
    } else if (body.providerKey === 'supabase') {
      const env = getEnvironmentStatus();
      ok = env.supabaseConfigured;
      message = ok
        ? 'Supabase URL and anon key configured.'
        : 'Supabase environment variables are missing.';
    } else if (body.providerKey === 'web_search') {
      const env = getEnvironmentStatus();
      ok = env.webSearchConfigured;
      message = ok
        ? `Free web search configured (${env.webSearchProvider}).`
        : 'Optional: set TAVILY_API_KEY (1,000 free/mo, no card) to verify unlisted websites.';
    } else if (body.providerKey === 'scheduler') {
      const env = getEnvironmentStatus();
      ok = env.supabaseAdminConfigured;
      message = ok
        ? 'Scheduler engine ready (GitHub Actions / /api/cron/run-due).'
        : 'Requires SUPABASE_SERVICE_ROLE_KEY for unattended GitHub Actions runs.';
    }

    const updated = await repo.upsertIntegration(body.providerKey, body.displayName, {
      enabled: body.enabled ?? true,
      config: body.config ?? {},
      status: ok ? 'connected' : 'error',
      last_tested_at: new Date().toISOString(),
      last_error: ok ? null : message,
    });

    return NextResponse.json({ ok, message, details, integration: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Integration action failed' },
      { status: 400 }
    );
  }
}

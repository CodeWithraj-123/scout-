import type { CandidateBusiness } from '@/types/scout';
import { checkRateLimit } from '@/lib/security/rate-limit';
import type {
  BusinessDiscoveryProvider,
  DiscoveryProviderResult,
  DiscoveryQuery,
} from './types';

export interface WebSearchResultItem {
  title: string;
  link: string;
  snippet: string;
}

/**
 * Runs a free-tier, no-credit-card web search using Tavily (1,000/mo free)
 * or Serper (2,500 one-time free credits).
 */
export async function runLicensedWebSearch(
  query: string,
  count = 6
): Promise<{ results: WebSearchResultItem[]; provider: string | null; error?: string }> {
  const tavilyKey = process.env.TAVILY_API_KEY?.trim();
  const serperKey = process.env.SERPER_API_KEY?.trim();

  if (!tavilyKey && !serperKey) {
    return {
      results: [],
      provider: null,
      error: 'No free web search API key configured (TAVILY_API_KEY or SERPER_API_KEY).',
    };
  }

  const rl = checkRateLimit('web_search', 12, 60_000);
  if (!rl.allowed) {
    return { results: [], provider: null, error: 'Web search rate limit exceeded.' };
  }

  if (tavilyKey) {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: tavilyKey,
        query,
        max_results: count,
        search_depth: 'basic',
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      return { results: [], provider: 'tavily', error: `Tavily HTTP ${res.status}` };
    }
    const json = (await res.json()) as {
      results?: Array<{ title?: string; url?: string; content?: string }>;
    };
    return {
      provider: 'tavily',
      results: (json.results ?? [])
        .filter((r) => r.url)
        .map((r) => ({
          title: r.title ?? '',
          link: r.url ?? '',
          snippet: r.content ?? '',
        })),
    };
  }

  const res = await fetch('https://google.serper.dev/search', {
    method: 'POST',
    headers: {
      'X-API-KEY': serperKey!,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ q: query, num: count }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    return { results: [], provider: 'serper', error: `Serper HTTP ${res.status}` };
  }
  const json = (await res.json()) as {
    organic?: Array<{ title?: string; link?: string; snippet?: string }>;
  };
  return {
    provider: 'serper',
    results: (json.organic ?? [])
      .filter((r) => r.link)
      .map((r) => ({
        title: r.title ?? '',
        link: r.link ?? '',
        snippet: r.snippet ?? '',
      })),
  };
}

export class WebSearchDiscoveryProvider implements BusinessDiscoveryProvider {
  key = 'web_search' as const;
  displayName = 'Free Web Search API (Tavily / Serper)';

  isAvailable(): boolean {
    return Boolean(
      process.env.TAVILY_API_KEY?.trim() || process.env.SERPER_API_KEY?.trim()
    );
  }

  async discover(query: DiscoveryQuery): Promise<DiscoveryProviderResult> {
    if (!this.isAvailable()) {
      return {
        provider: this.key,
        candidates: [],
        apiCallsUsed: 0,
        attribution: 'Web Search API',
        warning: 'No TAVILY_API_KEY or SERPER_API_KEY configured.',
      };
    }

    const search = await runLicensedWebSearch(query.searchQueryText, Math.min(query.limit, 10));
    if (search.error) {
      return {
        provider: this.key,
        candidates: [],
        apiCallsUsed: 1,
        attribution: search.provider ?? 'Web Search',
        warning: search.error,
      };
    }

    const candidates: CandidateBusiness[] = search.results.map((item, idx) => ({
      provider: this.key,
      providerBusinessId: `${search.provider}:${Buffer.from(item.link).toString('base64url').slice(0, 24)}:${idx}`,
      businessName: item.title.split(/[|\-–]/)[0]?.trim() || item.title,
      category: query.niche,
      address: null,
      city: query.city,
      state: query.state ?? null,
      country: query.country,
      phone: null,
      email: null,
      listedWebsite: item.link,
      socialUrls: [],
      listingUrl: item.link,
      rating: null,
      reviewCount: null,
      rawAttribution: `Discovered via ${search.provider} search API`,
      rawPayload: { title: item.title, snippet: item.snippet },
    }));

    return {
      provider: this.key,
      candidates,
      apiCallsUsed: 1,
      attribution: `Search API (${search.provider})`,
    };
  }
}

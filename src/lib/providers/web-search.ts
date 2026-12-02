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
  displayName = 'Free Search & Places API (Serper Maps / Tavily)';

  isAvailable(): boolean {
    return Boolean(
      process.env.SERPER_API_KEY?.trim() || process.env.TAVILY_API_KEY?.trim()
    );
  }

  async discover(query: DiscoveryQuery): Promise<DiscoveryProviderResult> {
    if (!this.isAvailable()) {
      return {
        provider: this.key,
        candidates: [],
        apiCallsUsed: 0,
        attribution: 'Web Search API',
        warning: 'No SERPER_API_KEY or TAVILY_API_KEY configured.',
      };
    }

    const serperKey = process.env.SERPER_API_KEY?.trim();
    if (serperKey) {
      const rl = checkRateLimit('web_search', 12, 60_000);
      if (!rl.allowed) {
        return {
          provider: this.key,
          candidates: [],
          apiCallsUsed: 0,
          attribution: 'Serper Places',
          warning: 'Search rate limit exceeded.',
        };
      }

      const cityCountry = [query.city, query.country].filter(Boolean).join(', ');
      const payloadBody =
        query.attempt === 1
          ? { q: query.searchQueryText, page: query.attempt }
          : { q: query.niche, location: cityCountry, page: query.attempt };

      try {
        let res = await fetch('https://google.serper.dev/places', {
          method: 'POST',
          headers: {
            'X-API-KEY': serperKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payloadBody),
          signal: AbortSignal.timeout(10000),
        });

        let json = res.ok
          ? ((await res.json()) as {
              places?: Array<{
                position?: number;
                title?: string;
                address?: string;
                rating?: number;
                ratingCount?: number;
                category?: string;
                phoneNumber?: string;
                website?: string;
                placeId?: string;
                cid?: string;
              }>;
            })
          : { places: [] };

        if ((!json.places || json.places.length === 0) && cityCountry) {
          res = await fetch('https://google.serper.dev/places', {
            method: 'POST',
            headers: {
              'X-API-KEY': serperKey,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              q: `${query.niche} ${cityCountry}`,
              page: query.attempt,
            }),
            signal: AbortSignal.timeout(10000),
          });
          if (res.ok) {
            json = await res.json();
          }
        }

        if (res.ok) {
          const candidates: CandidateBusiness[] = (json.places ?? [])
            .filter((p) => p.title)
            .slice(0, query.limit)
            .map((p, idx) => ({
              provider: this.key,
              providerBusinessId: `serper:${p.placeId || p.cid || `${query.attempt}-${idx}`}`,
              businessName: p.title ?? query.niche,
              category: p.category || query.niche,
              address: p.address ?? null,
              city: query.city,
              state: query.state ?? null,
              country: query.country,
              phone: p.phoneNumber ?? null,
              email: null,
              listedWebsite: p.website ?? null,
              socialUrls: [],
              listingUrl: p.cid
                ? `https://www.google.com/maps?cid=${p.cid}`
                : null,
              rating: typeof p.rating === 'number' ? p.rating : null,
              reviewCount:
                typeof p.ratingCount === 'number' ? p.ratingCount : null,
              rawAttribution: 'Google Maps Places via Serper API',
              rawPayload: { placeId: p.placeId, cid: p.cid },
            }));

          return {
            provider: this.key,
            candidates,
            apiCallsUsed: 1,
            attribution: 'Google Maps Places via Serper',
          };
        }
      } catch {
        // Fall through to generic web search
      }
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

    const candidates: CandidateBusiness[] = search.results
      .filter((item) => {
        const lowerTitle = item.title.toLowerCase();
        const isListicle =
          /\b(top\s*\d+|\d+\s+coolest|\d+\s+best|best\s+top|businesses\s+in|stores\s+in|directory|list\s+of|near\s+me)\b/i.test(
            lowerTitle
          );
        if (isListicle) return false;
        try {
          const host = new URL(item.link).hostname.toLowerCase().replace(/^www\./, '');
          const blockedHosts = [
            'wanderlog.com',
            'vymaps.net',
            'cybo.com',
            'yappe.in',
            'bdir.in',
            'justdial.com',
            'sulekha.com',
            'indiamart.com',
            'magicpin.in',
            'lbb.in',
            'tripadvisor.',
            'yelp.com',
            'threebestrated.',
            'reddit.com',
            'quora.com',
            'wikipedia.org',
          ];
          if (blockedHosts.some((b) => host.includes(b))) return false;
        } catch {
          return false;
        }
        return true;
      })
      .map((item, idx) => ({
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
      warning:
        candidates.length === 0
          ? 'Tavily search returned only directory/listicle pages. Use OpenStreetMap or Serper Google Maps Places for individual businesses.'
          : undefined,
    };
  }
}

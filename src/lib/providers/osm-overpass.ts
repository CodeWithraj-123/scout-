import type { CandidateBusiness } from '@/types/scout';
import { checkRateLimit } from '@/lib/security/rate-limit';
import type {
  BusinessDiscoveryProvider,
  DiscoveryProviderResult,
  DiscoveryQuery,
} from './types';

interface OsmTagFilter {
  key: string;
  value?: string;
}

const NICHE_TAG_MAP: Array<{ keywords: string[]; tags: OsmTagFilter[] }> = [
  {
    keywords: ['dental', 'dentist', 'orthodont'],
    tags: [
      { key: 'amenity', value: 'dentist' },
      { key: 'healthcare', value: 'dentist' },
    ],
  },
  {
    keywords: ['clinic', 'medical', 'doctor', 'hospital', 'physio'],
    tags: [
      { key: 'amenity', value: 'clinic' },
      { key: 'amenity', value: 'doctors' },
      { key: 'healthcare' },
    ],
  },
  {
    keywords: ['beauty', 'salon', 'hair', 'spa', 'parlour', 'parlor'],
    tags: [
      { key: 'shop', value: 'beauty' },
      { key: 'shop', value: 'hairdresser' },
      { key: 'leisure', value: 'spa' },
    ],
  },
  {
    keywords: ['interior', 'architect', 'design'],
    tags: [
      { key: 'office', value: 'architect' },
      { key: 'office', value: 'interior_design' },
      { key: 'shop', value: 'interior_decoration' },
    ],
  },
  {
    keywords: ['jewel', 'gold', 'diamond'],
    tags: [{ key: 'shop', value: 'jewelry' }],
  },
  {
    keywords: ['restaurant', 'cafe', 'food', 'dining', 'bakery'],
    tags: [
      { key: 'amenity', value: 'restaurant' },
      { key: 'amenity', value: 'cafe' },
      { key: 'shop', value: 'bakery' },
    ],
  },
  {
    keywords: ['gym', 'fitness', 'yoga'],
    tags: [{ key: 'leisure', value: 'fitness_centre' }],
  },
  {
    keywords: ['hotel', 'resort', 'stay'],
    tags: [{ key: 'tourism', value: 'hotel' }],
  },
  {
    keywords: ['real estate', 'property', 'realtor'],
    tags: [{ key: 'office', value: 'estate_agent' }],
  },
  {
    keywords: ['law', 'legal', 'advocate', 'accountant', 'ca'],
    tags: [
      { key: 'office', value: 'lawyer' },
      { key: 'office', value: 'accountant' },
    ],
  },
  {
    keywords: ['cloth', 'fashion', 'boutique', 'apparel', 'garment', 'textile', 'saree'],
    tags: [
      { key: 'shop', value: 'clothes' },
      { key: 'shop', value: 'boutique' },
    ],
  },
  {
    keywords: ['perfume', 'fragrance', 'attar', 'cosmetic', 'skincare'],
    tags: [
      { key: 'shop', value: 'perfumery' },
      { key: 'shop', value: 'cosmetics' },
    ],
  },
];

export function resolveOsmTags(niche: string, categories: string[]): OsmTagFilter[] {
  const haystack = `${niche} ${categories.join(' ')}`.toLowerCase();
  const matched: OsmTagFilter[] = [];
  for (const entry of NICHE_TAG_MAP) {
    if (entry.keywords.some((kw) => haystack.includes(kw))) {
      matched.push(...entry.tags);
    }
  }
  if (matched.length > 0) return matched;
  return [{ key: 'shop' }, { key: 'amenity' }, { key: 'office' }];
}

const geocodeCache = new Map<string, { lat: number; lon: number; expiresAt: number }>();
const overpassCache = new Map<string, { candidates: CandidateBusiness[]; expiresAt: number }>();
let overpassCooldownUntil = 0;

function singularizeTerm(term: string): string {
  return term
    .replace(/\bclinics\b/gi, 'clinic')
    .replace(/\bsalons\b/gi, 'salon')
    .replace(/\brestaurants\b/gi, 'restaurant')
    .replace(/\bdesigners\b/gi, 'designer')
    .replace(/\bwholesalers\b/gi, 'wholesaler')
    .replace(/\bstudios\b/gi, 'studio')
    .replace(/\bhospitals\b/gi, 'hospital')
    .replace(/\bbakeries\b/gi, 'bakery')
    .replace(/\bschools\b/gi, 'school')
    .replace(/\bhotels\b/gi, 'hotel')
    .replace(/\bstores\b/gi, 'store')
    .replace(/\bshops\b/gi, 'shop')
    .replace(/\bbrands\b/gi, 'brand')
    .trim();
}

function cleanPrimaryPhone(raw: string | undefined): string | null {
  if (!raw) return null;
  const first = raw.split(/[;,/]/)[0]?.trim();
  return first || null;
}

async function geocodeLocation(locationQuery: string): Promise<{ lat: number; lon: number } | null> {
  const cached = geocodeCache.get(locationQuery.toLowerCase());
  if (cached && cached.expiresAt > Date.now()) {
    return { lat: cached.lat, lon: cached.lon };
  }

  const rl = checkRateLimit('nominatim', 1, 1100);
  if (!rl.allowed) {
    await new Promise((r) => setTimeout(r, rl.retryAfterMs));
  }

  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(locationQuery)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'SCOUT-LeadAgent/1.0 (https://github.com/scout-agent)',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) return null;
  const data = (await res.json()) as Array<{ lat: string; lon: string }>;
  if (!data.length) return null;

  const coords = { lat: Number(data[0].lat), lon: Number(data[0].lon) };
  if (Number.isNaN(coords.lat) || Number.isNaN(coords.lon)) return null;

  geocodeCache.set(locationQuery.toLowerCase(), {
    ...coords,
    expiresAt: Date.now() + 24 * 3600 * 1000,
  });
  return coords;
}

const SOCIAL_HOSTS = ['instagram.com', 'facebook.com', 'fb.com', 'linkedin.com', 'twitter.com', 'x.com', 'youtube.com', 'wa.me'];

function classifyListedUrl(url: string | null): { website: string | null; socials: string[] } {
  if (!url) return { website: null, socials: [] };
  const trimmed = url.trim();
  if (!trimmed) return { website: null, socials: [] };
  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const host = new URL(normalized).hostname.toLowerCase().replace(/^www\./, '');
    if (SOCIAL_HOSTS.some((s) => host === s || host.endsWith(`.${s}`))) {
      return { website: null, socials: [normalized] };
    }
    return { website: normalized, socials: [] };
  } catch {
    return { website: null, socials: [] };
  }
}

interface NominatimPlaceItem {
  osm_type?: 'node' | 'way' | 'relation';
  osm_id?: number;
  category?: string;
  type?: string;
  name?: string;
  display_name?: string;
  address?: Record<string, string>;
  extratags?: Record<string, string>;
}

async function searchNominatimBusinesses(
  query: DiscoveryQuery
): Promise<CandidateBusiness[]> {
  const tags = resolveOsmTags(query.niche, query.categories);
  const tagTerms = tags
    .map((t) => t.value || t.key)
    .filter(Boolean)
    .slice(0, 2);

  const singularNiche = singularizeTerm(query.niche);
  const areaLoc = [query.area, query.city].filter(Boolean).join(', ');
  const cityLoc = query.city;
  const stateLoc = query.state || query.country;

  const queryCandidates = Array.from(
    new Set(
      [
        areaLoc ? `${singularNiche} ${areaLoc}` : '',
        `${singularNiche} ${cityLoc}`,
        ...tagTerms.map((t) => `${t} ${cityLoc}`),
        stateLoc ? `${singularNiche} ${stateLoc}` : '',
      ]
        .map((q) => q.trim())
        .filter(Boolean)
    )
  ).slice(0, 3);

  const results: CandidateBusiness[] = [];
  const seenIds = new Set<string>();

  for (const searchTerms of queryCandidates) {
    if (results.length >= Math.max(query.limit * 2, 15)) break;

    const rl = checkRateLimit('nominatim', 1, 1100);
    if (!rl.allowed) {
      await new Promise((r) => setTimeout(r, rl.retryAfterMs));
    }

    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&extratags=1&addressdetails=1&limit=${Math.min(
      Math.max(query.limit * 2, 20),
      40
    )}&q=${encodeURIComponent(searchTerms)}`;

    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'SCOUT-LeadAgent/1.0 (+https://scout-lead-agent.vercel.app)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) continue;
      const items = (await res.json()) as NominatimPlaceItem[];

      for (const item of items) {
        if (!item.osm_id || !item.osm_type) continue;
        const pid = `${item.osm_type}/${item.osm_id}`;
        if (seenIds.has(pid)) continue;
        seenIds.add(pid);

        const tagsMap = item.extratags ?? {};
        const addr = item.address ?? {};
        const bizName = item.name?.trim() || item.display_name?.split(',')[0]?.trim();
        if (!bizName) continue;

        const rawWebsite = tagsMap.website || tagsMap['contact:website'] || tagsMap.url || null;
        const { website, socials } = classifyListedUrl(rawWebsite);
        const extraSocials = [
          tagsMap['contact:instagram'],
          tagsMap['contact:facebook'],
          tagsMap.instagram,
          tagsMap.facebook,
        ]
          .filter((s): s is string => Boolean(s && s.trim()))
          .map((s) => (s.startsWith('http') ? s : `https://instagram.com/${s.replace(/^@/, '')}`));

        const addressParts = [
          addr.house_number,
          addr.road,
          addr.suburb || addr.neighbourhood,
        ].filter(Boolean);

        results.push({
          provider: 'osm_overpass',
          providerBusinessId: pid,
          businessName: bizName,
          category: (item.type || query.niche).replace(/_/g, ' '),
          address: addressParts.length ? addressParts.join(', ') : item.display_name ?? null,
          city: addr.city || addr.town || addr.state_district || query.city,
          state: addr.state || query.state || null,
          country: addr.country || query.country,
          phone: cleanPrimaryPhone(
            tagsMap.phone || tagsMap['contact:phone'] || tagsMap['contact:mobile']
          ),
          email: tagsMap.email || tagsMap['contact:email'] || null,
          listedWebsite: website,
          socialUrls: Array.from(new Set([...socials, ...extraSocials])),
          listingUrl: `https://www.openstreetmap.org/${item.osm_type}/${item.osm_id}`,
          rating: null,
          reviewCount: null,
          rawAttribution: '© OpenStreetMap contributors (ODbL)',
          rawPayload: { source: 'nominatim', osmType: item.osm_type, osmId: item.osm_id, tags: tagsMap },
        });
      }
    } catch {
      // Try next query variant
    }
  }

  return results;
}

export class OsmOverpassProvider implements BusinessDiscoveryProvider {
  key = 'osm_overpass' as const;
  displayName = 'OpenStreetMap & Overpass API';

  isAvailable(): boolean {
    return true;
  }

  async discover(query: DiscoveryQuery): Promise<DiscoveryProviderResult> {
    const locationStr = [query.area, query.city, query.state, query.country]
      .filter(Boolean)
      .join(', ');
    const cacheKey = `${locationStr}::${query.niche}::${query.categories.join(',')}::${query.attempt}`.toLowerCase();

    const cached = overpassCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        provider: this.key,
        candidates: cached.candidates.slice(0, query.limit),
        apiCallsUsed: 0,
        attribution: '© OpenStreetMap contributors (ODbL)',
      };
    }

    if (Date.now() < overpassCooldownUntil) {
      const nominatimDirect = await searchNominatimBusinesses(query);
      if (nominatimDirect.length > 0) {
        overpassCache.set(cacheKey, {
          candidates: nominatimDirect,
          expiresAt: Date.now() + 15 * 60 * 1000,
        });
      }
      return {
        provider: this.key,
        candidates: nominatimDirect.slice(0, query.limit),
        apiCallsUsed: 2,
        attribution: '© OpenStreetMap contributors (ODbL)',
      };
    }

    const coords = await geocodeLocation(locationStr);
    if (!coords) {
      const nominatimDirect = await searchNominatimBusinesses(query);
      return {
        provider: this.key,
        candidates: nominatimDirect.slice(0, query.limit),
        apiCallsUsed: 2,
        attribution: '© OpenStreetMap contributors (ODbL)',
        warning:
          nominatimDirect.length === 0
            ? `Could not geocode location "${locationStr}" via Nominatim.`
            : undefined,
      };
    }

    const radiusMeters = Math.min(Math.max((query.radiusKm ?? 10) * 1000, 1000), 35000);
    const expandedRadius = query.attempt > 1 ? Math.min(radiusMeters + query.attempt * 3000, 40000) : radiusMeters;
    const tagFilters = resolveOsmTags(query.niche, query.categories);
    const maxElements = Math.min(Math.max(query.limit * 4, 40), 150);

    const clauses = tagFilters
      .map((tf) => {
        const selector = tf.value ? `["${tf.key}"="${tf.value}"]` : `["${tf.key}"]`;
        return `  nwr${selector}["name"](around:${expandedRadius},${coords.lat},${coords.lon});`;
      })
      .join('\n');

    const ql = `[out:json][timeout:10];(\n${clauses}\n);out center ${maxElements};`;

    const rl = checkRateLimit('overpass', 2, 3000);
    if (!rl.allowed) {
      await new Promise((r) => setTimeout(r, rl.retryAfterMs));
    }

    const endpoints = process.env.OVERPASS_API_URL?.trim()
      ? [process.env.OVERPASS_API_URL.trim()]
      : ['https://overpass-api.de/api/interpreter'];

    let res: Response | null = null;
    for (const endpoint of endpoints) {
      try {
        const attemptRes = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': 'SCOUT-LeadAgent/1.0 (+https://scout-lead-agent.vercel.app)',
            Accept: 'application/json, text/plain, */*',
          },
          body: `data=${encodeURIComponent(ql)}`,
          signal: AbortSignal.timeout(7000),
        });
        if (attemptRes.ok) {
          res = attemptRes;
          break;
        }
        res = attemptRes;
      } catch {
        // Try fallback
      }
    }

    if (!res || !res.ok) {
      overpassCooldownUntil = Date.now() + 5 * 60 * 1000;
      const nominatimCandidates = await searchNominatimBusinesses(query);
      if (nominatimCandidates.length > 0) {
        overpassCache.set(cacheKey, {
          candidates: nominatimCandidates,
          expiresAt: Date.now() + 15 * 60 * 1000,
        });
      }
      return {
        provider: this.key,
        candidates: nominatimCandidates.slice(0, query.limit),
        apiCallsUsed: 3,
        attribution: '© OpenStreetMap contributors (ODbL)',
        warning:
          nominatimCandidates.length > 0
            ? `Overpass server busy (${res ? `HTTP ${res.status}` : 'timeout'}); used OpenStreetMap Nominatim POI fallback.`
            : `Overpass API returned ${res ? `HTTP ${res.status}` : 'network timeout'}. Public Overpass servers may shed load temporarily.`,
      };
    }

    const json = (await res.json()) as {
      elements?: Array<{
        type: 'node' | 'way' | 'relation';
        id: number;
        tags?: Record<string, string>;
      }>;
    };

    const keywords = [query.niche, ...query.categories]
      .join(' ')
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 2);

    const elements = json.elements ?? [];
    const candidates: CandidateBusiness[] = [];

    for (const el of elements) {
      const tags = el.tags ?? {};
      const name = tags.name?.trim();
      if (!name) continue;

      const rawCategory =
        tags.healthcare ||
        tags.amenity ||
        tags.shop ||
        tags.office ||
        tags.leisure ||
        tags.tourism ||
        query.niche;

      const nameAndCat = `${name} ${rawCategory} ${tags.description ?? ''}`.toLowerCase();
      // For generic fallback tags, require keyword relevance
      if (tagFilters.some((t) => !t.value) && keywords.length > 0) {
        if (!keywords.some((kw) => nameAndCat.includes(kw))) {
          continue;
        }
      }

      const rawWebsite = tags.website || tags['contact:website'] || tags.url || null;
      const { website, socials } = classifyListedUrl(rawWebsite);

      const extraSocials = [
        tags['contact:instagram'],
        tags['contact:facebook'],
        tags.instagram,
        tags.facebook,
      ]
        .filter((s): s is string => Boolean(s && s.trim()))
        .map((s) => (s.startsWith('http') ? s : `https://instagram.com/${s.replace(/^@/, '')}`));

      const addressParts = [
        tags['addr:housenumber'],
        tags['addr:street'],
        tags['addr:suburb'] || tags['addr:neighbourhood'],
      ].filter(Boolean);

      const address =
        tags['addr:full'] || (addressParts.length ? addressParts.join(', ') : null);

      candidates.push({
        provider: this.key,
        providerBusinessId: `${el.type}/${el.id}`,
        businessName: name,
        category: rawCategory.replace(/_/g, ' '),
        address,
        city: tags['addr:city'] || query.city,
        state: tags['addr:state'] || query.state || null,
        country: tags['addr:country'] || query.country,
        phone: tags.phone || tags['contact:phone'] || tags['contact:mobile'] || null,
        email: tags.email || tags['contact:email'] || null,
        listedWebsite: website,
        socialUrls: Array.from(new Set([...socials, ...extraSocials])),
        listingUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
        rating: null, // OpenStreetMap does not store user ratings
        reviewCount: null,
        rawAttribution: '© OpenStreetMap contributors (ODbL)',
        rawPayload: { osmType: el.type, osmId: el.id, tags },
      });
    }

    overpassCache.set(cacheKey, {
      candidates,
      expiresAt: Date.now() + 15 * 60 * 1000,
    });

    return {
      provider: this.key,
      candidates: candidates.slice(0, query.limit),
      apiCallsUsed: 2,
      attribution: '© OpenStreetMap contributors (ODbL)',
    };
  }
}

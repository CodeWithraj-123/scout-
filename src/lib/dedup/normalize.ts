import type { CandidateBusiness, Lead } from '@/types/scout';

const BUSINESS_SUFFIXES = new Set([
  'pvt',
  'ltd',
  'llc',
  'inc',
  'llp',
  'co',
  'corp',
  'limited',
  'private',
  'the',
]);

export function normalizeBusinessName(name: string): string {
  const tokens = name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 0 && !BUSINESS_SUFFIXES.has(t));
  return tokens.join(' ').trim();
}

export function normalizePhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) return null;
  // Preserve last 10 digits for local/national matching alongside country prefixes
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function normalizeAddress(address: string | null | undefined): string | null {
  if (!address) return null;
  const cleaned = address
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(road|rd|street|st|avenue|ave|lane|ln|sector|sec|block|blk|floor|flr|near|opp|opposite)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || null;
}

export function extractDomain(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const withProto = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    const parsed = new URL(withProto);
    return parsed.hostname.toLowerCase().replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

export interface DuplicateMatchResult {
  isDuplicate: boolean;
  matchedLeadId?: string;
  reason?: string;
}

/**
 * Checks whether a candidate business duplicates an existing lead.
 * Carefully avoids merging distinct branches of a chain by requiring
 * address/city confirmation when matching on business name alone.
 */
export function findDuplicateLead(
  candidate: {
    provider?: string;
    providerBusinessId?: string;
    businessName: string;
    phone?: string | null;
    officialWebsite?: string | null;
    address?: string | null;
    city?: string | null;
  },
  existingLeads: Array<
    Pick<
      Lead,
      | 'id'
      | 'normalized_name'
      | 'normalized_phone'
      | 'website_domain'
      | 'normalized_address'
      | 'city'
    > & { providerKeys?: string[] }
  >
): DuplicateMatchResult {
  const normName = normalizeBusinessName(candidate.businessName);
  const normPhone = normalizePhone(candidate.phone);
  const domain = extractDomain(candidate.officialWebsite);
  const normAddr = normalizeAddress(candidate.address);
  const normCity = candidate.city?.toLowerCase().trim() || '';
  const providerKey =
    candidate.provider && candidate.providerBusinessId
      ? `${candidate.provider}:${candidate.providerBusinessId}`
      : null;

  for (const existing of existingLeads) {
    if (providerKey && existing.providerKeys?.includes(providerKey)) {
      return {
        isDuplicate: true,
        matchedLeadId: existing.id,
        reason: `Matched provider identifier (${providerKey})`,
      };
    }

    if (normPhone && existing.normalized_phone && normPhone === existing.normalized_phone) {
      return {
        isDuplicate: true,
        matchedLeadId: existing.id,
        reason: `Matched normalized phone (${normPhone})`,
      };
    }

    if (domain && existing.website_domain && domain === existing.website_domain) {
      // Only merge on domain if business names are somewhat compatible or addresses aren't explicitly different branches
      if (
        !normAddr ||
        !existing.normalized_address ||
        normAddr === existing.normalized_address ||
        existing.normalized_name === normName
      ) {
        return {
          isDuplicate: true,
          matchedLeadId: existing.id,
          reason: `Matched official website domain (${domain})`,
        };
      }
    }

    if (normName && existing.normalized_name === normName) {
      const existingCity = existing.city?.toLowerCase().trim() || '';
      const sameCity = !normCity || !existingCity || normCity === existingCity;

      // Avoid merging separate branches: if both have addresses and they differ, treat as distinct branch
      if (normAddr && existing.normalized_address) {
        if (sameCity && normAddr === existing.normalized_address) {
          return {
            isDuplicate: true,
            matchedLeadId: existing.id,
            reason: 'Matched normalized business name and address',
          };
        }
      } else if (!normAddr && !existing.normalized_address && sameCity) {
        return {
          isDuplicate: true,
          matchedLeadId: existing.id,
          reason: 'Matched normalized business name in same city',
        };
      }
    }
  }

  return { isDuplicate: false };
}

export function deduplicateCandidatesBatch(candidates: CandidateBusiness[]): {
  unique: CandidateBusiness[];
  duplicatesRemoved: number;
} {
  const seen: Array<
    Pick<
      Lead,
      | 'id'
      | 'normalized_name'
      | 'normalized_phone'
      | 'website_domain'
      | 'normalized_address'
      | 'city'
    > & { providerKeys?: string[] }
  > = [];
  const unique: CandidateBusiness[] = [];
  let duplicatesRemoved = 0;

  for (const item of candidates) {
    const match = findDuplicateLead(
      {
        provider: item.provider,
        providerBusinessId: item.providerBusinessId,
        businessName: item.businessName,
        phone: item.phone,
        officialWebsite: item.listedWebsite,
        address: item.address,
        city: item.city,
      },
      seen
    );
    if (match.isDuplicate) {
      duplicatesRemoved++;
      continue;
    }
    unique.push(item);
    seen.push({
      id: item.providerBusinessId,
      normalized_name: normalizeBusinessName(item.businessName),
      normalized_phone: normalizePhone(item.phone),
      website_domain: extractDomain(item.listedWebsite),
      normalized_address: normalizeAddress(item.address),
      city: item.city,
      providerKeys: [`${item.provider}:${item.providerBusinessId}`],
    });
  }

  return { unique, duplicatesRemoved };
}

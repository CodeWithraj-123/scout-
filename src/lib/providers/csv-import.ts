import type { CandidateBusiness } from '@/types/scout';

/**
 * Parses user-uploaded CSV text into CandidateBusiness items.
 * Handles quoted values and common column header aliases.
 */
export function parseCsvToCandidates(csvText: string, defaultCategory = 'Business'): CandidateBusiness[] {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);

  if (lines.length < 2) return [];

  const splitRow = (line: string): string[] => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  };

  const headers = splitRow(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const colIndex = (...aliases: string[]) =>
    headers.findIndex((h) => aliases.includes(h));

  const idxName = colIndex('businessname', 'name', 'company', 'business');
  if (idxName === -1) return [];

  const idxCategory = colIndex('category', 'niche', 'type');
  const idxAddress = colIndex('address', 'streetaddress', 'location');
  const idxCity = colIndex('city', 'town');
  const idxState = colIndex('state', 'region', 'province');
  const idxCountry = colIndex('country');
  const idxPhone = colIndex('phone', 'phonenumber', 'mobile', 'tel');
  const idxEmail = colIndex('email', 'emailaddress');
  const idxWebsite = colIndex('website', 'url', 'officialwebsite');
  const idxSocial = colIndex('social', 'socialmedia', 'instagram');
  const idxListing = colIndex('listing', 'listingurl', 'sourceurl');
  const idxRating = colIndex('rating');
  const idxReviews = colIndex('reviews', 'reviewcount');

  const candidates: CandidateBusiness[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitRow(lines[i]);
    const name = cols[idxName]?.trim();
    if (!name) continue;

    const ratingRaw = idxRating >= 0 ? Number(cols[idxRating]) : NaN;
    const reviewsRaw = idxReviews >= 0 ? Number(cols[idxReviews]) : NaN;
    const socialRaw = idxSocial >= 0 ? cols[idxSocial]?.trim() : '';

    candidates.push({
      provider: 'csv_import',
      providerBusinessId: `csv-row-${i}-${name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16)}`,
      businessName: name,
      category: (idxCategory >= 0 ? cols[idxCategory] : '') || defaultCategory,
      address: idxAddress >= 0 ? cols[idxAddress] || null : null,
      city: idxCity >= 0 ? cols[idxCity] || null : null,
      state: idxState >= 0 ? cols[idxState] || null : null,
      country: idxCountry >= 0 ? cols[idxCountry] || null : null,
      phone: idxPhone >= 0 ? cols[idxPhone] || null : null,
      email: idxEmail >= 0 ? cols[idxEmail] || null : null,
      listedWebsite: idxWebsite >= 0 ? cols[idxWebsite] || null : null,
      socialUrls: socialRaw ? [socialRaw] : [],
      listingUrl: idxListing >= 0 ? cols[idxListing] || null : null,
      rating: !Number.isNaN(ratingRaw) && ratingRaw > 0 ? ratingRaw : null,
      reviewCount: !Number.isNaN(reviewsRaw) && reviewsRaw >= 0 ? reviewsRaw : null,
      rawAttribution: 'User-provided CSV import',
      rawPayload: { row: i },
    });
  }

  return candidates;
}

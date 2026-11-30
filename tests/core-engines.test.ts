import { describe, it, expect } from 'vitest';
import {
  isPrivateOrReservedIp,
  validatePublicHttpUrl,
} from '../src/lib/security/ssrf';
import {
  analyzeHtmlDocument,
  classifyUrlKind,
} from '../src/lib/verification/website-verifier';
import {
  deduplicateCandidatesBatch,
  findDuplicateLead,
  normalizeBusinessName,
  normalizePhone,
} from '../src/lib/dedup/normalize';
import { calculateLeadScore } from '../src/lib/scoring/lead-scorer';
import { resolveOsmTags } from '../src/lib/providers/osm-overpass';
import { parseCsvToCandidates } from '../src/lib/providers/csv-import';
import { redactSecrets } from '../src/lib/utils';

describe('SSRF Protection & Website Verification', () => {
  it('blocks private, loopback, and cloud metadata IP ranges', () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('10.0.0.5')).toBe(true);
    expect(isPrivateOrReservedIp('172.16.12.1')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.10')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('8.8.8.8')).toBe(false);
  });

  it('rejects localhost and non-HTTP schemes in URL validation', async () => {
    const localRes = await validatePublicHttpUrl('http://localhost:3000', {
      skipDnsLookup: true,
    });
    expect(localRes.safe).toBe(false);

    const metaRes = await validatePublicHttpUrl('http://169.254.169.254/latest', {
      skipDnsLookup: true,
    });
    expect(metaRes.safe).toBe(false);

    const fileRes = await validatePublicHttpUrl('file:///etc/passwd', {
      skipDnsLookup: true,
    });
    expect(fileRes.safe).toBe(false);

    const publicRes = await validatePublicHttpUrl('https://smilecraft.example.com', {
      skipDnsLookup: true,
    });
    expect(publicRes.safe).toBe(true);
  });

  it('distinguishes official websites from social media and directory listings', () => {
    expect(classifyUrlKind('https://www.instagram.com/dentalcare')).toBe('social');
    expect(classifyUrlKind('https://facebook.com/salon')).toBe('social');
    expect(classifyUrlKind('https://www.justdial.com/Delhi/Clinic')).toBe('directory');
    expect(classifyUrlKind('https://www.practo.com/delhi/clinic')).toBe('directory');
    expect(classifyUrlKind('https://brightsmilesclinic.com')).toBe('official');
  });

  it('audits HTML accurately for HTTPS, viewport, contact visibility, and CTAs', () => {
    const poorHtml = '<html><head></head><body><p>Welcome to our shop.</p></body></html>';
    const poorAudit = analyzeHtmlDocument(poorHtml, {
      targetUrl: 'http://shop.example.com',
      finalUrl: 'http://shop.example.com/',
      statusCode: 200,
      responseTimeMs: 420,
      httpsAvailable: false,
    });

    expect(poorAudit.httpsAvailable).toBe(false);
    expect(poorAudit.hasViewportMeta).toBe(false);
    expect(poorAudit.contactVisible).toBe(false);
    expect(poorAudit.hasBookingOrEnquiry).toBe(false);
    expect(poorAudit.issuesObserved.length).toBeGreaterThanOrEqual(5);

    const goodHtml = `
      <html>
        <head>
          <title>Bright Dental Clinic</title>
          <meta name="description" content="Trusted dental care" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
        </head>
        <body>
          <a href="tel:+919811011223">+91 98110 11223</a>
          <button>Book Appointment</button>
          <form><input type="text" /></form>
        </body>
      </html>
    `;
    const goodAudit = analyzeHtmlDocument(goodHtml, {
      targetUrl: 'https://brightdental.example.com',
      finalUrl: 'https://brightdental.example.com/',
      statusCode: 200,
      responseTimeMs: 310,
      httpsAvailable: true,
    });

    expect(goodAudit.httpsAvailable).toBe(true);
    expect(goodAudit.hasViewportMeta).toBe(true);
    expect(goodAudit.contactVisible).toBe(true);
    expect(goodAudit.hasClearCta).toBe(true);
    expect(goodAudit.hasBookingOrEnquiry).toBe(true);
    expect(goodAudit.issuesObserved).toEqual([]);
  });
});

describe('Duplicate Prevention & Normalization', () => {
  it('normalizes business names and phone numbers consistently', () => {
    expect(normalizeBusinessName('The Smile Craft Pvt. Ltd.')).toBe('smile craft');
    expect(normalizePhone('+91 98110-44210')).toBe('9811044210');
  });

  it('detects duplicates by phone, domain, and provider ID while keeping separate branches distinct', () => {
    const existing = [
      {
        id: 'lead-1',
        normalized_name: 'apex dental care',
        normalized_phone: '9811044210',
        website_domain: 'apexdental.in',
        normalized_address: '14b lajpat nagar',
        city: 'New Delhi',
        providerKeys: ['osm_overpass:node/1001'],
      },
    ];

    // Same phone -> duplicate
    expect(
      findDuplicateLead(
        {
          businessName: 'Apex Clinic',
          phone: '+91 98110 44210',
          city: 'New Delhi',
        },
        existing
      ).isDuplicate
    ).toBe(true);

    // Same business name, different branch address and different phone -> NOT duplicate
    expect(
      findDuplicateLead(
        {
          businessName: 'Apex Dental Care',
          phone: '+91 98110 99999',
          address: '55 Rohini Sector 7',
          city: 'New Delhi',
        },
        existing
      ).isDuplicate
    ).toBe(false);
  });

  it('deduplicates intra-batch candidates', () => {
    const { unique, duplicatesRemoved } = deduplicateCandidatesBatch([
      {
        provider: 'osm_overpass',
        providerBusinessId: 'node/1',
        businessName: 'Aura Salon',
        category: 'Beauty Salon',
        address: 'Main Street',
        city: 'Mumbai',
        state: 'MH',
        country: 'India',
        phone: '+91 98200 11111',
        email: null,
        listedWebsite: null,
        socialUrls: [],
        listingUrl: null,
        rating: null,
        reviewCount: null,
        rawAttribution: 'OSM',
        rawPayload: {},
      },
      {
        provider: 'osm_overpass',
        providerBusinessId: 'node/2',
        businessName: 'Aura Beauty Salon Pvt Ltd',
        category: 'Beauty Salon',
        address: 'Main Street',
        city: 'Mumbai',
        state: 'MH',
        country: 'India',
        phone: '9820011111',
        email: null,
        listedWebsite: null,
        socialUrls: [],
        listingUrl: null,
        rating: null,
        reviewCount: null,
        rawAttribution: 'OSM',
        rawPayload: {},
      },
    ]);

    expect(unique).toHaveLength(1);
    expect(duplicatesRemoved).toBe(1);
  });
});

describe('Lead Scoring & Providers', () => {
  it('scores leads from 0 to 100 with transparent reasons', () => {
    const { totalScore, breakdown } = calculateLeadScore({
      candidate: {
        provider: 'osm_overpass',
        providerBusinessId: 'd1',
        businessName: 'Smile Dental Clinic',
        category: 'Dental Clinic',
        address: '12 Park Road',
        city: 'Delhi',
        state: 'Delhi',
        country: 'India',
        phone: '+91 98110 44210',
        email: 'hi@smile.example',
        listedWebsite: null,
        socialUrls: ['https://instagram.com/smiledental'],
        listingUrl: null,
        rating: 4.8,
        reviewCount: 45,
        rawAttribution: 'Demo',
        rawPayload: {},
      },
      targetNiche: 'Dental Clinic',
      targetCategories: ['Dental Clinic'],
      targetCriteria: ['no_website', 'social_only'],
      websiteStatus: 'Social Media Only',
      confidenceScore: 88,
      audit: null,
    });

    expect(totalScore).toBeGreaterThanOrEqual(80);
    expect(totalScore).toBeLessThanOrEqual(100);
    expect(breakdown.priority).toBe('High');
    expect(breakdown.reasons.length).toBeGreaterThanOrEqual(3);
  });

  it('resolves OSM tags and parses CSV imports safely', () => {
    const dentalTags = resolveOsmTags('Dental Clinics', ['Orthodontist']);
    expect(dentalTags.some((t) => t.value === 'dentist')).toBe(true);

    const csv =
      'Business Name,Category,Phone,City,Country,Website\n"Radiant Glow Salon",Beauty Salon,+971501234567,Dubai,UAE,';
    const parsed = parseCsvToCandidates(csv);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].businessName).toBe('Radiant Glow Salon');
    expect(parsed[0].city).toBe('Dubai');
  });

  it('redacts secrets before logging', () => {
    const raw = 'Error calling AIzaSyD1234567890ABCDEFGHIJKLMN with Bearer secret_token_123';
    const clean = redactSecrets(raw);
    expect(clean).not.toContain('AIzaSyD1234567890ABCDEFGHIJKLMN');
    expect(clean).not.toContain('secret_token_123');
    expect(clean).toContain('[REDACTED]');
  });
});

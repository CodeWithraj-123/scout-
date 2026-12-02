import * as cheerio from 'cheerio';
import { safePublicFetch, validatePublicHttpUrl } from '@/lib/security/ssrf';
import { runLicensedWebSearch } from '@/lib/providers/web-search';
import { extractDomain, normalizeBusinessName } from '@/lib/dedup/normalize';
import type { CandidateBusiness, WebsiteAudit, WebsiteStatus } from '@/types/scout';

const SOCIAL_DOMAINS = [
  'instagram.com',
  'facebook.com',
  'fb.com',
  'linkedin.com',
  'twitter.com',
  'x.com',
  'youtube.com',
  'tiktok.com',
  'wa.me',
  'linktr.ee',
  'openinapp.co',
  'bio.link',
  'beacons.ai',
  'taplink.cc',
  'bit.ly',
];

const DIRECTORY_DOMAINS = [
  'justdial.com',
  'practo.com',
  'zomato.com',
  'swiggy.com',
  'yelp.com',
  'tripadvisor.com',
  'tripadvisor.in',
  'yellowpages.com',
  'sulekha.com',
  'indiamart.com',
  'tradeindia.com',
  'exportersindia.com',
  'urbancompany.com',
  'fresha.com',
  'booksy.com',
  'openstreetmap.org',
  'google.com',
  'maps.google.com',
  'bing.com',
  'wikipedia.org',
  'wanderlog.com',
  'vymaps.net',
  'cybo.com',
  'yappe.in',
  'bdir.in',
  'magicpin.in',
  'lbb.in',
  'nearbuy.com',
  'asklaila.com',
  'threebestrated.in',
  'threebestrated.com',
  'foursquare.com',
  'reddit.com',
  'quora.com',
  'pinterest.com',
  'pinterest.in',
  'trustpilot.com',
  'ambitionbox.com',
  'glassdoor.com',
  'clutch.co',
  'goodfirms.co',
  'whatsapp.com',
];

export function classifyUrlKind(url: string): 'official' | 'social' | 'directory' | 'invalid' {
  const domain = extractDomain(url);
  if (!domain) return 'invalid';
  if (SOCIAL_DOMAINS.some((s) => domain === s || domain.endsWith(`.${s}`))) {
    return 'social';
  }
  if (DIRECTORY_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))) {
    return 'directory';
  }
  return 'official';
}

export interface AuditOutput {
  targetUrl: string;
  finalUrl: string | null;
  reachable: boolean;
  statusCode: number | null;
  httpsAvailable: boolean;
  hasViewportMeta: boolean | null;
  pageTitle: string | null;
  metaDescription: string | null;
  contactVisible: boolean | null;
  responseTimeMs: number | null;
  hasClearCta: boolean | null;
  hasBookingOrEnquiry: boolean | null;
  brokenLinksCount: number;
  issuesObserved: string[];
  auditEvidence: Record<string, unknown>;
}

/**
 * Pure HTML analyzer so unit tests can verify audit logic deterministically
 * without performing network requests.
 */
export function analyzeHtmlDocument(
  html: string,
  meta: {
    targetUrl: string;
    finalUrl: string;
    statusCode: number;
    responseTimeMs: number;
    httpsAvailable: boolean;
    brokenLinksCount?: number;
  }
): AuditOutput {
  const $ = cheerio.load(html);
  const pageTitle = $('title').first().text().trim() || null;
  const metaDescription =
    $('meta[name="description"]').attr('content')?.trim() || null;
  const viewport = $('meta[name="viewport"]').attr('content')?.trim() || '';
  const hasViewportMeta = viewport.length > 0;

  const bodyText = $('body').text().replace(/\s+/g, ' ').trim();
  const lowerBody = bodyText.toLowerCase();

  const hasMailtoOrTel =
    $('a[href^="mailto:"], a[href^="tel:"]').length > 0;
  const hasPhoneRegex = /\+?\d[\d\s\-()]{7,}\d/.test(bodyText);
  const hasEmailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(
    bodyText
  );
  const contactVisible = hasMailtoOrTel || hasPhoneRegex || hasEmailRegex;

  const ctaTerms = [
    'book now',
    'book appointment',
    'schedule',
    'get a quote',
    'request quote',
    'contact us',
    'enquire',
    'inquire',
    'order now',
    'shop now',
    'call now',
  ];
  const interactiveText = $(
    'a, button, input[type="submit"]'
  )
    .map((_, el) => $(el).text().trim().toLowerCase())
    .get()
    .join(' ');
  const hasClearCta = ctaTerms.some(
    (term) => interactiveText.includes(term) || lowerBody.includes(term)
  );

  const hasBookingOrEnquiry =
    $('form').length > 0 ||
    $('a[href*="wa.me"], a[href*="calendly"], a[href*="book"], a[href*="contact"]').length > 0 ||
    /\b(book appointment|online booking|enquiry form|inquiry form)\b/i.test(bodyText);

  const issuesObserved: string[] = [];
  if (!meta.httpsAvailable) {
    issuesObserved.push('Site is not served over HTTPS');
  }
  if (!hasViewportMeta) {
    issuesObserved.push('Missing mobile viewport meta tag');
  }
  if (!pageTitle) {
    issuesObserved.push('Missing HTML <title> tag');
  }
  if (!metaDescription) {
    issuesObserved.push('Missing meta description');
  }
  if (!contactVisible) {
    issuesObserved.push('No visible phone number or email address detected on homepage');
  }
  if (!hasClearCta) {
    issuesObserved.push('No clear primary call-to-action detected');
  }
  if (!hasBookingOrEnquiry) {
    issuesObserved.push('No booking link or enquiry form detected');
  }
  if (meta.responseTimeMs > 3000) {
    issuesObserved.push(`Slow server response time (${meta.responseTimeMs} ms)`);
  }
  if ((meta.brokenLinksCount ?? 0) > 0) {
    issuesObserved.push(`Detected ${meta.brokenLinksCount} broken internal link(s)`);
  }

  return {
    targetUrl: meta.targetUrl,
    finalUrl: meta.finalUrl,
    reachable: meta.statusCode >= 200 && meta.statusCode < 400,
    statusCode: meta.statusCode,
    httpsAvailable: meta.httpsAvailable,
    hasViewportMeta,
    pageTitle,
    metaDescription,
    contactVisible,
    responseTimeMs: meta.responseTimeMs,
    hasClearCta,
    hasBookingOrEnquiry,
    brokenLinksCount: meta.brokenLinksCount ?? 0,
    issuesObserved,
    auditEvidence: {
      htmlLength: html.length,
      hasForm: $('form').length > 0,
      hasTelLink: $('a[href^="tel:"]').length > 0,
      hasMailtoLink: $('a[href^="mailto:"]').length > 0,
    },
  };
}

export async function auditWebsiteUrl(rawUrl: string): Promise<AuditOutput> {
  const check = await validatePublicHttpUrl(rawUrl);
  if (!check.safe || !check.url) {
    return {
      targetUrl: rawUrl,
      finalUrl: null,
      reachable: false,
      statusCode: null,
      httpsAvailable: false,
      hasViewportMeta: null,
      pageTitle: null,
      metaDescription: null,
      contactVisible: null,
      responseTimeMs: null,
      hasClearCta: null,
      hasBookingOrEnquiry: null,
      brokenLinksCount: 0,
      issuesObserved: [`URL blocked or invalid: ${check.reason ?? 'Unsafe URL'}`],
      auditEvidence: { ssrfBlocked: true, reason: check.reason },
    };
  }

  const startedAt = Date.now();
  try {
    const { response, finalUrl } = await safePublicFetch(check.url.toString(), {
      method: 'GET',
      headers: {
        'User-Agent': 'SCOUT-SiteVerifier/1.0 (+https://scout-lead-agent.vercel.app)',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(4500),
    });
    const responseTimeMs = Date.now() - startedAt;
    const httpsAvailable = finalUrl.startsWith('https://');
    const contentType = response.headers.get('content-type') || '';

    if (!response.ok) {
      return {
        targetUrl: rawUrl,
        finalUrl,
        reachable: false,
        statusCode: response.status,
        httpsAvailable,
        hasViewportMeta: null,
        pageTitle: null,
        metaDescription: null,
        contactVisible: null,
        responseTimeMs,
        hasClearCta: null,
        hasBookingOrEnquiry: null,
        brokenLinksCount: 0,
        issuesObserved: [`Website returned HTTP ${response.status}`],
        auditEvidence: { statusCode: response.status, contentType },
      };
    }

    if (!contentType.toLowerCase().includes('text/html')) {
      return {
        targetUrl: rawUrl,
        finalUrl,
        reachable: true,
        statusCode: response.status,
        httpsAvailable,
        hasViewportMeta: null,
        pageTitle: null,
        metaDescription: null,
        contactVisible: null,
        responseTimeMs,
        hasClearCta: null,
        hasBookingOrEnquiry: null,
        brokenLinksCount: 0,
        issuesObserved: httpsAvailable ? [] : ['Site is not served over HTTPS'],
        auditEvidence: { contentType },
      };
    }

    const html = (await response.text()).slice(0, 300_000);
    return analyzeHtmlDocument(html, {
      targetUrl: rawUrl,
      finalUrl,
      statusCode: response.status,
      responseTimeMs,
      httpsAvailable,
    });
  } catch (err) {
    return {
      targetUrl: rawUrl,
      finalUrl: null,
      reachable: false,
      statusCode: null,
      httpsAvailable: rawUrl.toLowerCase().startsWith('https://'),
      hasViewportMeta: null,
      pageTitle: null,
      metaDescription: null,
      contactVisible: null,
      responseTimeMs: Date.now() - startedAt,
      hasClearCta: null,
      hasBookingOrEnquiry: null,
      brokenLinksCount: 0,
      issuesObserved: [
        `Website unreachable: ${err instanceof Error ? err.message : 'Request failed'}`,
      ],
      auditEvidence: { error: err instanceof Error ? err.message : 'Unknown error' },
    };
  }
}

export interface WebsiteVerificationResult {
  officialWebsite: string | null;
  websiteStatus: WebsiteStatus;
  socialUrls: string[];
  sourceUrls: string[];
  confidenceScore: number;
  audit: Omit<WebsiteAudit, 'id' | 'lead_id' | 'user_id' | 'audited_at'> | null;
  verificationEvidence: Record<string, unknown>;
  apiCallsUsed: number;
}

function toStoredAudit(
  audit: AuditOutput
): Omit<WebsiteAudit, 'id' | 'lead_id' | 'user_id' | 'audited_at'> {
  return {
    target_url: audit.targetUrl,
    final_url: audit.finalUrl,
    reachable: audit.reachable,
    status_code: audit.statusCode,
    https_available: audit.httpsAvailable,
    has_viewport_meta: audit.hasViewportMeta,
    page_title: audit.pageTitle,
    meta_description: audit.metaDescription,
    contact_visible: audit.contactVisible,
    response_time_ms: audit.responseTimeMs,
    has_clear_cta: audit.hasClearCta,
    has_booking_or_enquiry: audit.hasBookingOrEnquiry,
    broken_links_count: audit.brokenLinksCount,
    issues_observed: audit.issuesObserved,
    audit_evidence: audit.auditEvidence,
  };
}

export async function verifyBusinessWebsite(
  candidate: CandidateBusiness,
  options: { isDemo: boolean; allowWebSearchLookup: boolean }
): Promise<WebsiteVerificationResult> {
  const socialUrls = [...candidate.socialUrls];
  const sourceUrls = candidate.listingUrl ? [candidate.listingUrl] : [];
  let apiCallsUsed = 0;

  if (options.isDemo) {
    if (candidate.listedWebsite) {
      return {
        officialWebsite: candidate.listedWebsite,
        websiteStatus: 'Website Needs Review',
        socialUrls,
        sourceUrls,
        confidenceScore: 80,
        audit: {
          target_url: candidate.listedWebsite,
          final_url: candidate.listedWebsite,
          reachable: true,
          status_code: 200,
          https_available: candidate.listedWebsite.startsWith('https://'),
          has_viewport_meta: false,
          page_title: candidate.businessName,
          meta_description: null,
          contact_visible: false,
          response_time_ms: 420,
          has_clear_cta: false,
          has_booking_or_enquiry: false,
          broken_links_count: 0,
          issues_observed: ['Missing mobile viewport meta tag', 'No clear enquiry CTA detected'],
          audit_evidence: { demo: true },
        },
        verificationEvidence: { demo: true, source: 'demo_dataset' },
        apiCallsUsed: 0,
      };
    }

    return {
      officialWebsite: null,
      websiteStatus:
        socialUrls.length > 0 ? 'Social Media Only' : 'No Official Website Found',
      socialUrls,
      sourceUrls,
      confidenceScore: socialUrls.length > 0 ? 86 : 82,
      audit: null,
      verificationEvidence: { demo: true, socialDetected: socialUrls },
      apiCallsUsed: 0,
    };
  }

  let candidateWebsite = candidate.listedWebsite;
  if (candidateWebsite) {
    const kind = classifyUrlKind(candidateWebsite);
    if (kind === 'social') {
      socialUrls.push(candidateWebsite);
      candidateWebsite = null;
    } else if (kind === 'directory' || kind === 'invalid') {
      sourceUrls.push(candidateWebsite);
      candidateWebsite = null;
    }
  }

  let searchChecked = false;
  let searchProvider: string | null = null;

  // Never classify a business as having no website solely because listing omitted URL.
  if (!candidateWebsite && options.allowWebSearchLookup) {
    const queryParts = [
      `"${candidate.businessName}"`,
      candidate.city || '',
      candidate.country || '',
    ]
      .filter(Boolean)
      .join(' ');
    const search = await runLicensedWebSearch(queryParts, 5);
    apiCallsUsed += search.provider ? 1 : 0;
    searchChecked = !search.error && Boolean(search.provider);
    searchProvider = search.provider;

    const normBiz = normalizeBusinessName(candidate.businessName);
    const bizWords = normBiz.split(' ').filter((w) => w.length > 2);

    for (const item of search.results) {
      const kind = classifyUrlKind(item.link);
      const itemTitleLower = item.title.toLowerCase();
      const itemLinkLower = item.link.toLowerCase();
      const itemDomain = extractDomain(item.link) ?? '';

      // Avoid attributing government/institutional .gov / .nic / .edu / .org portals to local shops
      if (/\.(gov|nic|edu)(\.|$)/i.test(itemDomain)) {
        continue;
      }

      const compactBiz = normBiz.replace(/\s+/g, '');
      const domainMatchesBiz =
        compactBiz.length >= 4 &&
        (itemDomain.replace(/[^a-z0-9]/g, '').includes(compactBiz) ||
          bizWords.filter((w) => w.length >= 4 && itemDomain.includes(w)).length >= 1);
      const exactTitleMatch =
        normBiz.length >= 4 && itemTitleLower.includes(normBiz);
      const allWordsInTitle =
        bizWords.length > 0 && bizWords.every((w) => itemTitleLower.includes(w));

      if (kind === 'social') {
        if (
          (exactTitleMatch || allWordsInTitle || domainMatchesBiz || itemLinkLower.includes(compactBiz)) &&
          !socialUrls.includes(item.link)
        ) {
          socialUrls.push(item.link);
        }
        continue;
      }
      if (kind !== 'official') {
        continue;
      }

      const cityMatch =
        !candidate.city ||
        `${item.title} ${item.snippet}`.toLowerCase().includes(candidate.city.toLowerCase());

      if ((domainMatchesBiz || exactTitleMatch || allWordsInTitle) && (cityMatch || domainMatchesBiz)) {
        candidateWebsite = item.link;
        sourceUrls.push(item.link);
        break;
      }
    }
  }

  if (candidateWebsite) {
    const audit = await auditWebsiteUrl(candidateWebsite);
    let status: WebsiteStatus = 'Official Website Found';
    if (!audit.reachable) {
      status = 'Website Unreachable';
    } else if (audit.issuesObserved.length >= 2) {
      status = 'Website Needs Review';
    }
    return {
      officialWebsite: audit.finalUrl ?? candidateWebsite,
      websiteStatus: status,
      socialUrls: Array.from(new Set(socialUrls)),
      sourceUrls: Array.from(new Set(sourceUrls)),
      confidenceScore: audit.reachable ? 90 : 72,
      audit: toStoredAudit(audit),
      verificationEvidence: {
        listingHadWebsite: Boolean(candidate.listedWebsite),
        searchChecked,
        searchProvider,
        reachable: audit.reachable,
        statusCode: audit.statusCode,
        issuesCount: audit.issuesObserved.length,
      },
      apiCallsUsed,
    };
  }

  if (socialUrls.length > 0) {
    return {
      officialWebsite: null,
      websiteStatus: searchChecked ? 'Social Media Only' : 'Social Media Only',
      socialUrls: Array.from(new Set(socialUrls)),
      sourceUrls: Array.from(new Set(sourceUrls)),
      confidenceScore: searchChecked ? 84 : 62,
      audit: null,
      verificationEvidence: {
        listingHadWebsite: false,
        searchChecked,
        searchProvider,
        socialDetected: socialUrls,
        note: searchChecked
          ? 'No official website found in listing or web search; social profiles verified.'
          : 'Listing provides social profile only; external web search API not configured to confirm absence of an unlisted website.',
      },
      apiCallsUsed,
    };
  }

  return {
    officialWebsite: null,
    websiteStatus: searchChecked ? 'No Official Website Found' : 'Unable to Verify',
    socialUrls: [],
    sourceUrls: Array.from(new Set(sourceUrls)),
    confidenceScore: searchChecked ? 80 : 48,
    audit: null,
    verificationEvidence: {
      listingHadWebsite: false,
      searchChecked,
      searchProvider,
      note: searchChecked
        ? 'No official website found in directory listing or licensed web search.'
        : 'Business listing omitted a website URL and no external web search API is configured; marked Unable to Verify.',
    },
    apiCallsUsed,
  };
}

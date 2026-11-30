import dns from 'node:dns/promises';
import net from 'node:net';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

/**
 * Checks whether an IPv4 or IPv6 address belongs to a private, loopback,
 * link-local, multicast, or unspecified range.
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();

  if (net.isIPv4(normalized)) {
    const octets = normalized.split('.').map(Number);
    const [a, b] = octets;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a === 127) return true; // Loopback 127.0.0.0/8
    if (a === 169 && b === 254) return true; // Link-local & AWS/GCP metadata 169.254.0.0/16
    if (a === 172 && b >= 16 && b <= 31) return true; // Private 172.16.0.0/12
    if (a === 192 && b === 168) return true; // Private 192.168.0.0/16
    if (a === 192 && b === 0 && octets[2] === 0) return true; // 192.0.0.0/24
    if (a === 192 && b === 0 && octets[2] === 2) return true; // TEST-NET-1
    if (a === 198 && (b === 18 || b === 19)) return true; // Benchmark 198.18.0.0/15
    if (a >= 224) return true; // Multicast & Reserved
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(normalized.slice(7));
    }
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // Unique local fc00::/7
    if (normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
      return true; // Link-local fe80::/10
    }
    if (normalized.startsWith('ff')) return true; // Multicast
    return false;
  }

  return true;
}

export interface SsrfValidationResult {
  safe: boolean;
  url?: URL;
  reason?: string;
}

/**
 * Validates a URL syntactically and resolves its DNS records to block SSRF
 * against localhost, private networks, and cloud metadata endpoints.
 */
export async function validatePublicHttpUrl(
  rawUrl: string,
  options: { skipDnsLookup?: boolean } = {}
): Promise<SsrfValidationResult> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { safe: false, reason: 'Empty URL' };
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { safe: false, reason: 'Malformed URL' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { safe: false, reason: `Unsupported protocol: ${parsed.protocol}` };
  }

  if (parsed.username || parsed.password) {
    return { safe: false, reason: 'Credentials in URL are not permitted' };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    return { safe: false, reason: `Blocked internal hostname: ${hostname}` };
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      return { safe: false, reason: `Blocked private/reserved IP: ${hostname}` };
    }
    return { safe: true, url: parsed };
  }

  if (!hostname.includes('.')) {
    return { safe: false, reason: 'Hostname must be a fully qualified domain name' };
  }

  if (options.skipDnsLookup) {
    return { safe: true, url: parsed };
  }

  try {
    const records = await dns.lookup(hostname, { all: true });
    if (!records.length) {
      return { safe: false, reason: 'DNS resolution returned no addresses' };
    }
    for (const record of records) {
      if (isPrivateOrReservedIp(record.address)) {
        return { safe: false, reason: `DNS resolved to private/reserved IP (${record.address})` };
      }
    }
    return { safe: true, url: parsed };
  } catch {
    return { safe: false, reason: `Unable to resolve DNS for ${hostname}` };
  }
}

/**
 * Performs a safe HTTP fetch that re-validates redirect targets against SSRF rules.
 */
export async function safePublicFetch(
  rawUrl: string,
  init: RequestInit = {},
  maxRedirects = 3
): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const check = await validatePublicHttpUrl(currentUrl);
    if (!check.safe || !check.url) {
      throw new Error(check.reason || 'Blocked unsafe URL');
    }

    const response = await fetch(check.url.toString(), {
      ...init,
      redirect: 'manual',
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        return { response, finalUrl: check.url.toString() };
      }
      currentUrl = new URL(location, check.url).toString();
      continue;
    }

    return { response, finalUrl: check.url.toString() };
  }

  throw new Error('Exceeded maximum safe redirects');
}

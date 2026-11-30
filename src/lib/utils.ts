import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const SECRET_PATTERNS = [
  /AIza[0-9A-Za-z\-_]{20,}/g,
  /AQ\.[0-9A-Za-z\-_]{20,}/g,
  /tvly-[0-9A-Za-z\-_]{16,}/g,
  /eyJ[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]*/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /(api[_-]?key|secret|token|password|private[_-]?key)\s*[:=]\s*["']?[^\s"',}]+/gi,
];

/**
 * Redacts potential API keys, JWTs, PEM blocks, and credentials before logging.
 */
export function redactSecrets(input: string): string {
  let output = input;
  for (const pattern of SECRET_PATTERNS) {
    output = output.replace(pattern, '[REDACTED]');
  }
  return output;
}

export function safeJsonStringify(value: unknown): string {
  return redactSecrets(JSON.stringify(value));
}

export function formatDateISO(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function formatTimeInZone(date: Date, timeZone: string): { date: string; time: string } {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);

    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
    const hour = get('hour') === '24' ? '00' : get('hour');
    return {
      date: `${get('year')}-${get('month')}-${get('day')}`,
      time: `${hour}:${get('minute')}`,
    };
  } catch {
    return {
      date: date.toISOString().slice(0, 10),
      time: date.toISOString().slice(11, 16),
    };
  }
}

export function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

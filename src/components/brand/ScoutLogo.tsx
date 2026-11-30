import React from 'react';
import { cn } from '@/lib/utils';

interface ScoutLogoProps {
  compact?: boolean;
  className?: string;
}

export function ScoutLogo({ compact = false, className }: ScoutLogoProps) {
  return (
    <div className={cn('flex items-center gap-2.5 select-none', className)}>
      <div className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--scout-border)] bg-[var(--scout-bg)]">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          aria-label="SCOUT Radar Logo"
        >
          <circle
            cx="12"
            cy="12"
            r="9.5"
            stroke="currentColor"
            strokeWidth="1.25"
            className="text-[var(--scout-muted)] opacity-50"
          />
          <circle
            cx="12"
            cy="12"
            r="5.5"
            stroke="currentColor"
            strokeWidth="1.25"
            className="text-[var(--scout-muted)] opacity-70"
          />
          <path
            d="M12 12L18.5 5.5"
            stroke="var(--scout-accent)"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
          <circle cx="12" cy="12" r="2" fill="var(--scout-accent)" />
          <circle cx="17.5" cy="6.5" r="1.5" fill="var(--scout-accent)" />
        </svg>
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="text-sm font-bold tracking-[0.14em] text-[var(--scout-text)]">
            SCOUT
          </span>
          <span className="mt-0.5 text-[10px] font-medium tracking-wide text-[var(--scout-muted)]">
            Discover. Qualify. Connect.
          </span>
        </div>
      )}
    </div>
  );
}

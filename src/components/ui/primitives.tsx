import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--scout-accent)] disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
  {
    variants: {
      variant: {
        primary:
          'bg-[var(--scout-accent)] text-[var(--scout-accent-fg)] hover:brightness-95 font-semibold',
        secondary:
          'bg-[var(--scout-surface-elevated)] text-[var(--scout-text)] border border-[var(--scout-border)] hover:bg-[var(--scout-border)]/50',
        ghost:
          'text-[var(--scout-muted)] hover:text-[var(--scout-text)] hover:bg-[var(--scout-surface-elevated)]',
        danger:
          'bg-red-500/15 text-red-400 border border-red-500/30 hover:bg-red-500/25',
      },
      size: {
        sm: 'h-8 px-3 text-xs',
        md: 'h-9 px-4 text-sm',
        lg: 'h-10 px-5 text-sm',
        icon: 'h-9 w-9',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return (
    <button
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-xl border border-[var(--scout-border)] bg-[var(--scout-surface)]',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className,
  children,
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('flex items-center justify-between border-b border-[var(--scout-border)] px-4 py-3', className)}>
      {children}
    </div>
  );
}

export function CardContent({
  className,
  children,
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-4', className)}>{children}</div>;
}

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium border',
  {
    variants: {
      tone: {
        neutral: 'border-[var(--scout-border)] bg-[var(--scout-surface-elevated)] text-[var(--scout-muted)]',
        accent: 'border-[#A3E635]/30 bg-[#A3E635]/15 text-[#A3E635]',
        info: 'border-sky-500/30 bg-sky-500/15 text-sky-400',
        warning: 'border-amber-500/30 bg-amber-500/15 text-amber-400',
        danger: 'border-red-500/30 bg-red-500/15 text-red-400',
      },
    },
    defaultVariants: {
      tone: 'neutral',
    },
  }
);

export function Badge({
  className,
  tone,
  children,
}: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)}>{children}</span>;
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'h-9 w-full rounded-lg border border-[var(--scout-border)] bg-[var(--scout-bg)] px-3 text-sm text-[var(--scout-text)] placeholder:text-[var(--scout-muted)]/60 focus:border-[var(--scout-accent)] focus:outline-none',
        className
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'h-9 w-full rounded-lg border border-[var(--scout-border)] bg-[var(--scout-bg)] px-3 text-sm text-[var(--scout-text)] focus:border-[var(--scout-accent)] focus:outline-none',
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        'w-full rounded-lg border border-[var(--scout-border)] bg-[var(--scout-bg)] p-3 text-sm text-[var(--scout-text)] placeholder:text-[var(--scout-muted)]/60 focus:border-[var(--scout-accent)] focus:outline-none',
        className
      )}
      {...props}
    />
  );
}

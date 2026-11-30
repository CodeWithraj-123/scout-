'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Search,
  Users,
  Target,
  Clock,
  Plug,
  Activity,
  Settings,
  LogOut,
  Menu,
  X,
  Sun,
  Moon,
  ChevronRight,
} from 'lucide-react';
import { ScoutLogo } from '@/components/brand/ScoutLogo';
import { Badge, Button } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { href: '/', label: 'Overview', icon: LayoutDashboard },
  { href: '/find-leads', label: 'Find Leads', icon: Search },
  { href: '/leads', label: 'All Leads', icon: Users },
  { href: '/campaigns', label: 'Campaigns', icon: Target },
  { href: '/schedules', label: 'Schedules', icon: Clock },
  { href: '/integrations', label: 'Integrations', icon: Plug },
  { href: '/activity', label: 'Agent Activity', icon: Activity },
  { href: '/settings', label: 'Settings', icon: Settings },
];

interface AppShellProps {
  children: React.ReactNode;
  userEmail: string | null;
}

export function AppShell({ children, userEmail }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'dark';
    return window.localStorage.getItem('scout_theme') === 'light' ? 'light' : 'dark';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    window.localStorage.setItem('scout_theme', next);
    document.documentElement.setAttribute('data-theme', next);
  };

  const handleSignOut = async () => {
    await fetch('/api/auth/signout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  };

  const SidebarContent = (
    <div className="flex h-full flex-col bg-[var(--scout-sidebar)] border-r border-[var(--scout-border)]">
      <div className="flex h-14 items-center justify-between px-4 border-b border-[var(--scout-border)]">
        <Link href="/" onClick={() => setMobileOpen(false)}>
          <ScoutLogo />
        </Link>
        <button
          type="button"
          className="lg:hidden rounded-md p-1 text-[var(--scout-muted)] hover:text-[var(--scout-text)]"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 p-2.5 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === '/'
              ? pathname === '/'
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                'flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors',
                active
                  ? 'bg-[#A3E635]/12 text-[var(--scout-accent)] border border-[#A3E635]/25'
                  : 'text-[var(--scout-muted)] hover:bg-[var(--scout-surface-elevated)] hover:text-[var(--scout-text)] border border-transparent'
              )}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </span>
              {active && <ChevronRight className="h-3.5 w-3.5 opacity-70" />}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-[var(--scout-border)] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-[var(--scout-text)]">
              {userEmail ?? 'Account'}
            </p>
            <p className="text-[10px] text-[var(--scout-muted)]">Live Workspace</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            title="Toggle light/dark theme"
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </Button>
        </div>

        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start text-[11px] text-[var(--scout-muted)]"
          onClick={handleSignOut}
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--scout-bg)] text-[var(--scout-text)]">
      <aside className="hidden lg:block w-56 shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 h-full">{SidebarContent}</aside>
        </div>
      )}

      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[var(--scout-border)] bg-[var(--scout-bg)]/90 backdrop-blur px-4 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="lg:hidden rounded-md p-1.5 text-[var(--scout-muted)] hover:bg-[var(--scout-surface-elevated)] hover:text-[var(--scout-text)]"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs text-[var(--scout-muted)]">
              <span className="inline-block h-2 w-2 rounded-full bg-[var(--scout-accent)]" />
              <span>Autonomous Web Agency Discovery Agent</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge tone="accent">Live DB</Badge>
            <Link href="/campaigns/new">
              <Button variant="secondary" size="sm">
                New Campaign
              </Button>
            </Link>
            <Link href="/find-leads">
              <Button variant="primary" size="sm">
                Run SCOUT
              </Button>
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}

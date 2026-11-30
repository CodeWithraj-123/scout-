import React from 'react';
import { redirect } from 'next/navigation';
import { getActiveSession } from '@/lib/auth/session';
import { AppShell } from '@/components/layout/AppShell';

export const dynamic = 'force-dynamic';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getActiveSession();
  if (!session.authenticated) {
    redirect('/login');
  }

  return <AppShell userEmail={session.email}>{children}</AppShell>;
}

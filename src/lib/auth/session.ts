import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getEnvironmentStatus } from '@/lib/config';

export interface ActiveSession {
  authenticated: boolean;
  userId: string | null;
  email: string | null;
  fullName: string | null;
  supabaseConfigured: boolean;
}

export async function getActiveSession(): Promise<ActiveSession> {
  const env = getEnvironmentStatus();

  if (env.supabaseConfigured) {
    try {
      const supabase = await createSupabaseServerClient();
      if (supabase) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) {
          return {
            authenticated: true,
            userId: user.id,
            email: user.email ?? null,
            fullName:
              (user.user_metadata?.full_name as string | undefined) ?? null,
            supabaseConfigured: true,
          };
        }
      }
    } catch {
      // Unauthenticated
    }
  }

  return {
    authenticated: false,
    userId: null,
    email: null,
    fullName: null,
    supabaseConfigured: env.supabaseConfigured,
  };
}

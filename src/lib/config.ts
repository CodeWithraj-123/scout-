export interface EnvironmentStatus {
  supabaseConfigured: boolean;
  supabaseAdminConfigured: boolean;
  geminiConfigured: boolean;
  geminiModel: string;
  googleSheetsConfigured: boolean;
  webSearchConfigured: boolean;
  webSearchProvider: string | null;
  cronSecretConfigured: boolean;
}

export function getEnvironmentStatus(): EnvironmentStatus {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const googleClientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const googlePrivateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim();
  const tavilyKey = process.env.TAVILY_API_KEY?.trim();
  const serperKey = process.env.SERPER_API_KEY?.trim();

  let webSearchProvider: string | null = null;
  if (tavilyKey) webSearchProvider = 'tavily';
  else if (serperKey) webSearchProvider = 'serper';

  return {
    supabaseConfigured: Boolean(supabaseUrl && supabaseAnonKey),
    supabaseAdminConfigured: Boolean(supabaseUrl && supabaseServiceKey),
    geminiConfigured: Boolean(geminiKey),
    geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash',
    googleSheetsConfigured: Boolean(googleClientEmail && googlePrivateKey),
    webSearchConfigured: Boolean(webSearchProvider),
    webSearchProvider,
    cronSecretConfigured: Boolean(process.env.SCOUT_CRON_SECRET?.trim()),
  };
}

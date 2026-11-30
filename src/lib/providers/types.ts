import type { CandidateBusiness, DiscoveryProviderKey } from '@/types/scout';

export interface DiscoveryQuery {
  niche: string;
  categories: string[];
  city: string;
  state?: string | null;
  country: string;
  area?: string | null;
  radiusKm?: number | null;
  limit: number;
  searchQueryText: string;
  attempt: number;
}

export interface DiscoveryProviderResult {
  provider: DiscoveryProviderKey;
  candidates: CandidateBusiness[];
  apiCallsUsed: number;
  attribution: string;
  warning?: string;
}

export interface BusinessDiscoveryProvider {
  key: DiscoveryProviderKey;
  displayName: string;
  isAvailable(): boolean;
  discover(query: DiscoveryQuery): Promise<DiscoveryProviderResult>;
}

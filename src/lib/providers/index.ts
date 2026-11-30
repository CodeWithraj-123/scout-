import type { DiscoveryProviderKey } from '@/types/scout';
import { OsmOverpassProvider } from './osm-overpass';
import { WebSearchDiscoveryProvider } from './web-search';
import type { BusinessDiscoveryProvider } from './types';

export function getDiscoveryProviders(options: {
  preferredSources: DiscoveryProviderKey[];
  enabledProviders?: Partial<Record<DiscoveryProviderKey, boolean>>;
  customProviders?: BusinessDiscoveryProvider[];
}): BusinessDiscoveryProvider[] {
  if (options.customProviders && options.customProviders.length > 0) {
    return options.customProviders;
  }

  const registry: Record<DiscoveryProviderKey, BusinessDiscoveryProvider | null> = {
    osm_overpass: new OsmOverpassProvider(),
    web_search: new WebSearchDiscoveryProvider(),
    csv_import: null,
  };

  const selected: BusinessDiscoveryProvider[] = [];
  for (const key of options.preferredSources) {
    if (options.enabledProviders && options.enabledProviders[key] === false) {
      continue;
    }
    const provider = registry[key];
    if (provider && provider.isAvailable()) {
      selected.push(provider);
    }
  }

  if (selected.length === 0) {
    selected.push(new OsmOverpassProvider());
  }

  return selected;
}

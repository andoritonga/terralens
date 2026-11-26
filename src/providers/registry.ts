import { alicloudPlugin } from './alicloud';
import { awsBadgePlugin, azurermBadgePlugin, genericFallbackPlugin } from './basicCloudBadges';
import { gcpPlugin } from './gcp';
import { ProviderPlugin } from './types';

const PLUGINS: ProviderPlugin[] = [
  gcpPlugin,
  alicloudPlugin,
  awsBadgePlugin,
  azurermBadgePlugin,
];

export function getProviderPlugin(resourceType: string): ProviderPlugin {
  for (const plugin of PLUGINS) {
    if (plugin.matchesResourceType(resourceType)) {
      return plugin;
    }
  }
  return genericFallbackPlugin;
}

export function getAllProviderPlugins(): ProviderPlugin[] {
  return [...PLUGINS, genericFallbackPlugin];
}

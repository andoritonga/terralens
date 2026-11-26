import { HclBlock, HclValue, ProviderId, SecurityFinding, ServiceCategory } from '../engine/types';
import { ProviderPlugin, ResourceClassification, SecurityCheckInput } from './types';

function categorizeByKeyword(resourceType: string): ServiceCategory {
  if (resourceType.includes('eks') || resourceType.includes('aks') || resourceType.includes('kubernetes')) {
    return 'kubernetes';
  }
  if (resourceType.includes('vpc') || resourceType.includes('virtual_network') || resourceType.includes('subnet') || resourceType.includes('nat')) {
    return 'network';
  }
  if (resourceType.includes('rds') || resourceType.includes('sql') || resourceType.includes('postgres') || resourceType.includes('redis') || resourceType.includes('cosmos')) {
    return 'database';
  }
  if (resourceType.includes('s3_bucket') || resourceType.includes('storage_account') || resourceType.includes('storage_container')) {
    return 'storage';
  }
  if (resourceType.includes('security_group') || resourceType.includes('iam_') || resourceType.includes('kms') || resourceType.includes('key_vault')) {
    return 'security';
  }
  if (resourceType.includes('lb') || resourceType.includes('alb') || resourceType.includes('application_gateway')) {
    return 'loadbalancer';
  }
  if (resourceType.includes('lambda') || resourceType.includes('function_app')) {
    return 'serverless';
  }
  if (resourceType.includes('instance') || resourceType.includes('virtual_machine')) {
    return 'compute';
  }
  return 'generic';
}

export const awsBadgePlugin: ProviderPlugin = {
  id: 'aws',
  displayName: 'Amazon Web Services (AWS)',
  matchesResourceType: (t) => t.startsWith('aws_'),
  classifyResource(resourceType: string): ResourceClassification {
    return {
      provider: 'aws',
      category: categorizeByKeyword(resourceType),
      isVpcContainer: resourceType === 'aws_vpc',
      isSubnetContainer: resourceType === 'aws_subnet',
    };
  },
  extractParentReferenceAttrs(_t: string, _b: HclBlock, raw: Record<string, string>): string[] {
    const out: string[] = [];
    if (raw.subnet_id) out.push(raw.subnet_id);
    if (raw.vpc_id) out.push(raw.vpc_id);
    return out;
  },
  extractCidr(t: string, resolved: Record<string, HclValue>): string | undefined {
    if (t === 'aws_vpc' || t === 'aws_subnet') {
      return typeof resolved.cidr_block === 'string' ? resolved.cidr_block : undefined;
    }
    return undefined;
  },
  extractRegion: (_t, resolved) =>
    typeof resolved.region === 'string' ? resolved.region : undefined,
  runSecurityRules: (): SecurityFinding[] => [],
};

export const azurermBadgePlugin: ProviderPlugin = {
  id: 'azurerm',
  displayName: 'Microsoft Azure',
  matchesResourceType: (t) => t.startsWith('azurerm_') || t.startsWith('azuread_'),
  classifyResource(resourceType: string): ResourceClassification {
    return {
      provider: 'azurerm',
      category: categorizeByKeyword(resourceType),
      isVpcContainer: resourceType === 'azurerm_virtual_network',
      isSubnetContainer: resourceType === 'azurerm_subnet',
    };
  },
  extractParentReferenceAttrs(_t: string, _b: HclBlock, raw: Record<string, string>): string[] {
    const out: string[] = [];
    if (raw.subnet_id) out.push(raw.subnet_id);
    if (raw.virtual_network_name) out.push(raw.virtual_network_name);
    return out;
  },
  extractCidr(t: string, resolved: Record<string, HclValue>): string | undefined {
    if (t === 'azurerm_virtual_network' && Array.isArray(resolved.address_space) && resolved.address_space[0]) {
      return String(resolved.address_space[0]);
    }
    if (t === 'azurerm_subnet' && Array.isArray(resolved.address_prefixes) && resolved.address_prefixes[0]) {
      return String(resolved.address_prefixes[0]);
    }
    return undefined;
  },
  extractRegion: (_t, resolved) =>
    typeof resolved.location === 'string' ? resolved.location : undefined,
  runSecurityRules: (): SecurityFinding[] => [],
};

export function inferGenericProvider(resourceType: string): ProviderId {
  if (resourceType.startsWith('google_') || resourceType === 'google') return 'gcp';
  if (resourceType.startsWith('alicloud_')) return 'alicloud';
  if (resourceType.startsWith('aws_')) return 'aws';
  if (resourceType.startsWith('azurerm_') || resourceType.startsWith('azuread_')) return 'azurerm';
  if (
    resourceType.startsWith('random_') ||
    resourceType.startsWith('null_') ||
    resourceType.startsWith('tls_') ||
    resourceType.startsWith('time_') ||
    resourceType.startsWith('local_')
  ) {
    return 'terraform';
  }
  return 'generic';
}

export const genericFallbackPlugin: ProviderPlugin = {
  id: 'generic',
  displayName: 'Generic / Other Provider',
  matchesResourceType: () => true,
  classifyResource(resourceType: string): ResourceClassification {
    return {
      provider: inferGenericProvider(resourceType),
      category: categorizeByKeyword(resourceType),
    };
  },
  extractParentReferenceAttrs: () => [],
  extractCidr: () => undefined,
  extractRegion: () => undefined,
  runSecurityRules: (_input: SecurityCheckInput): SecurityFinding[] => [],
};

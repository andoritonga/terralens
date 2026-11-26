import {
  HclBlock,
  HclValue,
  ProviderId,
  SecurityFinding,
  ServiceCategory,
} from '../engine/types';

export interface ResourceClassification {
  provider: ProviderId;
  category: ServiceCategory;
  isVpcContainer?: boolean;
  isSubnetContainer?: boolean;
  labelPrefix?: string;
}

export interface SecurityCheckInput {
  block: HclBlock;
  nodeId: string;
  address: string;
  provider: ProviderId;
  resolvedAttributes: Record<string, HclValue>;
  rawAttributes: Record<string, string>;
}

export interface ProviderPlugin {
  id: ProviderId;
  displayName: string;
  matchesResourceType(resourceType: string): boolean;
  classifyResource(resourceType: string): ResourceClassification;
  extractParentReferenceAttrs(
    resourceType: string,
    block: HclBlock,
    rawAttributes: Record<string, string>,
  ): string[];
  extractCidr(
    resourceType: string,
    resolvedAttributes: Record<string, HclValue>,
  ): string | undefined;
  extractRegion(
    resourceType: string,
    resolvedAttributes: Record<string, HclValue>,
  ): string | undefined;
  runSecurityRules(input: SecurityCheckInput): SecurityFinding[];
}

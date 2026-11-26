import { VirtualFileMap } from '../engine/types';
import { sanitizeIdentifier } from './catalog';
import {
  DrawioConvertConfig,
  DrawioDiagramPage,
  MappedDrawioItem,
  TerraformTargetType,
} from './types';

export interface EmittedTerraformBundle {
  files: VirtualFileMap;
  rootDirectory: string;
  archiveFilename: string;
}

function getResourceAddress(item: MappedDrawioItem): string | null {
  if (item.targetType === 'skip') return null;
  return `${item.targetType}.${item.logicalName}`;
}

function deriveChildCidr(parentVpcCidr: string, subnetIndex: number): string {
  const ip = (parentVpcCidr || '10.20.0.0/16').split('/')[0];
  const parts = ip.split('.');
  const a = Number(parts[0]) || 10;
  const b = Number(parts[1]) || 20;
  const baseThird = Number(parts[2]) || 0;
  const third = (baseThird + 10 + subnetIndex * 10) % 250;
  return `${a}.${b}.${third}.0/24`;
}

function getTierRank(targetType: TerraformTargetType): number {
  switch (targetType) {
    case 'google_compute_network':
    case 'alicloud_vpc':
    case 'google_compute_subnetwork':
    case 'alicloud_vswitch':
    case 'google_kms_crypto_key':
    case 'alicloud_kms_key':
    case 'google_service_account':
    case 'google_secret_manager_secret':
    case 'google_compute_firewall':
    case 'alicloud_security_group':
    case 'google_compute_security_policy':
    case 'alicloud_wafv3_instance':
    case 'google_compute_router_nat':
    case 'alicloud_nat_gateway':
    case 'google_vpc_access_connector':
    case 'google_compute_ha_vpn_gateway':
    case 'alicloud_cen_instance':
    case 'google_dns_managed_zone':
    case 'alicloud_pvtz_zone':
      return 1;
    case 'google_sql_database_instance':
    case 'alicloud_db_instance':
    case 'alicloud_polardb_cluster':
    case 'google_redis_instance':
    case 'alicloud_kvstore_instance':
    case 'google_spanner_instance':
    case 'google_bigquery_dataset':
    case 'google_storage_bucket':
    case 'alicloud_oss_bucket':
    case 'alicloud_nas_file_system':
    case 'google_pubsub_topic':
    case 'alicloud_rocketmq_instance':
    case 'google_artifact_registry_repository':
    case 'alicloud_cr_ee_instance':
      return 2;
    case 'google_container_cluster':
    case 'alicloud_cs_managed_kubernetes':
    case 'google_compute_instance':
    case 'alicloud_instance':
    case 'google_cloud_run_v2_service':
    case 'google_cloudfunctions2_function':
    case 'alicloud_fc_service':
      return 3;
    case 'google_compute_global_forwarding_rule':
    case 'google_api_gateway_api':
    case 'alicloud_alb_load_balancer':
    case 'alicloud_slb_load_balancer':
    case 'alicloud_api_gateway_group':
      return 4;
    default:
      return 2;
  }
}

function buildDependsOnMap(
  page: DrawioDiagramPage,
  activeById: Map<string, MappedDrawioItem>,
  alreadyReferencedPairs: Set<string>,
): Map<string, string[]> {
  // Build cycle-safe, tier-aware depends_on additions from diagram arrows
  const depsByCellId = new Map<string, Set<string>>();

  const reachable = (fromCell: string, targetCell: string, visited = new Set<string>()): boolean => {
    if (fromCell === targetCell) return true;
    if (visited.has(fromCell)) return false;
    visited.add(fromCell);
    for (const next of depsByCellId.get(fromCell) ?? []) {
      if (reachable(next, targetCell, visited)) return true;
    }
    return false;
  };

  for (const edge of page.edges) {
    const src = activeById.get(edge.sourceId);
    const tgt = activeById.get(edge.targetId);
    if (!src || !tgt || src.cellId === tgt.cellId) continue;

    // Skip trivial container containment links or already referenced pairs
    if (src.parentCellId === tgt.cellId || tgt.parentCellId === src.cellId) continue;
    if (alreadyReferencedPairs.has(`${src.cellId}->${tgt.cellId}`)) continue;
    if (alreadyReferencedPairs.has(`${tgt.cellId}->${src.cellId}`)) continue;

    const srcTier = getTierRank(src.targetType);
    const tgtTier = getTierRank(tgt.targetType);
    const isRoundTrip = src.confidence === 'exact' && tgt.confidence === 'exact';

    // Traffic arrows usually point Edge -> App -> Data, whereas round-trip dependency edges point Dep -> Consumer
    let dependent: MappedDrawioItem;
    let dependency: MappedDrawioItem;

    if (srcTier > tgtTier) {
      dependent = src;
      dependency = tgt;
    } else if (srcTier < tgtTier) {
      dependent = tgt;
      dependency = src;
    } else if (isRoundTrip) {
      dependent = tgt;
      dependency = src;
    } else {
      dependent = src;
      dependency = tgt;
    }

    if (reachable(dependency.cellId, dependent.cellId)) continue;

    const set = depsByCellId.get(dependent.cellId) ?? new Set<string>();
    set.add(dependency.cellId);
    depsByCellId.set(dependent.cellId, set);
  }

  const out = new Map<string, string[]>();
  for (const [depCellId, targetCellIds] of depsByCellId.entries()) {
    const addrs: string[] = [];
    for (const tid of targetCellIds) {
      const targetItem = activeById.get(tid);
      const addr = targetItem ? getResourceAddress(targetItem) : null;
      if (addr) addrs.push(addr);
    }
    if (addrs.length > 0) {
      out.set(depCellId, addrs);
    }
  }
  return out;
}

function appendUnique(list: string[], value: string) {
  if (!list.includes(value)) list.push(value);
}

function renderDependsOnAttr(deps: string[] | undefined): string {
  if (!deps || deps.length === 0) return '';
  return `\n  depends_on = [${deps.join(', ')}]`;
}

export function emitTerraformFromDrawio(
  page: DrawioDiagramPage,
  mappings: MappedDrawioItem[],
  config: DrawioConvertConfig,
): EmittedTerraformBundle {
  const slug =
    config.projectName
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'terralens-diagram';

  const activeItems = mappings.filter((m) => m.targetType !== 'skip');
  const activeById = new Map(activeItems.map((m) => [m.cellId, m]));

  // Bidirectional edge neighbor lookup for attribute wiring
  const neighborsByCellId = new Map<string, MappedDrawioItem[]>();
  const addNeighbor = (a: string, b: MappedDrawioItem) => {
    const arr = neighborsByCellId.get(a) ?? [];
    if (!arr.some((x) => x.cellId === b.cellId)) arr.push(b);
    neighborsByCellId.set(a, arr);
  };
  for (const edge of page.edges) {
    const src = activeById.get(edge.sourceId);
    const tgt = activeById.get(edge.targetId);
    if (src && tgt && src.cellId !== tgt.cellId) {
      addNeighbor(src.cellId, tgt);
      addNeighbor(tgt.cellId, src);
    }
  }
  const getConnectedItems = (
    cellId: string,
    targetTypes: TerraformTargetType[],
  ): MappedDrawioItem[] => {
    return (neighborsByCellId.get(cellId) ?? []).filter((n) =>
      targetTypes.includes(n.targetType),
    );
  };

  const hasGcp = activeItems.some((m) => m.provider === 'gcp');
  const hasAli = activeItems.some((m) => m.provider === 'alicloud');

  const gcpVpcs = activeItems.filter((m) => m.targetType === 'google_compute_network');
  const gcpSubnets = activeItems.filter((m) => m.targetType === 'google_compute_subnetwork');
  const aliVpcs = activeItems.filter((m) => m.targetType === 'alicloud_vpc');
  const aliVswitches = activeItems.filter((m) => m.targetType === 'alicloud_vswitch');
  const aliSgs = activeItems.filter((m) => m.targetType === 'alicloud_security_group');

  const needsGcpVpc =
    hasGcp &&
    activeItems.some(
      (m) =>
        m.provider === 'gcp' &&
        [
          'google_compute_subnetwork',
          'google_compute_instance',
          'google_container_cluster',
          'google_cloud_run_v2_service',
          'google_sql_database_instance',
          'google_redis_instance',
          'google_vpc_access_connector',
          'google_compute_router_nat',
          'google_compute_firewall',
          'google_compute_ha_vpn_gateway',
        ].includes(m.targetType),
    );
  const needsGcpSubnet =
    hasGcp &&
    activeItems.some(
      (m) =>
        m.provider === 'gcp' &&
        [
          'google_compute_instance',
          'google_container_cluster',
          'google_cloud_run_v2_service',
        ].includes(m.targetType),
    );

  const needsAliVpc =
    hasAli &&
    activeItems.some(
      (m) =>
        m.provider === 'alicloud' &&
        [
          'alicloud_vswitch',
          'alicloud_nat_gateway',
          'alicloud_security_group',
          'alicloud_instance',
          'alicloud_cs_managed_kubernetes',
          'alicloud_alb_load_balancer',
          'alicloud_db_instance',
          'alicloud_polardb_cluster',
          'alicloud_kvstore_instance',
        ].includes(m.targetType),
    );
  const needsAliVswitch =
    hasAli &&
    activeItems.some(
      (m) =>
        m.provider === 'alicloud' &&
        [
          'alicloud_nat_gateway',
          'alicloud_instance',
          'alicloud_cs_managed_kubernetes',
          'alicloud_alb_load_balancer',
          'alicloud_slb_load_balancer',
          'alicloud_db_instance',
          'alicloud_polardb_cluster',
          'alicloud_kvstore_instance',
        ].includes(m.targetType),
    );

  const autoGcpVpc = needsGcpVpc && gcpVpcs.length === 0;
  const autoGcpSubnet = needsGcpSubnet && gcpSubnets.length === 0;
  const autoAliVpc = needsAliVpc && aliVpcs.length === 0;
  const autoAliVswitch = needsAliVswitch && aliVswitches.length === 0;
  const autoAliSg =
    hasAli &&
    aliSgs.length === 0 &&
    activeItems.some((m) => m.targetType === 'alicloud_instance');

  // Helper resolvers for VPC / Subnet links
  const resolveGcpRefs = (
    item: MappedDrawioItem,
  ): {
    vpcExpr: string;
    subnetExpr: string;
    vpcItem?: MappedDrawioItem;
    subnetItem?: MappedDrawioItem;
    hasExplicitSubnetParent: boolean;
  } => {
    let subnetItem: MappedDrawioItem | undefined;
    let vpcItem: MappedDrawioItem | undefined;
    let hasExplicitSubnetParent = false;

    if (item.parentCellId) {
      const p1 = activeById.get(item.parentCellId);
      if (p1?.targetType === 'google_compute_subnetwork') {
        subnetItem = p1;
        hasExplicitSubnetParent = true;
        if (p1.parentCellId) {
          const p2 = activeById.get(p1.parentCellId);
          if (p2?.targetType === 'google_compute_network') vpcItem = p2;
        }
      } else if (p1?.targetType === 'google_compute_network') {
        vpcItem = p1;
      }
    }

    if (!subnetItem) subnetItem = gcpSubnets[0];
    if (!vpcItem) {
      if (subnetItem?.parentCellId) {
        const subParent = activeById.get(subnetItem.parentCellId);
        if (subParent?.targetType === 'google_compute_network') vpcItem = subParent;
      }
      if (!vpcItem) vpcItem = gcpVpcs[0];
    }

    const vpcExpr = vpcItem
      ? `google_compute_network.${vpcItem.logicalName}.id`
      : 'google_compute_network.main.id';
    const subnetExpr = subnetItem
      ? `google_compute_subnetwork.${subnetItem.logicalName}.id`
      : 'google_compute_subnetwork.main.id';

    return { vpcExpr, subnetExpr, vpcItem, subnetItem, hasExplicitSubnetParent };
  };

  const resolveAliRefs = (
    item: MappedDrawioItem,
  ): {
    vpcExpr: string;
    vswExpr: string;
    sgExpr: string;
    vpcItem?: MappedDrawioItem;
    vswItem?: MappedDrawioItem;
    sgItem?: MappedDrawioItem;
    hasExplicitVswParent: boolean;
  } => {
    let vswItem: MappedDrawioItem | undefined;
    let vpcItem: MappedDrawioItem | undefined;
    let sgItem: MappedDrawioItem | undefined;
    let hasExplicitVswParent = false;

    if (item.parentCellId) {
      const p1 = activeById.get(item.parentCellId);
      if (p1?.targetType === 'alicloud_vswitch') {
        vswItem = p1;
        hasExplicitVswParent = true;
        if (p1.parentCellId) {
          const p2 = activeById.get(p1.parentCellId);
          if (p2?.targetType === 'alicloud_vpc') vpcItem = p2;
        }
      } else if (p1?.targetType === 'alicloud_vpc') {
        vpcItem = p1;
      } else if (p1?.targetType === 'alicloud_security_group') {
        sgItem = p1;
      }
    }

    const connectedSg = getConnectedItems(item.cellId, ['alicloud_security_group'])[0];
    if (!sgItem) sgItem = connectedSg ?? aliSgs[0];

    if (!vswItem) vswItem = aliVswitches[0];
    if (!vpcItem) {
      if (vswItem?.parentCellId) {
        const vswParent = activeById.get(vswItem.parentCellId);
        if (vswParent?.targetType === 'alicloud_vpc') vpcItem = vswParent;
      }
      if (!vpcItem) vpcItem = aliVpcs[0];
    }

    const vpcExpr = vpcItem
      ? `alicloud_vpc.${vpcItem.logicalName}.id`
      : 'alicloud_vpc.main.id';
    const vswExpr = vswItem
      ? `alicloud_vswitch.${vswItem.logicalName}.id`
      : 'alicloud_vswitch.main.id';
    const sgExpr = sgItem
      ? `alicloud_security_group.${sgItem.logicalName}.id`
      : 'alicloud_security_group.internal.id';

    return { vpcExpr, vswExpr, sgExpr, vpcItem, vswItem, sgItem, hasExplicitVswParent };
  };

  // Track which GCP Subnets need GKE secondary IP ranges
  const gkeUsedSubnetIds = new Set<string>();
  const hasAnyGke = activeItems.some((m) => m.targetType === 'google_container_cluster');
  for (const item of activeItems) {
    if (item.targetType === 'google_container_cluster') {
      const refs = resolveGcpRefs(item);
      if (refs.subnetItem) gkeUsedSubnetIds.add(refs.subnetItem.cellId);
    }
  }

  // Record implicit attribute links so we don't duplicate them inside depends_on
  const referencedPairs = new Set<string>();
  const markPaired = (a: string, b: string) => {
    referencedPairs.add(`${a}->${b}`);
  };

  for (const item of activeItems) {
    if (item.provider === 'gcp') {
      const refs = resolveGcpRefs(item);
      if (refs.vpcItem) markPaired(item.cellId, refs.vpcItem.cellId);
      if (refs.subnetItem) markPaired(item.cellId, refs.subnetItem.cellId);

      // Service Account -> compute workloads
      if (
        [
          'google_compute_instance',
          'google_container_cluster',
          'google_cloud_run_v2_service',
          'google_cloudfunctions2_function',
        ].includes(item.targetType)
      ) {
        for (const sa of getConnectedItems(item.cellId, ['google_service_account'])) {
          markPaired(item.cellId, sa.cellId);
        }
      }

      // KMS Key -> GCS / PubSub
      if (['google_storage_bucket', 'google_pubsub_topic'].includes(item.targetType)) {
        for (const kms of getConnectedItems(item.cellId, ['google_kms_crypto_key'])) {
          markPaired(item.cellId, kms.cellId);
        }
      }

      // Cloud Run -> VPC Connector & Data env vars
      if (item.targetType === 'google_cloud_run_v2_service') {
        for (const n of getConnectedItems(item.cellId, [
          'google_vpc_access_connector',
          'google_sql_database_instance',
          'google_redis_instance',
          'google_storage_bucket',
          'google_pubsub_topic',
          'google_secret_manager_secret',
        ])) {
          markPaired(item.cellId, n.cellId);
        }
      }

      // Cloud Functions -> VPC Connector
      if (item.targetType === 'google_cloudfunctions2_function') {
        for (const c of getConnectedItems(item.cellId, ['google_vpc_access_connector'])) {
          markPaired(item.cellId, c.cellId);
        }
      }

      // GCLB -> Cloud Armor
      if (item.targetType === 'google_compute_global_forwarding_rule') {
        for (const waf of getConnectedItems(item.cellId, ['google_compute_security_policy'])) {
          markPaired(item.cellId, waf.cellId);
        }
      }
    } else if (item.provider === 'alicloud') {
      const refs = resolveAliRefs(item);
      if (refs.vpcItem) markPaired(item.cellId, refs.vpcItem.cellId);
      if (refs.vswItem) markPaired(item.cellId, refs.vswItem.cellId);
      if (refs.sgItem) markPaired(item.cellId, refs.sgItem.cellId);

      if (['alicloud_oss_bucket', 'alicloud_instance'].includes(item.targetType)) {
        for (const kms of getConnectedItems(item.cellId, ['alicloud_kms_key'])) {
          markPaired(item.cellId, kms.cellId);
        }
      }
    }
  }

  const dependsOnMap = buildDependsOnMap(page, activeById, referencedPairs);

  // 1. providers.tf
  const requiredProviderBlocks: string[] = [];
  const providerBlocks: string[] = [];
  if (hasGcp || !hasAli) {
    requiredProviderBlocks.push(`    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }`);
    providerBlocks.push(`provider "google" {
  project = var.project_id
  region  = var.gcp_region
}`);
  }
  if (hasAli) {
    requiredProviderBlocks.push(`    alicloud = {
      source  = "aliyun/alicloud"
      version = "~> 1.230"
    }`);
    providerBlocks.push(`provider "alicloud" {
  region = var.alicloud_region
}`);
  }

  let backendBlock = '';
  if (config.includeBackend) {
    backendBlock =
      hasAli && !hasGcp
        ? `\n\n  backend "oss" {\n    bucket = "${slug}-tfstate-${config.environment}"\n    prefix = "drawio/${config.environment}"\n    region = "${config.alicloudRegion}"\n  }`
        : `\n\n  backend "gcs" {\n    bucket = "${slug}-tfstate-${config.environment}"\n    prefix = "drawio/${config.environment}"\n  }`;
  }

  const files: VirtualFileMap = {};
  files['providers.tf'] = `terraform {
  required_version = ">= 1.6.0"

  required_providers {
${requiredProviderBlocks.join('\n')}
  }${backendBlock}
}

${providerBlocks.join('\n\n')}
`;

  // 2. variables.tf & terraform.tfvars.example
  const varBlocks: string[] = [
    `variable "environment" {
  description = "Deployment environment"
  type        = string
  default     = "${config.environment}"
}`,
  ];
  const tfvarsLines: string[] = [`environment = "${config.environment}"`];

  if (hasGcp || !hasAli) {
    varBlocks.unshift(`variable "project_id" {
  description = "Google Cloud Project ID"
  type        = string
}`);
    varBlocks.push(`variable "gcp_region" {
  description = "Primary Google Cloud region"
  type        = string
  default     = "${config.gcpRegion}"
}`);
    tfvarsLines.unshift(`project_id  = "${slug}-${config.environment}-01"`);
    tfvarsLines.push(`gcp_region  = "${config.gcpRegion}"`);
  }

  if (hasAli) {
    varBlocks.push(`variable "alicloud_region" {
  description = "Primary Alibaba Cloud region"
  type        = string
  default     = "${config.alicloudRegion}"
}`);
    tfvarsLines.push(`alicloud_region = "${config.alicloudRegion}"`);
  }

  files['variables.tf'] = `${varBlocks.join('\n\n')}\n`;
  files['terraform.tfvars.example'] = `${tfvarsLines.join('\n')}\n`;

  // 3. network.tf
  const networkBlocks: string[] = [];
  if (autoGcpVpc) {
    networkBlocks.push(`resource "google_compute_network" "main" {
  name                    = "${slug}-${config.environment}-vpc"
  auto_create_subnetworks = false
  routing_mode            = "REGIONAL"
}`);
  }
  if (autoGcpSubnet) {
    const gkeRangesBlock = hasAnyGke
      ? `

  secondary_ip_range {
    range_name    = "pods"
    ip_cidr_range = "10.100.0.0/16"
  }

  secondary_ip_range {
    range_name    = "services"
    ip_cidr_range = "10.101.0.0/20"
  }`
      : '';
    networkBlocks.push(`resource "google_compute_subnetwork" "main" {
  name                     = "${slug}-${config.environment}-main-subnet"
  ip_cidr_range            = "${deriveChildCidr(config.defaultVpcCidr, 0)}"
  region                   = var.gcp_region
  network                  = ${gcpVpcs[0] ? `google_compute_network.${gcpVpcs[0].logicalName}.id` : 'google_compute_network.main.id'}
  private_ip_google_access = true${gkeRangesBlock}
}`);
  }

  let gcpSubIdx = 0;
  let gkeRangeIdx = 0;
  for (const item of gcpVpcs) {
    networkBlocks.push(`resource "google_compute_network" "${item.logicalName}" {
  name                    = "${slug}-${item.logicalName.replace(/_/g, '-')}"
  auto_create_subnetworks = false
  routing_mode            = "REGIONAL"${renderDependsOnAttr(dependsOnMap.get(item.cellId))}
}`);
  }

  for (const item of gcpSubnets) {
    const refs = resolveGcpRefs(item);
    const parentVpcCidr = refs.vpcItem?.cidr || config.defaultVpcCidr;
    const cidr = item.cidr || deriveChildCidr(parentVpcCidr, gcpSubIdx++);
    const needsSecondaryRanges = gkeUsedSubnetIds.has(item.cellId);
    const secBlock = needsSecondaryRanges
      ? (() => {
          const rIdx = gkeRangeIdx++;
          return `

  secondary_ip_range {
    range_name    = "pods"
    ip_cidr_range = "10.${100 + rIdx * 2}.0.0/16"
  }

  secondary_ip_range {
    range_name    = "services"
    ip_cidr_range = "10.${101 + rIdx * 2}.0.0/20"
  }`;
        })()
      : '';

    networkBlocks.push(`resource "google_compute_subnetwork" "${item.logicalName}" {
  name                     = "${slug}-${item.logicalName.replace(/_/g, '-')}"
  ip_cidr_range            = "${cidr}"
  region                   = var.gcp_region
  network                  = ${refs.vpcExpr}
  private_ip_google_access = true${secBlock}${renderDependsOnAttr(dependsOnMap.get(item.cellId))}
}`);
  }

  if (autoAliVpc) {
    networkBlocks.push(`resource "alicloud_vpc" "main" {
  vpc_name   = "${slug}-${config.environment}-vpc"
  cidr_block = "${config.defaultVpcCidr}"
}`);
  }
  if (autoAliVswitch) {
    const parentCidr = aliVpcs[0]?.cidr || config.defaultVpcCidr;
    networkBlocks.push(`resource "alicloud_vswitch" "main" {
  vswitch_name = "${slug}-${config.environment}-main-vsw"
  vpc_id       = ${aliVpcs[0] ? `alicloud_vpc.${aliVpcs[0].logicalName}.id` : 'alicloud_vpc.main.id'}
  cidr_block   = "${deriveChildCidr(parentCidr, 0)}"
  zone_id      = "\${var.alicloud_region}a"
}`);
  }
  if (autoAliSg) {
    networkBlocks.push(`resource "alicloud_security_group" "internal" {
  security_group_name = "${slug}-${config.environment}-internal-sg"
  vpc_id              = ${aliVpcs[0] ? `alicloud_vpc.${aliVpcs[0].logicalName}.id` : 'alicloud_vpc.main.id'}
}`);
  }

  let aliVswIdx = 0;
  for (const item of aliVpcs) {
    networkBlocks.push(`resource "alicloud_vpc" "${item.logicalName}" {
  vpc_name   = "${slug}-${item.logicalName.replace(/_/g, '-')}"
  cidr_block = "${item.cidr || config.defaultVpcCidr}"${renderDependsOnAttr(dependsOnMap.get(item.cellId))}
}`);
  }
  for (const item of aliVswitches) {
    const refs = resolveAliRefs(item);
    const parentVpcCidr = refs.vpcItem?.cidr || config.defaultVpcCidr;
    const cidr = item.cidr || deriveChildCidr(parentVpcCidr, aliVswIdx);
    const zoneLetter = item.specs?.zoneSuffix ?? (aliVswIdx % 2 === 0 ? 'a' : 'b');
    aliVswIdx++;
    networkBlocks.push(`resource "alicloud_vswitch" "${item.logicalName}" {
  vswitch_name = "${slug}-${item.logicalName.replace(/_/g, '-')}"
  vpc_id       = ${refs.vpcExpr}
  cidr_block   = "${cidr}"
  zone_id      = "\${var.alicloud_region}${zoneLetter}"${renderDependsOnAttr(dependsOnMap.get(item.cellId))}
}`);
  }

  const workloadBlocks: string[] = [];
  const dataBlocks: string[] = [];
  const outputs: string[] = [];

  if (gcpVpcs[0] || autoGcpVpc) {
    const ref = gcpVpcs[0]
      ? `google_compute_network.${gcpVpcs[0].logicalName}.id`
      : 'google_compute_network.main.id';
    outputs.push(`output "gcp_vpc_id" {\n  value = ${ref}\n}`);
  }
  if (aliVpcs[0] || autoAliVpc) {
    const ref = aliVpcs[0]
      ? `alicloud_vpc.${aliVpcs[0].logicalName}.id`
      : 'alicloud_vpc.main.id';
    outputs.push(`output "alicloud_vpc_id" {\n  value = ${ref}\n}`);
  }

  for (const item of activeItems) {
    if (
      item.targetType === 'google_compute_network' ||
      item.targetType === 'google_compute_subnetwork' ||
      item.targetType === 'alicloud_vpc' ||
      item.targetType === 'alicloud_vswitch'
    ) {
      continue;
    }

    const baseDeps = [...(dependsOnMap.get(item.cellId) ?? [])];
    const dashName = `${slug}-${item.logicalName.replace(/_/g, '-')}`;

    if (item.provider === 'gcp') {
      const refs = resolveGcpRefs(item);
      switch (item.targetType) {
        case 'google_compute_router_nat': {
          const depStr = renderDependsOnAttr(baseDeps);
          const natScope = refs.hasExplicitSubnetParent
            ? `source_subnetwork_ip_ranges_to_nat = "LIST_OF_SUBNETWORKS"

  subnetwork {
    name                    = ${refs.subnetExpr}
    source_ip_ranges_to_nat = ["ALL_IP_RANGES"]
  }`
            : `source_subnetwork_ip_ranges_to_nat = "ALL_SUBNETWORKS_ALL_IP_RANGES"`;
          networkBlocks.push(`resource "google_compute_router" "${item.logicalName}_router" {
  name    = "${dashName}-router"
  region  = var.gcp_region
  network = ${refs.vpcExpr}
}

resource "google_compute_router_nat" "${item.logicalName}" {
  name                               = "${dashName}"
  router                             = google_compute_router.${item.logicalName}_router.name
  region                             = var.gcp_region
  nat_ip_allocate_option             = "AUTO_ONLY"
  ${natScope}${depStr}
}`);
          break;
        }
        case 'google_compute_firewall': {
          const depStr = renderDependsOnAttr(baseDeps);
          const ports = item.specs?.ports ?? ['22', '443'];
          const portsHcl = ports.map((p) => `"${p}"`).join(', ');
          networkBlocks.push(`resource "google_compute_firewall" "${item.logicalName}" {
  name      = "${dashName}"
  network   = ${refs.vpcExpr}
  direction = "INGRESS"

  allow {
    protocol = "tcp"
    ports    = [${portsHcl}]
  }

  source_ranges = ["35.235.240.0/20"]${depStr}
}`);
          break;
        }
        case 'google_compute_security_policy': {
          const depStr = renderDependsOnAttr(baseDeps);
          networkBlocks.push(`resource "google_compute_security_policy" "${item.logicalName}" {
  name = "${dashName}"

  rule {
    action   = "allow"
    priority = 2147483647
    match {
      versioned_expr = "SRC_IPS_V1"
      config {
        src_ip_ranges = ["*"]
      }
    }
  }${depStr}
}`);
          break;
        }
        case 'google_vpc_access_connector': {
          const depStr = renderDependsOnAttr(baseDeps);
          networkBlocks.push(`resource "google_vpc_access_connector" "${item.logicalName}" {
  name          = "${dashName.slice(0, 25)}"
  region        = var.gcp_region
  network       = ${refs.vpcExpr}
  ip_cidr_range = "10.8.0.0/28"${depStr}
}`);
          break;
        }
        case 'google_compute_ha_vpn_gateway': {
          const depStr = renderDependsOnAttr(baseDeps);
          networkBlocks.push(`resource "google_compute_ha_vpn_gateway" "${item.logicalName}" {
  name    = "${dashName}"
  region  = var.gcp_region
  network = ${refs.vpcExpr}${depStr}
}`);
          break;
        }
        case 'google_dns_managed_zone': {
          const depStr = renderDependsOnAttr(baseDeps);
          networkBlocks.push(`resource "google_dns_managed_zone" "${item.logicalName}" {
  name       = "${dashName}"
  dns_name   = "${item.logicalName.replace(/_/g, '-')}.internal."
  visibility = "private"

  private_visibility_config {
    networks {
      network_url = ${refs.vpcExpr}
    }
  }${depStr}
}`);
          break;
        }
        case 'google_kms_crypto_key': {
          const depStr = renderDependsOnAttr(baseDeps);
          dataBlocks.push(`resource "google_kms_key_ring" "${item.logicalName}_ring" {
  name     = "${dashName}-ring"
  location = var.gcp_region
}

resource "google_kms_crypto_key" "${item.logicalName}" {
  name            = "${dashName}"
  key_ring        = google_kms_key_ring.${item.logicalName}_ring.id
  rotation_period = "7776000s"${depStr}
}`);
          break;
        }
        case 'google_secret_manager_secret': {
          const depStr = renderDependsOnAttr(baseDeps);
          dataBlocks.push(`resource "google_secret_manager_secret" "${item.logicalName}" {
  secret_id = "${dashName}"
  replication {
    auto {}
  }${depStr}
}`);
          break;
        }
        case 'google_service_account': {
          const depStr = renderDependsOnAttr(baseDeps);
          dataBlocks.push(`resource "google_service_account" "${item.logicalName}" {
  account_id   = "${sanitizeIdentifier(item.logicalName, 'runtime').replace(/_/g, '-').slice(0, 28)}"
  display_name = "${item.originalLabel.split('\n')[0].replace(/"/g, "'")}"${depStr}
}`);
          break;
        }
        case 'google_compute_global_forwarding_rule': {
          const depStr = renderDependsOnAttr(baseDeps);
          const waf = getConnectedItems(item.cellId, ['google_compute_security_policy'])[0];
          const appBackends = getConnectedItems(item.cellId, [
            'google_container_cluster',
            'google_compute_instance',
            'google_cloud_run_v2_service',
          ]);
          const backendDeps = appBackends
            .map((b) => getResourceAddress(b))
            .filter((x): x is string => Boolean(x));

          if (waf) {
            workloadBlocks.push(`resource "google_compute_backend_service" "${item.logicalName}_backend" {
  name                  = "${dashName}-backend"
  protocol              = "HTTPS"
  load_balancing_scheme = "EXTERNAL_MANAGED"
  security_policy       = google_compute_security_policy.${waf.logicalName}.id${renderDependsOnAttr(backendDeps)}
}

resource "google_compute_global_forwarding_rule" "${item.logicalName}" {
  name                  = "${dashName}"
  load_balancing_scheme = "EXTERNAL_MANAGED"
  port_range            = "443"
  target                = google_compute_backend_service.${item.logicalName}_backend.id${depStr}
}`);
          } else {
            workloadBlocks.push(`resource "google_compute_global_forwarding_rule" "${item.logicalName}" {
  name                  = "${dashName}"
  load_balancing_scheme = "EXTERNAL_MANAGED"
  port_range            = "443"${depStr}
}`);
          }
          break;
        }
        case 'google_api_gateway_api': {
          const depStr = renderDependsOnAttr(baseDeps);
          workloadBlocks.push(`resource "google_api_gateway_api" "${item.logicalName}" {
  api_id = "${dashName.slice(0, 32)}"${depStr}
}`);
          break;
        }
        case 'google_container_cluster': {
          const depStr = renderDependsOnAttr(baseDeps);
          const sa = getConnectedItems(item.cellId, ['google_service_account'])[0];
          const saBlock = sa
            ? `

  node_config {
    service_account = google_service_account.${sa.logicalName}.email
    oauth_scopes    = ["https://www.googleapis.com/auth/cloud-platform"]
  }`
            : '';
          workloadBlocks.push(`resource "google_container_cluster" "${item.logicalName}" {
  name                     = "${dashName}"
  location                 = var.gcp_region
  network                  = ${refs.vpcExpr}
  subnetwork               = ${refs.subnetExpr}
  remove_default_node_pool = true
  initial_node_count       = 1

  private_cluster_config {
    enable_private_nodes    = true
    enable_private_endpoint = false
    master_ipv4_cidr_block  = "172.16.0.0/28"
  }

  ip_allocation_policy {
    cluster_secondary_range_name  = "pods"
    services_secondary_range_name = "services"
  }${saBlock}${depStr}
}`);
          outputs.push(`output "${item.logicalName}_endpoint" {\n  value = google_container_cluster.${item.logicalName}.endpoint\n}`);
          break;
        }
        case 'google_compute_instance': {
          const depStr = renderDependsOnAttr(baseDeps);
          const machineType = item.specs?.machineType || 'e2-standard-2';
          const zoneSuffix = item.specs?.zoneSuffix || 'a';
          const sa = getConnectedItems(item.cellId, ['google_service_account'])[0];
          const saBlock = sa
            ? `

  service_account {
    email  = google_service_account.${sa.logicalName}.email
    scopes = ["cloud-platform"]
  }`
            : '';
          workloadBlocks.push(`resource "google_compute_instance" "${item.logicalName}" {
  name         = "${dashName}"
  machine_type = "${machineType}"
  zone         = "\${var.gcp_region}-${zoneSuffix}"

  boot_disk {
    initialize_params {
      image = "debian-cloud/debian-12"
    }
  }

  network_interface {
    network    = ${refs.vpcExpr}
    subnetwork = ${refs.subnetExpr}
  }${saBlock}${depStr}
}`);
          break;
        }
        case 'google_cloud_run_v2_service': {
          const depStr = renderDependsOnAttr(baseDeps);
          const sa = getConnectedItems(item.cellId, ['google_service_account'])[0];
          const vpcConn = getConnectedItems(item.cellId, ['google_vpc_access_connector'])[0];
          const privatePeers = getConnectedItems(item.cellId, [
            'google_sql_database_instance',
            'google_redis_instance',
          ]);

          const saAttr = sa
            ? `\n    service_account = google_service_account.${sa.logicalName}.email`
            : '';

          let vpcAccessBlock = '';
          if (vpcConn) {
            vpcAccessBlock = `

    vpc_access {
      connector = google_vpc_access_connector.${vpcConn.logicalName}.id
      egress    = "PRIVATE_RANGES_ONLY"
    }`;
          } else if (refs.hasExplicitSubnetParent || privatePeers.length > 0) {
            vpcAccessBlock = `

    vpc_access {
      network_interfaces {
        network    = ${refs.vpcExpr}
        subnetwork = ${refs.subnetExpr}
      }
      egress = "PRIVATE_RANGES_ONLY"
    }`;
          }

          const envBlocks: string[] = [];
          for (const sql of getConnectedItems(item.cellId, ['google_sql_database_instance'])) {
            envBlocks.push(`      env {\n        name  = "DB_HOST"\n        value = google_sql_database_instance.${sql.logicalName}.private_ip_address\n      }`);
          }
          for (const redis of getConnectedItems(item.cellId, ['google_redis_instance'])) {
            envBlocks.push(`      env {\n        name  = "REDIS_HOST"\n        value = google_redis_instance.${redis.logicalName}.host\n      }`);
          }
          for (const gcs of getConnectedItems(item.cellId, ['google_storage_bucket'])) {
            envBlocks.push(`      env {\n        name  = "STORAGE_BUCKET"\n        value = google_storage_bucket.${gcs.logicalName}.name\n      }`);
          }
          for (const topic of getConnectedItems(item.cellId, ['google_pubsub_topic'])) {
            envBlocks.push(`      env {\n        name  = "PUBSUB_TOPIC"\n        value = google_pubsub_topic.${topic.logicalName}.name\n      }`);
          }
          for (const sec of getConnectedItems(item.cellId, ['google_secret_manager_secret'])) {
            envBlocks.push(`      env {\n        name  = "SECRET_ID"\n        value = google_secret_manager_secret.${sec.logicalName}.secret_id\n      }`);
          }

          const envText = envBlocks.length > 0 ? `\n${envBlocks.join('\n')}` : '';

          workloadBlocks.push(`resource "google_cloud_run_v2_service" "${item.logicalName}" {
  name     = "${dashName}"
  location = var.gcp_region
  ingress  = "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER"

  template {${saAttr}
    containers {
      image = "us-docker.pkg.dev/cloudrun/container/hello"${envText}
    }${vpcAccessBlock}
  }${depStr}
}`);
          outputs.push(`output "${item.logicalName}_uri" {\n  value = google_cloud_run_v2_service.${item.logicalName}.uri\n}`);
          break;
        }
        case 'google_cloudfunctions2_function': {
          const depStr = renderDependsOnAttr(baseDeps);
          const sa = getConnectedItems(item.cellId, ['google_service_account'])[0];
          const vpcConn = getConnectedItems(item.cellId, ['google_vpc_access_connector'])[0];
          const saAttr = sa
            ? `\n    service_account_email = google_service_account.${sa.logicalName}.email`
            : '';
          const connAttr = vpcConn
            ? `\n    vpc_connector         = google_vpc_access_connector.${vpcConn.logicalName}.id`
            : '';
          workloadBlocks.push(`resource "google_cloudfunctions2_function" "${item.logicalName}" {
  name     = "${dashName}"
  location = var.gcp_region

  service_config {
    max_instance_count = 3
    available_memory   = "256M"
    ingress_settings   = "ALLOW_INTERNAL_AND_GCLB"${saAttr}${connAttr}
  }${depStr}
}`);
          break;
        }
        case 'google_sql_database_instance': {
          // Preserve explicit Data Subnet placement in dependency order if placed inside a subnetwork
          if (refs.hasExplicitSubnetParent && refs.subnetItem) {
            appendUnique(baseDeps, `google_compute_subnetwork.${refs.subnetItem.logicalName}`);
          }
          const depStr = renderDependsOnAttr(baseDeps);
          const dbVersion = item.specs?.dbVersion || 'POSTGRES_16';
          const tier = item.specs?.machineType || 'db-custom-2-7680';
          dataBlocks.push(`resource "google_sql_database_instance" "${item.logicalName}" {
  name                = "${dashName}"
  database_version    = "${dbVersion}"
  region              = var.gcp_region
  deletion_protection = false

  settings {
    tier = "${tier}"
    ip_configuration {
      ipv4_enabled    = false
      private_network = ${refs.vpcExpr}
    }
  }${depStr}
}`);
          outputs.push(`output "${item.logicalName}_private_ip" {\n  value = google_sql_database_instance.${item.logicalName}.private_ip_address\n}`);
          break;
        }
        case 'google_redis_instance': {
          if (refs.hasExplicitSubnetParent && refs.subnetItem) {
            appendUnique(baseDeps, `google_compute_subnetwork.${refs.subnetItem.logicalName}`);
          }
          const depStr = renderDependsOnAttr(baseDeps);
          dataBlocks.push(`resource "google_redis_instance" "${item.logicalName}" {
  name               = "${dashName}"
  tier               = "STANDARD_HA"
  memory_size_gb     = 2
  region             = var.gcp_region
  authorized_network = ${refs.vpcExpr}
  connect_mode       = "PRIVATE_SERVICE_ACCESS"${depStr}
}`);
          break;
        }
        case 'google_bigquery_dataset': {
          const depStr = renderDependsOnAttr(baseDeps);
          dataBlocks.push(`resource "google_bigquery_dataset" "${item.logicalName}" {
  dataset_id = "${sanitizeIdentifier(item.logicalName, 'dataset')}"
  location   = var.gcp_region${depStr}
}`);
          break;
        }
        case 'google_spanner_instance': {
          const depStr = renderDependsOnAttr(baseDeps);
          dataBlocks.push(`resource "google_spanner_instance" "${item.logicalName}" {
  name         = "${dashName}"
  config       = "regional-\${var.gcp_region}"
  display_name = "${item.originalLabel.split('\n')[0].replace(/"/g, "'")}"
  num_nodes    = 1${depStr}
}`);
          break;
        }
        case 'google_storage_bucket': {
          const depStr = renderDependsOnAttr(baseDeps);
          const kms = getConnectedItems(item.cellId, ['google_kms_crypto_key'])[0];
          const encBlock = kms
            ? `

  encryption {
    default_kms_key_name = google_kms_crypto_key.${kms.logicalName}.id
  }`
            : '';
          dataBlocks.push(`resource "google_storage_bucket" "${item.logicalName}" {
  name                        = "${dashName}-\${var.environment}"
  location                    = var.gcp_region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"${encBlock}${depStr}
}`);
          outputs.push(`output "${item.logicalName}_url" {\n  value = google_storage_bucket.${item.logicalName}.url\n}`);
          break;
        }
        case 'google_artifact_registry_repository': {
          const depStr = renderDependsOnAttr(baseDeps);
          dataBlocks.push(`resource "google_artifact_registry_repository" "${item.logicalName}" {
  location      = var.gcp_region
  repository_id = "${dashName}"
  format        = "DOCKER"${depStr}
}`);
          break;
        }
        case 'google_pubsub_topic': {
          const depStr = renderDependsOnAttr(baseDeps);
          const kms = getConnectedItems(item.cellId, ['google_kms_crypto_key'])[0];
          const kmsAttr = kms
            ? `\n  kms_key_name = google_kms_crypto_key.${kms.logicalName}.id`
            : '';
          dataBlocks.push(`resource "google_pubsub_topic" "${item.logicalName}" {
  name = "${dashName}"${kmsAttr}${depStr}
}`);
          break;
        }
      }
    } else if (item.provider === 'alicloud') {
      const refs = resolveAliRefs(item);
      const depStr = renderDependsOnAttr(baseDeps);

      switch (item.targetType) {
        case 'alicloud_nat_gateway':
          networkBlocks.push(`resource "alicloud_eip_address" "${item.logicalName}_eip" {
  address_name         = "${dashName}-eip"
  bandwidth            = "10"
  internet_charge_type = "PayByTraffic"
}

resource "alicloud_nat_gateway" "${item.logicalName}" {
  vpc_id           = ${refs.vpcExpr}
  nat_gateway_name = "${dashName}"
  vswitch_id       = ${refs.vswExpr}
  nat_type         = "Enhanced"
  payment_type     = "PayAsYouGo"${depStr}
}

resource "alicloud_eip_association" "${item.logicalName}_assoc" {
  allocation_id = alicloud_eip_address.${item.logicalName}_eip.id
  instance_id   = alicloud_nat_gateway.${item.logicalName}.id
}`);
          break;
        case 'alicloud_security_group': {
          const ports = item.specs?.ports ?? ['443'];
          const rules = ports
            .map(
              (p) => `
resource "alicloud_security_group_rule" "${item.logicalName}_p${p}" {
  type              = "ingress"
  ip_protocol       = "tcp"
  policy            = "accept"
  port_range        = "${p}/${p}"
  priority          = 1
  security_group_id = alicloud_security_group.${item.logicalName}.id
  cidr_ip           = "${config.defaultVpcCidr}"
}`,
            )
            .join('\n');
          networkBlocks.push(`resource "alicloud_security_group" "${item.logicalName}" {
  security_group_name = "${dashName}"
  vpc_id              = ${refs.vpcExpr}${depStr}
}
${rules}`);
          break;
        }
        case 'alicloud_cen_instance':
          networkBlocks.push(`resource "alicloud_cen_instance" "${item.logicalName}" {
  cen_instance_name = "${dashName}"${depStr}
}`);
          break;
        case 'alicloud_pvtz_zone':
          networkBlocks.push(`resource "alicloud_pvtz_zone" "${item.logicalName}" {
  zone_name = "${item.logicalName.replace(/_/g, '-')}.internal"${depStr}
}`);
          break;
        case 'alicloud_wafv3_instance':
          networkBlocks.push(`resource "alicloud_wafv3_instance" "${item.logicalName}" {
  payment_type = "Subscription"${depStr}
}`);
          break;
        case 'alicloud_kms_key':
          dataBlocks.push(`resource "alicloud_kms_key" "${item.logicalName}" {
  description            = "${dashName} encryption key"
  automatic_rotation     = "Enabled"
  pending_window_in_days = 7${depStr}
}`);
          break;
        case 'alicloud_alb_load_balancer': {
          const zoneSuffix = item.specs?.zoneSuffix || 'a';
          workloadBlocks.push(`resource "alicloud_alb_load_balancer" "${item.logicalName}" {
  load_balancer_name    = "${dashName}"
  vpc_id                = ${refs.vpcExpr}
  address_type          = "Internet"
  address_ip_version    = "IPv4"
  load_balancer_edition = "Standard"

  zone_mappings {
    vswitch_id = ${refs.vswExpr}
    zone_id    = "\${var.alicloud_region}${zoneSuffix}"
  }${depStr}
}`);
          outputs.push(`output "${item.logicalName}_dns" {\n  value = alicloud_alb_load_balancer.${item.logicalName}.dns_name\n}`);
          break;
        }
        case 'alicloud_slb_load_balancer':
          workloadBlocks.push(`resource "alicloud_slb_load_balancer" "${item.logicalName}" {
  load_balancer_name = "${dashName}"
  address_type       = "internet"
  load_balancer_spec = "slb.s2.small"
  vswitch_id         = ${refs.vswExpr}${depStr}
}`);
          break;
        case 'alicloud_api_gateway_group':
          workloadBlocks.push(`resource "alicloud_api_gateway_group" "${item.logicalName}" {
  name        = "${dashName}"
  description = "Managed API Gateway group"${depStr}
}`);
          break;
        case 'alicloud_cs_managed_kubernetes':
          workloadBlocks.push(`resource "alicloud_cs_managed_kubernetes" "${item.logicalName}" {
  name                 = "${dashName}"
  cluster_spec         = "ack.pro.small"
  worker_vswitch_ids   = [${refs.vswExpr}]
  pod_vswitch_ids      = [${refs.vswExpr}]
  service_cidr         = "172.21.0.0/20"
  slb_internet_enabled = false${depStr}
}`);
          break;
        case 'alicloud_instance': {
          const instanceType = item.specs?.machineType || 'ecs.g7.large';
          const kms = getConnectedItems(item.cellId, ['alicloud_kms_key'])[0];
          const kmsAttr = kms
            ? `\n  kms_key_id            = alicloud_kms_key.${kms.logicalName}.id`
            : '';
          workloadBlocks.push(`resource "alicloud_instance" "${item.logicalName}" {
  instance_name         = "${dashName}"
  instance_type         = "${instanceType}"
  image_id              = "ubuntu_22_04_x64_20G_alibase_20240508.vhd"
  vswitch_id            = ${refs.vswExpr}
  security_groups       = [${refs.sgExpr}]
  system_disk_category  = "cloud_essd"
  system_disk_encrypted = true${kmsAttr}${depStr}
}`);
          break;
        }
        case 'alicloud_fc_service':
          workloadBlocks.push(`resource "alicloud_fc_service" "${item.logicalName}" {
  name        = "${dashName}"
  description = "Serverless Function Compute service"${depStr}
}`);
          break;
        case 'alicloud_db_instance': {
          const isMysql = item.specs?.dbEngine === 'MYSQL';
          const engine = isMysql ? 'MySQL' : 'PostgreSQL';
          const engineVersion = isMysql
            ? item.specs?.dbVersion === 'MYSQL_5_7'
              ? '5.7'
              : '8.0'
            : '16.0';
          const instType =
            item.specs?.machineType || (isMysql ? 'mysql.n2.medium.1' : 'pg.n2.2c.1m');
          dataBlocks.push(`resource "alicloud_db_instance" "${item.logicalName}" {
  engine           = "${engine}"
  engine_version   = "${engineVersion}"
  instance_type    = "${instType}"
  instance_storage = 40
  vswitch_id       = ${refs.vswExpr}
  security_ips     = ["${config.defaultVpcCidr}"]${depStr}
}`);
          outputs.push(`output "${item.logicalName}_conn" {\n  value = alicloud_db_instance.${item.logicalName}.connection_string\n}`);
          break;
        }
        case 'alicloud_polardb_cluster':
          dataBlocks.push(`resource "alicloud_polardb_cluster" "${item.logicalName}" {
  db_type       = "MySQL"
  db_version    = "8.0"
  db_node_class = "polar.mysql.x4.medium"
  pay_type      = "PostPaid"
  vswitch_id    = ${refs.vswExpr}
  security_ips  = ["${config.defaultVpcCidr}"]${depStr}
}`);
          break;
        case 'alicloud_kvstore_instance':
          dataBlocks.push(`resource "alicloud_kvstore_instance" "${item.logicalName}" {
  db_instance_name = "${dashName}"
  instance_type    = "Redis"
  engine_version   = "7.0"
  instance_class   = "redis.master.small.default"
  vswitch_id       = ${refs.vswExpr}${depStr}
}`);
          break;
        case 'alicloud_oss_bucket': {
          const kms = getConnectedItems(item.cellId, ['alicloud_kms_key'])[0];
          const encBlock = kms
            ? `  server_side_encryption_rule {
    sse_algorithm     = "KMS"
    kms_master_key_id = alicloud_kms_key.${kms.logicalName}.id
  }`
            : `  server_side_encryption_rule {
    sse_algorithm = "AES256"
  }`;
          dataBlocks.push(`resource "alicloud_oss_bucket" "${item.logicalName}" {
  bucket = "${dashName}-\${var.environment}"
  acl    = "private"

${encBlock}${depStr}
}`);
          break;
        }
        case 'alicloud_nas_file_system':
          dataBlocks.push(`resource "alicloud_nas_file_system" "${item.logicalName}" {
  protocol_type = "NFS"
  storage_type  = "Performance"
  description   = "${dashName}"${depStr}
}`);
          break;
        case 'alicloud_cr_ee_instance':
          dataBlocks.push(`resource "alicloud_cr_ee_instance" "${item.logicalName}" {
  payment_type  = "Subscription"
  period        = 1
  instance_type = "Basic"
  instance_name = "${dashName}"${depStr}
}`);
          break;
        case 'alicloud_rocketmq_instance':
          dataBlocks.push(`resource "alicloud_rocketmq_instance" "${item.logicalName}" {
  instance_name = "${dashName}"${depStr}
}`);
          break;
      }
    }
  }

  if (networkBlocks.length > 0) {
    files['network.tf'] = `${networkBlocks.join('\n\n')}\n`;
  }
  if (workloadBlocks.length > 0) {
    files['workloads.tf'] = `${workloadBlocks.join('\n\n')}\n`;
  }
  if (dataBlocks.length > 0) {
    files['data_storage.tf'] = `${dataBlocks.join('\n\n')}\n`;
  }
  if (outputs.length > 0) {
    files['outputs.tf'] = `${outputs.join('\n\n')}\n`;
  }

  const cloudTag = hasAli && !hasGcp ? 'alicloud' : hasGcp && hasAli ? 'multicloud' : 'gcp';
  return {
    files,
    rootDirectory: '.',
    archiveFilename: `${slug}-${cloudTag}-${config.environment}-from-drawio.zip`,
  };
}

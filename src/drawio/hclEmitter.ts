import { VirtualFileMap } from '../engine/types';
import { sanitizeIdentifier } from './catalog';
import {
  DrawioConvertConfig,
  DrawioDiagramPage,
  MappedDrawioItem,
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

function deriveChildCidr(vpcCidr: string, subnetIndex: number): string {
  const parts = vpcCidr.split('/')[0].split('.');
  const a = parts[0] || '10';
  const b = parts[1] || '20';
  const third = 10 + subnetIndex * 10;
  return `${a}.${b}.${third}.0/24`;
}

function buildDependsOnMap(
  page: DrawioDiagramPage,
  activeById: Map<string, MappedDrawioItem>,
  alreadyReferencedPairs: Set<string>,
): Map<string, string[]> {
  // Build cycle-safe depends_on additions from diagram arrows
  const deps = new Map<string, Set<string>>();
  const reachable = (from: string, target: string, visited = new Set<string>()): boolean => {
    if (from === target) return true;
    if (visited.has(from)) return false;
    visited.add(from);
    for (const next of deps.get(from) ?? []) {
      if (reachable(next, target, visited)) return true;
    }
    return false;
  };

  for (const edge of page.edges) {
    const src = activeById.get(edge.sourceId);
    const tgt = activeById.get(edge.targetId);
    if (!src || !tgt || src.cellId === tgt.cellId) continue;

    // Skip trivial container containment links or already referenced pairs
    if (src.parentCellId === tgt.cellId || tgt.parentCellId === src.cellId) continue;
    const tgtAddr = getResourceAddress(tgt);
    if (!tgtAddr) continue;

    if (alreadyReferencedPairs.has(`${src.cellId}->${tgt.cellId}`)) continue;
    if (alreadyReferencedPairs.has(`${tgt.cellId}->${src.cellId}`)) continue;

    // Prevent cycles before adding edge src -> tgt
    if (reachable(tgt.cellId, src.cellId)) continue;

    const set = deps.get(src.cellId) ?? new Set<string>();
    set.add(tgtAddr);
    deps.set(src.cellId, set);
  }

  const out = new Map<string, string[]>();
  for (const [k, s] of deps.entries()) {
    out.set(k, Array.from(s));
  }
  return out;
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
        ['google_compute_instance', 'google_container_cluster'].includes(m.targetType),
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
  const resolveGcpRefs = (item: MappedDrawioItem): { vpcExpr: string; subnetExpr: string; vpcItem?: MappedDrawioItem; subnetItem?: MappedDrawioItem } => {
    let subnetItem: MappedDrawioItem | undefined;
    let vpcItem: MappedDrawioItem | undefined;

    if (item.parentCellId) {
      const p1 = activeById.get(item.parentCellId);
      if (p1?.targetType === 'google_compute_subnetwork') {
        subnetItem = p1;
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

    return { vpcExpr, subnetExpr, vpcItem, subnetItem };
  };

  const resolveAliRefs = (item: MappedDrawioItem): { vpcExpr: string; vswExpr: string; sgExpr: string; vpcItem?: MappedDrawioItem; vswItem?: MappedDrawioItem } => {
    let vswItem: MappedDrawioItem | undefined;
    let vpcItem: MappedDrawioItem | undefined;

    if (item.parentCellId) {
      const p1 = activeById.get(item.parentCellId);
      if (p1?.targetType === 'alicloud_vswitch') {
        vswItem = p1;
        if (p1.parentCellId) {
          const p2 = activeById.get(p1.parentCellId);
          if (p2?.targetType === 'alicloud_vpc') vpcItem = p2;
        }
      } else if (p1?.targetType === 'alicloud_vpc') {
        vpcItem = p1;
      }
    }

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
    const sgExpr = aliSgs[0]
      ? `alicloud_security_group.${aliSgs[0].logicalName}.id`
      : 'alicloud_security_group.internal.id';

    return { vpcExpr, vswExpr, sgExpr, vpcItem, vswItem };
  };

  // Record implicit attribute links so we don't duplicate them inside depends_on
  const referencedPairs = new Set<string>();
  for (const item of activeItems) {
    if (item.provider === 'gcp') {
      const refs = resolveGcpRefs(item);
      if (refs.vpcItem) referencedPairs.add(`${item.cellId}->${refs.vpcItem.cellId}`);
      if (refs.subnetItem) referencedPairs.add(`${item.cellId}->${refs.subnetItem.cellId}`);
    } else if (item.provider === 'alicloud') {
      const refs = resolveAliRefs(item);
      if (refs.vpcItem) referencedPairs.add(`${item.cellId}->${refs.vpcItem.cellId}`);
      if (refs.vswItem) referencedPairs.add(`${item.cellId}->${refs.vswItem.cellId}`);
      if (aliSgs[0]) referencedPairs.add(`${item.cellId}->${aliSgs[0].cellId}`);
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
    networkBlocks.push(`resource "google_compute_subnetwork" "main" {
  name                     = "${slug}-${config.environment}-main-subnet"
  ip_cidr_range            = "${deriveChildCidr(config.defaultVpcCidr, 0)}"
  region                   = var.gcp_region
  network                  = ${gcpVpcs[0] ? `google_compute_network.${gcpVpcs[0].logicalName}.id` : 'google_compute_network.main.id'}
  private_ip_google_access = true

  secondary_ip_range {
    range_name    = "pods"
    ip_cidr_range = "10.96.0.0/16"
  }

  secondary_ip_range {
    range_name    = "services"
    ip_cidr_range = "10.97.0.0/20"
  }
}`);
  }

  let gcpSubIdx = 0;
  for (const item of gcpVpcs) {
    networkBlocks.push(`resource "google_compute_network" "${item.logicalName}" {
  name                    = "${slug}-${item.logicalName.replace(/_/g, '-')}"
  auto_create_subnetworks = false
  routing_mode            = "REGIONAL"${renderDependsOnAttr(dependsOnMap.get(item.cellId))}
}`);
  }

  for (const item of gcpSubnets) {
    const refs = resolveGcpRefs(item);
    const cidr = item.cidr || deriveChildCidr(config.defaultVpcCidr, gcpSubIdx++);
    networkBlocks.push(`resource "google_compute_subnetwork" "${item.logicalName}" {
  name                     = "${slug}-${item.logicalName.replace(/_/g, '-')}"
  ip_cidr_range            = "${cidr}"
  region                   = var.gcp_region
  network                  = ${refs.vpcExpr}
  private_ip_google_access = true

  secondary_ip_range {
    range_name    = "pods"
    ip_cidr_range = "10.9${6 + (gcpSubIdx % 3)}.0.0/16"
  }

  secondary_ip_range {
    range_name    = "services"
    ip_cidr_range = "10.10${gcpSubIdx % 5}.0.0/20"
  }${renderDependsOnAttr(dependsOnMap.get(item.cellId))}
}`);
  }

  if (autoAliVpc) {
    networkBlocks.push(`resource "alicloud_vpc" "main" {
  vpc_name   = "${slug}-${config.environment}-vpc"
  cidr_block = "${config.defaultVpcCidr}"
}`);
  }
  if (autoAliVswitch) {
    networkBlocks.push(`resource "alicloud_vswitch" "main" {
  vswitch_name = "${slug}-${config.environment}-main-vsw"
  vpc_id       = ${aliVpcs[0] ? `alicloud_vpc.${aliVpcs[0].logicalName}.id` : 'alicloud_vpc.main.id'}
  cidr_block   = "${deriveChildCidr(config.defaultVpcCidr, 0)}"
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
    const cidr = item.cidr || deriveChildCidr(config.defaultVpcCidr, aliVswIdx);
    const zoneLetter = aliVswIdx % 2 === 0 ? 'a' : 'b';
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
    const ref = gcpVpcs[0] ? `google_compute_network.${gcpVpcs[0].logicalName}.id` : 'google_compute_network.main.id';
    outputs.push(`output "gcp_vpc_id" {\n  value = ${ref}\n}`);
  }
  if (aliVpcs[0] || autoAliVpc) {
    const ref = aliVpcs[0] ? `alicloud_vpc.${aliVpcs[0].logicalName}.id` : 'alicloud_vpc.main.id';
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

    const depStr = renderDependsOnAttr(dependsOnMap.get(item.cellId));
    const dashName = `${slug}-${item.logicalName.replace(/_/g, '-')}`;

    if (item.provider === 'gcp') {
      const refs = resolveGcpRefs(item);
      switch (item.targetType) {
        case 'google_compute_router_nat':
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
  source_subnetwork_ip_ranges_to_nat = "ALL_SUBNETWORKS_ALL_IP_RANGES"${depStr}
}`);
          break;
        case 'google_compute_firewall':
          networkBlocks.push(`resource "google_compute_firewall" "${item.logicalName}" {
  name      = "${dashName}"
  network   = ${refs.vpcExpr}
  direction = "INGRESS"

  allow {
    protocol = "tcp"
    ports    = ["22", "443"]
  }

  source_ranges = ["35.235.240.0/20"]${depStr}
}`);
          break;
        case 'google_compute_security_policy':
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
        case 'google_vpc_access_connector':
          networkBlocks.push(`resource "google_vpc_access_connector" "${item.logicalName}" {
  name          = "${dashName.slice(0, 25)}"
  region        = var.gcp_region
  network       = ${refs.vpcExpr}
  ip_cidr_range = "10.8.0.0/28"${depStr}
}`);
          break;
        case 'google_compute_ha_vpn_gateway':
          networkBlocks.push(`resource "google_compute_ha_vpn_gateway" "${item.logicalName}" {
  name    = "${dashName}"
  region  = var.gcp_region
  network = ${refs.vpcExpr}${depStr}
}`);
          break;
        case 'google_kms_crypto_key':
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
        case 'google_secret_manager_secret':
          dataBlocks.push(`resource "google_secret_manager_secret" "${item.logicalName}" {
  secret_id = "${dashName}"
  replication {
    auto {}
  }${depStr}
}`);
          break;
        case 'google_service_account':
          dataBlocks.push(`resource "google_service_account" "${item.logicalName}" {
  account_id   = "${sanitizeIdentifier(item.logicalName, 'runtime').replace(/_/g, '-').slice(0, 28)}"
  display_name = "${item.originalLabel.replace(/"/g, "'")}"${depStr}
}`);
          break;
        case 'google_compute_global_forwarding_rule':
          workloadBlocks.push(`resource "google_compute_global_forwarding_rule" "${item.logicalName}" {
  name                  = "${dashName}"
  load_balancing_scheme = "EXTERNAL_MANAGED"
  port_range            = "443"${depStr}
}`);
          break;
        case 'google_container_cluster':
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
  }${depStr}
}`);
          outputs.push(`output "${item.logicalName}_endpoint" {\n  value = google_container_cluster.${item.logicalName}.endpoint\n}`);
          break;
        case 'google_compute_instance':
          workloadBlocks.push(`resource "google_compute_instance" "${item.logicalName}" {
  name         = "${dashName}"
  machine_type = "e2-standard-2"
  zone         = "\${var.gcp_region}-a"

  boot_disk {
    initialize_params {
      image = "debian-cloud/debian-12"
    }
  }

  network_interface {
    network    = ${refs.vpcExpr}
    subnetwork = ${refs.subnetExpr}
  }${depStr}
}`);
          break;
        case 'google_cloud_run_v2_service':
          workloadBlocks.push(`resource "google_cloud_run_v2_service" "${item.logicalName}" {
  name     = "${dashName}"
  location = var.gcp_region
  ingress  = "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER"

  template {
    containers {
      image = "us-docker.pkg.dev/cloudrun/container/hello"
    }
  }${depStr}
}`);
          outputs.push(`output "${item.logicalName}_uri" {\n  value = google_cloud_run_v2_service.${item.logicalName}.uri\n}`);
          break;
        case 'google_cloudfunctions2_function':
          workloadBlocks.push(`resource "google_cloudfunctions2_function" "${item.logicalName}" {
  name     = "${dashName}"
  location = var.gcp_region

  service_config {
    max_instance_count    = 3
    available_memory      = "256M"
    ingress_settings      = "ALLOW_INTERNAL_AND_GCLB"
  }${depStr}
}`);
          break;
        case 'google_sql_database_instance':
          dataBlocks.push(`resource "google_sql_database_instance" "${item.logicalName}" {
  name                = "${dashName}"
  database_version    = "POSTGRES_16"
  region              = var.gcp_region
  deletion_protection = false

  settings {
    tier = "db-custom-2-7680"
    ip_configuration {
      ipv4_enabled    = false
      private_network = ${refs.vpcExpr}
    }
  }${depStr}
}`);
          outputs.push(`output "${item.logicalName}_private_ip" {\n  value = google_sql_database_instance.${item.logicalName}.private_ip_address\n}`);
          break;
        case 'google_redis_instance':
          dataBlocks.push(`resource "google_redis_instance" "${item.logicalName}" {
  name               = "${dashName}"
  tier               = "STANDARD_HA"
  memory_size_gb     = 2
  region             = var.gcp_region
  authorized_network = ${refs.vpcExpr}
  connect_mode       = "PRIVATE_SERVICE_ACCESS"${depStr}
}`);
          break;
        case 'google_bigquery_dataset':
          dataBlocks.push(`resource "google_bigquery_dataset" "${item.logicalName}" {
  dataset_id = "${sanitizeIdentifier(item.logicalName, 'dataset')}"
  location   = var.gcp_region${depStr}
}`);
          break;
        case 'google_spanner_instance':
          dataBlocks.push(`resource "google_spanner_instance" "${item.logicalName}" {
  name         = "${dashName}"
  config       = "regional-\${var.gcp_region}"
  display_name = "${item.originalLabel.replace(/"/g, "'")}"
  num_nodes    = 1${depStr}
}`);
          break;
        case 'google_storage_bucket':
          dataBlocks.push(`resource "google_storage_bucket" "${item.logicalName}" {
  name                        = "${dashName}-\${var.environment}"
  location                    = var.gcp_region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"${depStr}
}`);
          outputs.push(`output "${item.logicalName}_url" {\n  value = google_storage_bucket.${item.logicalName}.url\n}`);
          break;
        case 'google_pubsub_topic':
          dataBlocks.push(`resource "google_pubsub_topic" "${item.logicalName}" {
  name = "${dashName}"${depStr}
}`);
          break;
      }
    } else if (item.provider === 'alicloud') {
      const refs = resolveAliRefs(item);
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
        case 'alicloud_security_group':
          networkBlocks.push(`resource "alicloud_security_group" "${item.logicalName}" {
  security_group_name = "${dashName}"
  vpc_id              = ${refs.vpcExpr}${depStr}
}

resource "alicloud_security_group_rule" "${item.logicalName}_https" {
  type              = "ingress"
  ip_protocol       = "tcp"
  policy            = "accept"
  port_range        = "443/443"
  priority          = 1
  security_group_id = alicloud_security_group.${item.logicalName}.id
  cidr_ip           = "${config.defaultVpcCidr}"
}`);
          break;
        case 'alicloud_cen_instance':
          networkBlocks.push(`resource "alicloud_cen_instance" "${item.logicalName}" {
  cen_instance_name = "${dashName}"${depStr}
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
        case 'alicloud_alb_load_balancer':
          workloadBlocks.push(`resource "alicloud_alb_load_balancer" "${item.logicalName}" {
  load_balancer_name    = "${dashName}"
  vpc_id                = ${refs.vpcExpr}
  address_type          = "Internet"
  address_ip_version    = "IPv4"
  load_balancer_edition = "Standard"

  zone_mappings {
    vswitch_id = ${refs.vswExpr}
    zone_id    = "\${var.alicloud_region}a"
  }${depStr}
}`);
          outputs.push(`output "${item.logicalName}_dns" {\n  value = alicloud_alb_load_balancer.${item.logicalName}.dns_name\n}`);
          break;
        case 'alicloud_slb_load_balancer':
          workloadBlocks.push(`resource "alicloud_slb_load_balancer" "${item.logicalName}" {
  load_balancer_name = "${dashName}"
  address_type       = "internet"
  load_balancer_spec = "slb.s2.small"
  vswitch_id         = ${refs.vswExpr}${depStr}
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
        case 'alicloud_instance':
          workloadBlocks.push(`resource "alicloud_instance" "${item.logicalName}" {
  instance_name         = "${dashName}"
  instance_type         = "ecs.g7.large"
  image_id              = "ubuntu_22_04_x64_20G_alibase_20240508.vhd"
  vswitch_id            = ${refs.vswExpr}
  security_groups       = [${refs.sgExpr}]
  system_disk_category  = "cloud_essd"
  system_disk_encrypted = true${depStr}
}`);
          break;
        case 'alicloud_fc_service':
          workloadBlocks.push(`resource "alicloud_fc_service" "${item.logicalName}" {
  name        = "${dashName}"
  description = "Serverless Function Compute service"${depStr}
}`);
          break;
        case 'alicloud_db_instance':
          dataBlocks.push(`resource "alicloud_db_instance" "${item.logicalName}" {
  engine           = "PostgreSQL"
  engine_version   = "16.0"
  instance_type    = "pg.n2.2c.1m"
  instance_storage = 40
  vswitch_id       = ${refs.vswExpr}
  security_ips     = ["${config.defaultVpcCidr}"]${depStr}
}`);
          outputs.push(`output "${item.logicalName}_conn" {\n  value = alicloud_db_instance.${item.logicalName}.connection_string\n}`);
          break;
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
        case 'alicloud_oss_bucket':
          dataBlocks.push(`resource "alicloud_oss_bucket" "${item.logicalName}" {
  bucket = "${dashName}-\${var.environment}"
  acl    = "private"

  server_side_encryption_rule {
    sse_algorithm = "AES256"
  }${depStr}
}`);
          break;
        case 'alicloud_nas_file_system':
          dataBlocks.push(`resource "alicloud_nas_file_system" "${item.logicalName}" {
  protocol_type = "NFS"
  storage_type  = "Performance"
  description   = "${dashName}"${depStr}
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

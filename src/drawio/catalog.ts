import { ServiceCategory } from '../engine/types';
import {
  DrawioCloud,
  DrawioDiagramPage,
  DrawioVertex,
  ExtractedResourceSpecs,
  MappedDrawioItem,
  MappingConfidence,
  TerraformTargetType,
} from './types';

export interface TargetCatalogEntry {
  type: Exclude<TerraformTargetType, 'skip'>;
  provider: DrawioCloud;
  category: ServiceCategory;
  label: string;
  isVpc?: boolean;
  isSubnet?: boolean;
}

export const TERRAFORM_TARGET_CATALOG: TargetCatalogEntry[] = [
  // GCP
  { type: 'google_compute_network', provider: 'gcp', category: 'network', label: 'GCP VPC Network (google_compute_network)', isVpc: true },
  { type: 'google_compute_subnetwork', provider: 'gcp', category: 'network', label: 'GCP Subnetwork (google_compute_subnetwork)', isSubnet: true },
  { type: 'google_compute_router_nat', provider: 'gcp', category: 'network', label: 'Cloud NAT & Router (google_compute_router_nat)' },
  { type: 'google_vpc_access_connector', provider: 'gcp', category: 'network', label: 'Serverless VPC Connector (google_vpc_access_connector)' },
  { type: 'google_compute_ha_vpn_gateway', provider: 'gcp', category: 'network', label: 'HA Cloud VPN Gateway (google_compute_ha_vpn_gateway)' },
  { type: 'google_dns_managed_zone', provider: 'gcp', category: 'network', label: 'Cloud DNS Zone (google_dns_managed_zone)' },
  { type: 'google_compute_firewall', provider: 'gcp', category: 'security', label: 'VPC Firewall Rule (google_compute_firewall)' },
  { type: 'google_compute_security_policy', provider: 'gcp', category: 'security', label: 'Cloud Armor WAF (google_compute_security_policy)' },
  { type: 'google_kms_crypto_key', provider: 'gcp', category: 'security', label: 'Cloud KMS Key (google_kms_crypto_key)' },
  { type: 'google_secret_manager_secret', provider: 'gcp', category: 'security', label: 'Secret Manager (google_secret_manager_secret)' },
  { type: 'google_service_account', provider: 'gcp', category: 'security', label: 'Service Account (google_service_account)' },
  { type: 'google_compute_global_forwarding_rule', provider: 'gcp', category: 'loadbalancer', label: 'Cloud Load Balancer (google_compute_global_forwarding_rule)' },
  { type: 'google_api_gateway_api', provider: 'gcp', category: 'loadbalancer', label: 'API Gateway (google_api_gateway_api)' },
  { type: 'google_container_cluster', provider: 'gcp', category: 'kubernetes', label: 'GKE Cluster (google_container_cluster)' },
  { type: 'google_compute_instance', provider: 'gcp', category: 'compute', label: 'Compute Engine VM (google_compute_instance)' },
  { type: 'google_cloud_run_v2_service', provider: 'gcp', category: 'serverless', label: 'Cloud Run v2 (google_cloud_run_v2_service)' },
  { type: 'google_cloudfunctions2_function', provider: 'gcp', category: 'serverless', label: 'Cloud Functions v2 (google_cloudfunctions2_function)' },
  { type: 'google_sql_database_instance', provider: 'gcp', category: 'database', label: 'Cloud SQL (google_sql_database_instance)' },
  { type: 'google_redis_instance', provider: 'gcp', category: 'database', label: 'Memorystore Redis (google_redis_instance)' },
  { type: 'google_bigquery_dataset', provider: 'gcp', category: 'database', label: 'BigQuery Dataset (google_bigquery_dataset)' },
  { type: 'google_spanner_instance', provider: 'gcp', category: 'database', label: 'Cloud Spanner (google_spanner_instance)' },
  { type: 'google_storage_bucket', provider: 'gcp', category: 'storage', label: 'Cloud Storage Bucket (google_storage_bucket)' },
  { type: 'google_artifact_registry_repository', provider: 'gcp', category: 'storage', label: 'Artifact Registry (google_artifact_registry_repository)' },
  { type: 'google_pubsub_topic', provider: 'gcp', category: 'integration', label: 'Pub/Sub Topic (google_pubsub_topic)' },

  // Alibaba Cloud
  { type: 'alicloud_vpc', provider: 'alicloud', category: 'network', label: 'Alibaba VPC (alicloud_vpc)', isVpc: true },
  { type: 'alicloud_vswitch', provider: 'alicloud', category: 'network', label: 'Alibaba VSwitch (alicloud_vswitch)', isSubnet: true },
  { type: 'alicloud_nat_gateway', provider: 'alicloud', category: 'network', label: 'NAT Gateway + EIP (alicloud_nat_gateway)' },
  { type: 'alicloud_cen_instance', provider: 'alicloud', category: 'network', label: 'Cloud Enterprise Network (alicloud_cen_instance)' },
  { type: 'alicloud_pvtz_zone', provider: 'alicloud', category: 'network', label: 'PrivateZone DNS (alicloud_pvtz_zone)' },
  { type: 'alicloud_security_group', provider: 'alicloud', category: 'security', label: 'Security Group (alicloud_security_group)' },
  { type: 'alicloud_wafv3_instance', provider: 'alicloud', category: 'security', label: 'Alibaba Cloud WAF (alicloud_wafv3_instance)' },
  { type: 'alicloud_kms_key', provider: 'alicloud', category: 'security', label: 'Alibaba KMS Key (alicloud_kms_key)' },
  { type: 'alicloud_alb_load_balancer', provider: 'alicloud', category: 'loadbalancer', label: 'Application Load Balancer (alicloud_alb_load_balancer)' },
  { type: 'alicloud_slb_load_balancer', provider: 'alicloud', category: 'loadbalancer', label: 'Server Load Balancer (alicloud_slb_load_balancer)' },
  { type: 'alicloud_api_gateway_group', provider: 'alicloud', category: 'loadbalancer', label: 'API Gateway Group (alicloud_api_gateway_group)' },
  { type: 'alicloud_cs_managed_kubernetes', provider: 'alicloud', category: 'kubernetes', label: 'ACK Kubernetes Cluster (alicloud_cs_managed_kubernetes)' },
  { type: 'alicloud_instance', provider: 'alicloud', category: 'compute', label: 'ECS Instance (alicloud_instance)' },
  { type: 'alicloud_fc_service', provider: 'alicloud', category: 'serverless', label: 'Function Compute (alicloud_fc_service)' },
  { type: 'alicloud_db_instance', provider: 'alicloud', category: 'database', label: 'ApsaraDB RDS (alicloud_db_instance)' },
  { type: 'alicloud_polardb_cluster', provider: 'alicloud', category: 'database', label: 'PolarDB Cluster (alicloud_polardb_cluster)' },
  { type: 'alicloud_kvstore_instance', provider: 'alicloud', category: 'database', label: 'Tair / Redis KVStore (alicloud_kvstore_instance)' },
  { type: 'alicloud_oss_bucket', provider: 'alicloud', category: 'storage', label: 'OSS Bucket (alicloud_oss_bucket)' },
  { type: 'alicloud_nas_file_system', provider: 'alicloud', category: 'storage', label: 'NAS File Storage (alicloud_nas_file_system)' },
  { type: 'alicloud_cr_ee_instance', provider: 'alicloud', category: 'storage', label: 'Container Registry (alicloud_cr_ee_instance)' },
  { type: 'alicloud_rocketmq_instance', provider: 'alicloud', category: 'integration', label: 'RocketMQ Instance (alicloud_rocketmq_instance)' },
];

export const CATALOG_BY_TYPE = new Map(
  TERRAFORM_TARGET_CATALOG.map((entry) => [entry.type, entry]),
);

const CIDR_REGEX = /\b(\d{1,3}(?:\.\d{1,3}){3}\/\d{1,2})\b/;
const GCP_REGION_REGEX = /\b((?:asia|us|europe|australia|northamerica|southamerica)-[a-z]+\d)\b/i;
const ALI_REGION_REGEX = /\b((?:ap|cn|eu|us|me)-[a-z]+-\d)\b/i;

const GCP_STENCIL_RULES: Array<[RegExp, Exclude<TerraformTargetType, 'skip'>]> = [
  [/kubernetes_engine|container_engine|\bgke\b/i, 'google_container_cluster'],
  [/cloud_sql|cloudsql/i, 'google_sql_database_instance'],
  [/cloud_run/i, 'google_cloud_run_v2_service'],
  [/cloud_functions/i, 'google_cloudfunctions2_function'],
  [/artifact_registry|container_registry|\bgcr\b/i, 'google_artifact_registry_repository'],
  [/cloud_dns|\bdns\b/i, 'google_dns_managed_zone'],
  [/api_gateway|apigateway|cloud_endpoints/i, 'google_api_gateway_api'],
  [/cloud_storage|gcs/i, 'google_storage_bucket'],
  [/cloud_armor|armor/i, 'google_compute_security_policy'],
  [/cloud_nat|router_and_nat|cloud_router/i, 'google_compute_router_nat'],
  [/cloud_vpn|vpn_gateway/i, 'google_compute_ha_vpn_gateway'],
  [/vpc_access|serverless_vpc/i, 'google_vpc_access_connector'],
  [/load_balancing|cloud_load_balancing/i, 'google_compute_global_forwarding_rule'],
  [/memorystore|redis/i, 'google_redis_instance'],
  [/bigquery/i, 'google_bigquery_dataset'],
  [/spanner/i, 'google_spanner_instance'],
  [/pubsub|pub_sub/i, 'google_pubsub_topic'],
  [/key_management|\bkms\b/i, 'google_kms_crypto_key'],
  [/secret_manager/i, 'google_secret_manager_secret'],
  [/identity_and_access|service_account|\biam\b/i, 'google_service_account'],
  [/cloud_firewall|firewall/i, 'google_compute_firewall'],
  [/virtual_private_cloud|\bvpc\b/i, 'google_compute_network'],
  [/subnetwork|subnet/i, 'google_compute_subnetwork'],
  [/compute_engine/i, 'google_compute_instance'],
];

const ALICLOUD_STENCIL_RULES: Array<[RegExp, Exclude<TerraformTargetType, 'skip'>]> = [
  [/container_service|\back\b|kubernetes/i, 'alicloud_cs_managed_kubernetes'],
  [/apsaradb|\brds\b/i, 'alicloud_db_instance'],
  [/polardb/i, 'alicloud_polardb_cluster'],
  [/kvstore|tair|redis/i, 'alicloud_kvstore_instance'],
  [/container_registry|\bacr\b/i, 'alicloud_cr_ee_instance'],
  [/privatezone|\bpvtz\b|\bdns\b/i, 'alicloud_pvtz_zone'],
  [/api_gateway|apigateway/i, 'alicloud_api_gateway_group'],
  [/object_storage|\boss\b/i, 'alicloud_oss_bucket'],
  [/\bnas\b|file_storage/i, 'alicloud_nas_file_system'],
  [/function_compute|\bfc\b/i, 'alicloud_fc_service'],
  [/\balb\b|application_load_balancer/i, 'alicloud_alb_load_balancer'],
  [/\bslb\b|server_load_balancer|load_balancer/i, 'alicloud_slb_load_balancer'],
  [/nat_gateway/i, 'alicloud_nat_gateway'],
  [/cloud_enterprise_network|\bcen\b/i, 'alicloud_cen_instance'],
  [/\bwaf\b|web_application_firewall/i, 'alicloud_wafv3_instance'],
  [/\bkms\b|key_management/i, 'alicloud_kms_key'],
  [/security_group/i, 'alicloud_security_group'],
  [/vswitch/i, 'alicloud_vswitch'],
  [/\bvpc\b|virtual_private_cloud/i, 'alicloud_vpc'],
  [/rocketmq/i, 'alicloud_rocketmq_instance'],
  [/\becs\b|elastic_compute/i, 'alicloud_instance'],
];

function extractCidr(text: string): string | undefined {
  const m = text.match(CIDR_REGEX);
  return m?.[1];
}

function getCidrPrefixLen(cidr: string | undefined): number | undefined {
  if (!cidr) return undefined;
  const parts = cidr.split('/');
  const n = Number(parts[1]);
  return Number.isFinite(n) ? n : undefined;
}

export function sanitizeIdentifier(raw: string, fallback: string): string {
  const withoutCidr = raw.replace(CIDR_REGEX, ' ').trim();
  const base = withoutCidr
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_');
  if (!base) return fallback;
  return /^[a-z]/.test(base) ? base : `res_${base}`;
}

export function deriveCleanLogicalName(
  rawLabel: string,
  targetType: TerraformTargetType,
  fallback: string,
): string {
  const lines = rawLabel
    .split('\n')
    .map((line) =>
      line
        .replace(/\((?:google|alicloud)_[a-z0-9_]+\)/gi, '')
        .replace(CIDR_REGEX, '')
        .trim(),
    )
    .filter((line) => Boolean(line) && !/^\d{1,3}(?:\.\d{1,3}){3}/.test(line));

  const primary = lines[0] || rawLabel;
  let candidate = sanitizeIdentifier(primary, '');

  // Strip redundant provider words if more specific words remain
  const stripped = candidate
    .replace(/^(?:google_cloud|alibaba_cloud|aliyun|gcp|alicloud)_+/, '')
    .replace(/_+(?:google_cloud|alibaba_cloud|aliyun|gcp|alicloud)$/, '');
  if (stripped.length >= 2) {
    candidate = stripped;
  }

  if (!candidate || candidate.length < 2) {
    const shortMap: Partial<Record<TerraformTargetType, string>> = {
      google_compute_network: 'vpc',
      google_compute_subnetwork: 'subnet',
      google_container_cluster: 'gke',
      google_sql_database_instance: 'sql',
      google_compute_instance: 'vm',
      alicloud_vpc: 'vpc',
      alicloud_vswitch: 'vswitch',
      alicloud_cs_managed_kubernetes: 'ack',
      alicloud_db_instance: 'rds',
      alicloud_instance: 'ecs',
    };
    candidate = shortMap[targetType] || fallback;
  }

  if (candidate.length > 32) {
    candidate = candidate.slice(0, 32).replace(/_+$/g, '');
  }
  return /^[a-z]/.test(candidate) ? candidate : `res_${candidate}`;
}

function detectExplicitCloudFromText(text: string, style: string): DrawioCloud | undefined {
  const s = style.toLowerCase();
  const t = text.toLowerCase();
  if (
    s.includes('gcp2') ||
    s.includes('pricon=') ||
    s.includes('img/lib/google') ||
    s.includes('img/lib/gcp2') ||
    s.includes('google') ||
    /\b(gcp|google cloud|gke|cloud sql|cloud run|cloud armor|cloud nat|cloud dns|gcs|bigquery|memorystore|pubsub|pub\/sub|spanner|compute engine|artifact registry)\b/.test(t)
  ) {
    return 'gcp';
  }
  if (
    s.includes('alibaba_cloud') ||
    s.includes('img/lib/alibaba') ||
    s.includes('aliyun') ||
    /\b(alibaba|alicloud|aliyun|vswitch|vsw|apsaradb|polardb|ack|ecs|oss|slb|alb|kvstore|tair|rocketmq|function compute|privatezone|pvtz)\b/.test(t)
  ) {
    return 'alicloud';
  }
  return undefined;
}

export function inferDominantCloud(page: DrawioDiagramPage, fallback: DrawioCloud = 'gcp'): DrawioCloud {
  let gcpScore = 0;
  let aliScore = 0;
  for (const v of page.vertices) {
    const hint = detectExplicitCloudFromText(v.label, v.style);
    if (hint === 'gcp') gcpScore++;
    else if (hint === 'alicloud') aliScore++;
  }
  if (aliScore > gcpScore) return 'alicloud';
  if (gcpScore > aliScore) return 'gcp';
  return fallback;
}

function isGcpStencilStyle(style: string): boolean {
  const s = style.toLowerCase();
  return (
    s.includes('gcp2') ||
    s.includes('pricon=') ||
    s.includes('img/lib/google') ||
    s.includes('img/lib/gcp2') ||
    s.includes('google')
  );
}

function isAlicloudStencilStyle(style: string): boolean {
  const s = style.toLowerCase();
  return (
    s.includes('alibaba_cloud') ||
    s.includes('img/lib/alibaba') ||
    s.includes('aliyun')
  );
}

function isSpecificLeafStencil(style: string): boolean {
  const s = style.toLowerCase();
  if (s.includes('swimlane') || s.includes('container=1')) return false;
  if (s.includes('pricon=')) {
    return !/pricon=[^;]*(?:vpc|virtual_private_cloud|kubernetes_engine|container_engine)/i.test(s);
  }
  if (s.includes('mxgraph.gcp2.') && !/mxgraph\.gcp2\.(?:virtual_private_cloud|vpc|kubernetes_engine)/i.test(s)) {
    return true;
  }
  if (s.includes('mxgraph.alibaba_cloud.') && !/mxgraph\.alibaba_cloud\.(?:vpc|vswitch|container_service)/i.test(s)) {
    return true;
  }
  return false;
}

function shouldSkipNonInfraShape(v: DrawioVertex): boolean {
  const s = v.style.toLowerCase();
  const l = v.label.toLowerCase().trim();
  if (v.metadata.terralensType === 'skip') return true;
  if (!l && !isGcpStencilStyle(s) && !isAlicloudStencilStyle(s)) {
    return true;
  }
  if (
    s.includes('umlactor') ||
    /^(users?|clients?|internet|public internet|end users?|browser|mobile app|customer|admin user|devops engineer)$/.test(l)
  ) {
    return true;
  }
  if (
    s.startsWith('text;') &&
    !CIDR_REGEX.test(l) &&
    !/vpc|subnet|vswitch|gke|ack|sql|rds|bucket|oss|ecs|vm|cloud run|redis|waf|nat/i.test(l)
  ) {
    return true;
  }
  return false;
}

function rectContainsCenter(
  outer: DrawioVertex,
  inner: DrawioVertex,
  tolerance = 6,
): boolean {
  if (outer.width <= 0 || outer.height <= 0) return false;
  const cx = inner.absX + inner.width / 2;
  const cy = inner.absY + inner.height / 2;
  return (
    cx >= outer.absX - tolerance &&
    cx <= outer.absX + outer.width + tolerance &&
    cy >= outer.absY - tolerance &&
    cy <= outer.absY + outer.height + tolerance
  );
}

function isContainerCandidateStyle(v: DrawioVertex): boolean {
  const s = v.style.toLowerCase();
  return (
    s.includes('swimlane') ||
    s.includes('container=1') ||
    s.includes('dashed=1') ||
    (v.width >= 180 && v.height >= 120)
  );
}

function computeEnclosingVertexIds(page: DrawioDiagramPage): Set<string> {
  const enclosingIds = new Set<string>();
  const nonTextVerts = page.vertices.filter((v) => !v.style.toLowerCase().startsWith('text;'));

  for (const v of nonTextVerts) {
    if (!isContainerCandidateStyle(v)) continue;
    const hasChild = nonTextVerts.some(
      (other) =>
        other.id !== v.id &&
        (other.parentCellId === v.id ||
          (rectContainsCenter(v, other) &&
            other.width * other.height < v.width * v.height * 0.92)),
    );
    if (hasChild) {
      enclosingIds.add(v.id);
    }
  }
  return enclosingIds;
}

function extractResourceSpecs(label: string, targetType: TerraformTargetType): ExtractedResourceSpecs | undefined {
  const specs: ExtractedResourceSpecs = {};
  const lower = label.toLowerCase();

  // Database Engine & Version
  if (/\bmysql\b/.test(lower)) {
    specs.dbEngine = 'MYSQL';
    specs.dbVersion = /\b5\.7\b/.test(lower) ? 'MYSQL_5_7' : 'MYSQL_8_0';
  } else if (/postgres|postgresql|\bpg\b/.test(lower)) {
    specs.dbEngine = 'POSTGRES';
    if (/\b14\b/.test(lower)) specs.dbVersion = 'POSTGRES_14';
    else if (/\b15\b/.test(lower)) specs.dbVersion = 'POSTGRES_15';
    else specs.dbVersion = 'POSTGRES_16';
  } else if (/sql\s*server|mssql/.test(lower)) {
    specs.dbEngine = 'SQLSERVER';
    specs.dbVersion = 'SQLSERVER_2022_STANDARD';
  } else if (/redis|kvstore|tair/.test(lower)) {
    specs.dbEngine = 'REDIS';
    specs.dbVersion = /\b6\./.test(lower) ? 'REDIS_6_X' : 'REDIS_7_0';
  }

  // Machine / Instance Type
  const gcpMach = label.match(/\b((?:e2|n1|n2|n2d|c2|c3|t2d|m1)-[a-z0-9-]+|db-[a-z0-9-]+)\b/i);
  const aliMach = label.match(/\b(ecs\.[a-z0-9.-]+|(?:pg|mysql|rds|polar)\.[a-z0-9.]+|redis\.[a-z0-9.]+)\b/i);
  if (gcpMach) specs.machineType = gcpMach[1].toLowerCase();
  else if (aliMach) specs.machineType = aliMach[1].toLowerCase();

  // Zone / Region hints
  const zoneFullMatch = label.match(/\b(?:asia|us|europe|ap|cn)-[a-z]+-\d+[-]?([abc])\b/i);
  const zoneWordMatch = label.match(/\b(?:availability\s+)?zone\s*[-:]?\s*([abc])\b/i);
  const z = (zoneFullMatch?.[1] ?? zoneWordMatch?.[1])?.toLowerCase();
  if (z === 'a' || z === 'b' || z === 'c') {
    specs.zoneSuffix = z;
  }

  const gcpReg = label.match(GCP_REGION_REGEX);
  const aliReg = label.match(ALI_REGION_REGEX);
  if (gcpReg) specs.regionHint = gcpReg[1].toLowerCase();
  else if (aliReg) specs.regionHint = aliReg[1].toLowerCase();

  // Ports for Firewall / Security Group
  if (targetType === 'google_compute_firewall' || targetType === 'alicloud_security_group') {
    const portMatches = Array.from(label.matchAll(/\b(22|80|443|3306|5432|6379|8080|8443|9090)\b/g)).map((m) => m[1]);
    if (portMatches.length > 0) {
      specs.ports = Array.from(new Set(portMatches));
    }
  }

  return Object.keys(specs).length > 0 ? specs : undefined;
}

function classifyVertex(
  v: DrawioVertex,
  defaultCloud: DrawioCloud,
  enclosesOtherVertices: boolean,
  hasOuterContainer: boolean,
): { targetType: TerraformTargetType; confidence: MappingConfidence; isContainerShape?: boolean } {
  // 1. Exact metadata round-trip attribute from TerraLens
  const metaType = v.metadata.terralensType as TerraformTargetType | undefined;
  if (metaType && (metaType === 'skip' || CATALOG_BY_TYPE.has(metaType))) {
    return {
      targetType: metaType,
      confidence: metaType === 'skip' ? 'skipped' : 'exact',
      isContainerShape: enclosesOtherVertices,
    };
  }

  if (shouldSkipNonInfraShape(v)) {
    return { targetType: 'skip', confidence: 'skipped', isContainerShape: enclosesOtherVertices };
  }

  const style = v.style.toLowerCase();
  const label = v.label.toLowerCase();
  const cidr = extractCidr(v.label);
  const prefixLen = getCidrPrefixLen(cidr);
  const cloudHint = detectExplicitCloudFromText(v.label, style) ?? defaultCloud;

  // Container-aware classification so grouping swimlanes/boxes never become fake VMs or DBs
  if (enclosesOtherVertices && !isSpecificLeafStencil(style)) {
    if (/\bvswitch\b|\bvsw\b/.test(label)) {
      return { targetType: 'alicloud_vswitch', confidence: 'keyword', isContainerShape: true };
    }
    if (/\bsubnetwork\b|\bsubnet\b|\bdmz\b/.test(label)) {
      return {
        targetType: cloudHint === 'alicloud' ? 'alicloud_vswitch' : 'google_compute_subnetwork',
        confidence: 'keyword',
        isContainerShape: true,
      };
    }
    if (/\bvpc\b|virtual private cloud|core network|hub network/.test(label)) {
      return {
        targetType: cloudHint === 'alicloud' ? 'alicloud_vpc' : 'google_compute_network',
        confidence: 'keyword',
        isContainerShape: true,
      };
    }
    if (/\bgke\b|kubernetes cluster|kubernetes engine|\back\b/.test(label)) {
      return {
        targetType: cloudHint === 'alicloud' ? 'alicloud_cs_managed_kubernetes' : 'google_container_cluster',
        confidence: 'keyword',
        isContainerShape: true,
      };
    }
    if (/security group/.test(label) && cloudHint === 'alicloud') {
      return { targetType: 'alicloud_security_group', confidence: 'keyword', isContainerShape: true };
    }
    if (prefixLen !== undefined && prefixLen >= 19 && hasOuterContainer) {
      return {
        targetType: cloudHint === 'alicloud' ? 'alicloud_vswitch' : 'google_compute_subnetwork',
        confidence: 'keyword',
        isContainerShape: true,
      };
    }
    if (prefixLen !== undefined && prefixLen <= 18) {
      return {
        targetType: cloudHint === 'alicloud' ? 'alicloud_vpc' : 'google_compute_network',
        confidence: 'keyword',
        isContainerShape: true,
      };
    }
    // Purely visual wrapper box (Cloud Project, Region, AZ, Layer/Tier, Folder)
    return { targetType: 'skip', confidence: 'skipped', isContainerShape: true };
  }

  // 2. Official Draw.io Stencil recognition (GCP & Alibaba Cloud)
  if (isGcpStencilStyle(style)) {
    for (const [rx, target] of GCP_STENCIL_RULES) {
      if (rx.test(style) || rx.test(label)) {
        return { targetType: target, confidence: 'stencil' };
      }
    }
  }
  if (isAlicloudStencilStyle(style)) {
    for (const [rx, target] of ALICLOUD_STENCIL_RULES) {
      if (rx.test(style) || rx.test(label)) {
        return { targetType: target, confidence: 'stencil' };
      }
    }
  }

  // 3. Explicit provider & service keyword recognition
  if (/\bvswitch\b|\bvsw\b/.test(label)) {
    return { targetType: 'alicloud_vswitch', confidence: 'keyword' };
  }
  if (/\bsubnetwork\b|\bsubnet\b/.test(label)) {
    return {
      targetType: cloudHint === 'alicloud' ? 'alicloud_vswitch' : 'google_compute_subnetwork',
      confidence: 'keyword',
    };
  }
  if (/\bvpc\b|virtual private cloud/.test(label)) {
    return {
      targetType: cloudHint === 'alicloud' ? 'alicloud_vpc' : 'google_compute_network',
      confidence: 'keyword',
    };
  }

  // Specific GCP keywords
  if (/\bgke\b|kubernetes engine/.test(label)) return { targetType: 'google_container_cluster', confidence: 'keyword' };
  if (/cloud sql/.test(label)) return { targetType: 'google_sql_database_instance', confidence: 'keyword' };
  if (/cloud run/.test(label)) return { targetType: 'google_cloud_run_v2_service', confidence: 'keyword' };
  if (/cloud function/.test(label)) return { targetType: 'google_cloudfunctions2_function', confidence: 'keyword' };
  if (/cloud armor/.test(label)) return { targetType: 'google_compute_security_policy', confidence: 'keyword' };
  if (/cloud nat|nat router/.test(label)) return { targetType: 'google_compute_router_nat', confidence: 'keyword' };
  if (/vpc.*connector/.test(label)) return { targetType: 'google_vpc_access_connector', confidence: 'keyword' };
  if (/cloud vpn|ha vpn/.test(label)) return { targetType: 'google_compute_ha_vpn_gateway', confidence: 'keyword' };
  if (/cloud storage|\bgcs\b/.test(label)) return { targetType: 'google_storage_bucket', confidence: 'keyword' };
  if (/memorystore/.test(label)) return { targetType: 'google_redis_instance', confidence: 'keyword' };
  if (/bigquery/.test(label)) return { targetType: 'google_bigquery_dataset', confidence: 'keyword' };
  if (/spanner/.test(label)) return { targetType: 'google_spanner_instance', confidence: 'keyword' };
  if (/pub\/?sub/.test(label)) return { targetType: 'google_pubsub_topic', confidence: 'keyword' };
  if (/secret manager/.test(label)) return { targetType: 'google_secret_manager_secret', confidence: 'keyword' };
  if (/service account/.test(label)) return { targetType: 'google_service_account', confidence: 'keyword' };
  if (/compute engine|\bgce\b/.test(label)) return { targetType: 'google_compute_instance', confidence: 'keyword' };

  // Specific Alibaba keywords
  if (/\back\b/.test(label)) return { targetType: 'alicloud_cs_managed_kubernetes', confidence: 'keyword' };
  if (/apsaradb|\brds\b/.test(label)) return { targetType: 'alicloud_db_instance', confidence: 'keyword' };
  if (/polardb/.test(label)) return { targetType: 'alicloud_polardb_cluster', confidence: 'keyword' };
  if (/kvstore|tair/.test(label)) return { targetType: 'alicloud_kvstore_instance', confidence: 'keyword' };
  if (/\boss\b/.test(label)) return { targetType: 'alicloud_oss_bucket', confidence: 'keyword' };
  if (/\bnas\b/.test(label)) return { targetType: 'alicloud_nas_file_system', confidence: 'keyword' };
  if (/function compute/.test(label)) return { targetType: 'alicloud_fc_service', confidence: 'keyword' };
  if (/\balb\b/.test(label)) return { targetType: 'alicloud_alb_load_balancer', confidence: 'keyword' };
  if (/\bslb\b/.test(label)) return { targetType: 'alicloud_slb_load_balancer', confidence: 'keyword' };
  if (/\bcen\b/.test(label)) return { targetType: 'alicloud_cen_instance', confidence: 'keyword' };
  if (/rocketmq/.test(label)) return { targetType: 'alicloud_rocketmq_instance', confidence: 'keyword' };
  if (/\becs\b/.test(label)) return { targetType: 'alicloud_instance', confidence: 'keyword' };

  // New architectural services (checked BEFORE generic VM fallback)
  if (/api\s*gateway|\bapigw\b|cloud\s*endpoints/.test(label)) {
    return {
      targetType: cloudHint === 'alicloud' ? 'alicloud_api_gateway_group' : 'google_api_gateway_api',
      confidence: 'keyword',
    };
  }
  if (/artifact\s*registry|container\s*registry|\bgcr\b|\bacr\b/.test(label)) {
    return {
      targetType: cloudHint === 'alicloud' ? 'alicloud_cr_ee_instance' : 'google_artifact_registry_repository',
      confidence: 'keyword',
    };
  }
  if (/cloud\s*dns|private\s*zone|\bpvtz\b|\bdns\b/.test(label)) {
    return {
      targetType: cloudHint === 'alicloud' ? 'alicloud_pvtz_zone' : 'google_dns_managed_zone',
      confidence: 'keyword',
    };
  }

  // Cloud-agnostic infrastructure keywords mapped to defaultCloud
  if (/kubernetes|k8s|cluster/.test(label)) {
    return {
      targetType: cloudHint === 'alicloud' ? 'alicloud_cs_managed_kubernetes' : 'google_container_cluster',
      confidence: 'keyword',
    };
  }
  if (/postgres|postgresql|mysql|mariadb|sql\s*server|mssql|database|\bdb\b|sql/.test(label)) {
    return {
      targetType: cloudHint === 'alicloud' ? 'alicloud_db_instance' : 'google_sql_database_instance',
      confidence: 'keyword',
    };
  }
  if (/redis|memcache|cache/.test(label)) {
    return {
      targetType: cloudHint === 'alicloud' ? 'alicloud_kvstore_instance' : 'google_redis_instance',
      confidence: 'keyword',
    };
  }
  if (/bucket|object storage|storage/.test(label)) {
    return {
      targetType: cloudHint === 'alicloud' ? 'alicloud_oss_bucket' : 'google_storage_bucket',
      confidence: 'keyword',
    };
  }
  if (/load balancer|https? lb|\blb\b|ingress/.test(label)) {
    return {
      targetType: cloudHint === 'alicloud' ? 'alicloud_alb_load_balancer' : 'google_compute_global_forwarding_rule',
      confidence: 'keyword',
    };
  }
  if (/serverless|container app|function/.test(label)) {
    return {
      targetType: cloudHint === 'alicloud' ? 'alicloud_fc_service' : 'google_cloud_run_v2_service',
      confidence: 'keyword',
    };
  }
  if (/nat gateway|\bnat\b/.test(label)) {
    return {
      targetType: cloudHint === 'alicloud' ? 'alicloud_nat_gateway' : 'google_compute_router_nat',
      confidence: 'keyword',
    };
  }
  if (/security group/.test(label)) {
    return {
      targetType: cloudHint === 'alicloud' ? 'alicloud_security_group' : 'google_compute_firewall',
      confidence: 'keyword',
    };
  }
  if (/firewall/.test(label)) {
    return {
      targetType: cloudHint === 'alicloud' ? 'alicloud_security_group' : 'google_compute_firewall',
      confidence: 'keyword',
    };
  }
  if (/\bwaf\b/.test(label)) {
    return {
      targetType: cloudHint === 'alicloud' ? 'alicloud_wafv3_instance' : 'google_compute_security_policy',
      confidence: 'keyword',
    };
  }
  if (/\bkms\b|encrypt/.test(label)) {
    return {
      targetType: cloudHint === 'alicloud' ? 'alicloud_kms_key' : 'google_kms_crypto_key',
      confidence: 'keyword',
    };
  }
  if (/queue|topic|mq|message/.test(label)) {
    return {
      targetType: cloudHint === 'alicloud' ? 'alicloud_rocketmq_instance' : 'google_pubsub_topic',
      confidence: 'keyword',
    };
  }
  if (/\bvm\b|virtual machine|bastion|jump\s*host|compute instance|app server|web server|worker node/.test(label)) {
    return {
      targetType: cloudHint === 'alicloud' ? 'alicloud_instance' : 'google_compute_instance',
      confidence: 'keyword',
    };
  }

  return { targetType: 'skip', confidence: 'skipped' };
}

export function resolveMappingHierarchy(
  page: DrawioDiagramPage,
  items: MappedDrawioItem[],
): MappedDrawioItem[] {
  const vertexById = new Map(page.vertices.map((v) => [v.id, v]));
  const cloned = items.map((it) => ({
    ...it,
    parentCellId: undefined as string | undefined,
    specs: it.specs ? { ...it.specs } : undefined,
  }));
  const itemById = new Map(cloned.map((it) => [it.cellId, it]));

  const containerCandidates = cloned.filter((it) => {
    if (it.targetType === 'skip') return false;
    const cat = CATALOG_BY_TYPE.get(it.targetType);
    return Boolean(cat?.isVpc || cat?.isSubnet);
  });

  // Inherit zoneSuffix / regionHint from enclosing skipped AZ / Region boxes
  for (const item of cloned) {
    if (item.targetType === 'skip') continue;
    const v = vertexById.get(item.cellId);
    if (!v) continue;

    for (const maybeBox of page.vertices) {
      if (maybeBox.id === v.id) continue;
      const boxItem = itemById.get(maybeBox.id);
      if (boxItem && boxItem.targetType !== 'skip') continue;
      if (
        maybeBox.id === v.parentCellId ||
        (isContainerCandidateStyle(maybeBox) && rectContainsCenter(maybeBox, v))
      ) {
        const boxSpecs = extractResourceSpecs(maybeBox.label, item.targetType);
        if (boxSpecs?.zoneSuffix && !item.specs?.zoneSuffix) {
          item.specs = { ...(item.specs ?? {}), zoneSuffix: boxSpecs.zoneSuffix };
        }
        if (boxSpecs?.regionHint && !item.specs?.regionHint) {
          item.specs = { ...(item.specs ?? {}), regionHint: boxSpecs.regionHint };
        }
      }
    }
  }

  for (const item of cloned) {
    if (item.targetType === 'skip') continue;
    const meta = CATALOG_BY_TYPE.get(item.targetType);
    if (!meta || meta.isVpc) continue;

    const v = vertexById.get(item.cellId);
    if (!v) continue;

    // 1. Walk explicit XML parentCellId chain (passes through skipped wrapper containers cleanly)
    let foundParent: string | undefined;
    let cursor = v.parentCellId;
    const guard = new Set<string>();
    while (cursor && cursor !== '0' && cursor !== '1' && !guard.has(cursor)) {
      guard.add(cursor);
      const pItem = itemById.get(cursor);
      const pMeta =
        pItem && pItem.targetType !== 'skip'
          ? CATALOG_BY_TYPE.get(pItem.targetType)
          : undefined;
      if (pItem && pMeta && pItem.provider === item.provider) {
        if (meta.isSubnet && pMeta.isVpc) {
          foundParent = pItem.cellId;
          break;
        }
        if (!meta.isSubnet && (pMeta.isSubnet || pMeta.isVpc)) {
          foundParent = pItem.cellId;
          break;
        }
      }
      cursor = vertexById.get(cursor)?.parentCellId ?? '';
    }

    // 2. Fallback: geometric bounding-box containment (smallest enclosing container of matching provider)
    if (!foundParent) {
      const enclosing = containerCandidates
        .filter((cand) => {
          if (cand.cellId === item.cellId) return false;
          if (cand.provider !== item.provider) return false;
          const candMeta =
            cand.targetType !== 'skip' ? CATALOG_BY_TYPE.get(cand.targetType) : undefined;
          if (!candMeta) return false;
          if (meta.isSubnet && !candMeta.isVpc) return false;
          const candV = vertexById.get(cand.cellId);
          return candV ? rectContainsCenter(candV, v) : false;
        })
        .sort((a, b) => {
          const aMeta = CATALOG_BY_TYPE.get(
            a.targetType as Exclude<TerraformTargetType, 'skip'>,
          );
          const bMeta = CATALOG_BY_TYPE.get(
            b.targetType as Exclude<TerraformTargetType, 'skip'>,
          );
          if (!meta.isSubnet && aMeta?.isSubnet !== bMeta?.isSubnet) {
            return aMeta?.isSubnet ? -1 : 1;
          }
          const av = vertexById.get(a.cellId)!;
          const bv = vertexById.get(b.cellId)!;
          return av.width * av.height - bv.width * bv.height;
        });

      if (enclosing.length > 0) {
        foundParent = enclosing[0].cellId;
      }
    }

    if (foundParent) {
      item.parentCellId = foundParent;
    }
  }

  return cloned;
}

export function buildInitialMappings(
  page: DrawioDiagramPage,
  defaultCloud: DrawioCloud,
): MappedDrawioItem[] {
  const usedNamesByType = new Map<string, Set<string>>();
  const enclosingIds = computeEnclosingVertexIds(page);

  const rawItems: MappedDrawioItem[] = page.vertices.map((v, idx) => {
    const encloses = enclosingIds.has(v.id);
    const hasOuterContainer = page.vertices.some(
      (outer) =>
        outer.id !== v.id &&
        enclosingIds.has(outer.id) &&
        (v.parentCellId === outer.id || rectContainsCenter(outer, v)),
    );

    const { targetType, confidence, isContainerShape } = classifyVertex(
      v,
      defaultCloud,
      encloses,
      hasOuterContainer,
    );
    const catalogEntry = targetType === 'skip' ? undefined : CATALOG_BY_TYPE.get(targetType);

    let logicalName = v.metadata.terralensLogicalName
      ? sanitizeIdentifier(v.metadata.terralensLogicalName, `node_${idx + 1}`)
      : deriveCleanLogicalName(
          v.label || v.metadata.terralensAddress || `node_${idx + 1}`,
          targetType,
          `node_${idx + 1}`,
        );

    if (targetType !== 'skip') {
      const used = usedNamesByType.get(targetType) ?? new Set<string>();
      let candidate = logicalName;
      let suffix = 2;
      while (used.has(candidate)) {
        candidate = `${logicalName}_${suffix++}`;
      }
      used.add(candidate);
      usedNamesByType.set(targetType, used);
      logicalName = candidate;
    }

    const cidr = v.metadata.terralensCidr || extractCidr(v.label);
    const specs = extractResourceSpecs(v.label, targetType);

    return {
      cellId: v.id,
      originalLabel: v.label || v.metadata.terralensAddress || `Cell ${v.id}`,
      logicalName,
      targetType,
      confidence,
      ...(cidr ? { cidr } : {}),
      provider: catalogEntry ? catalogEntry.provider : 'skip',
      ...(specs ? { specs } : {}),
      ...(isContainerShape ? { isContainerShape } : {}),
    };
  });

  return resolveMappingHierarchy(page, rawItems);
}

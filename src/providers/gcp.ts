import { HclBlock, HclValue, SecurityFinding, ServiceCategory } from '../engine/types';
import { ProviderPlugin, ResourceClassification, SecurityCheckInput } from './types';

const SENSITIVE_PORTS = new Set(['22', '3389', '3306', '5432', '6379', '27017', '0-65535']);

const GCP_CATEGORIES: Record<string, ServiceCategory> = {
  google_compute_network: 'network',
  google_compute_subnetwork: 'network',
  google_compute_router: 'network',
  google_compute_router_nat: 'network',
  google_compute_address: 'network',
  google_compute_global_address: 'network',
  google_service_networking_connection: 'network',
  google_vpc_access_connector: 'network',
  google_compute_vpn_gateway: 'network',
  google_compute_ha_vpn_gateway: 'network',
  google_dns_managed_zone: 'network',
  google_compute_firewall: 'security',
  google_compute_security_policy: 'security',
  google_kms_key_ring: 'security',
  google_kms_crypto_key: 'security',
  google_secret_manager_secret: 'security',
  google_service_account: 'security',
  google_project_iam_member: 'security',
  google_project_iam_binding: 'security',
  google_compute_instance: 'compute',
  google_compute_instance_template: 'compute',
  google_compute_instance_group_manager: 'compute',
  google_compute_region_instance_group_manager: 'compute',
  google_container_cluster: 'kubernetes',
  google_container_node_pool: 'kubernetes',
  google_sql_database_instance: 'database',
  google_sql_database: 'database',
  google_sql_user: 'database',
  google_redis_instance: 'database',
  google_spanner_instance: 'database',
  google_bigquery_dataset: 'database',
  google_storage_bucket: 'storage',
  google_storage_bucket_iam_member: 'storage',
  google_storage_bucket_iam_binding: 'storage',
  google_filestore_instance: 'storage',
  google_artifact_registry_repository: 'storage',
  google_compute_global_forwarding_rule: 'loadbalancer',
  google_compute_forwarding_rule: 'loadbalancer',
  google_compute_backend_service: 'loadbalancer',
  google_compute_url_map: 'loadbalancer',
  google_compute_target_https_proxy: 'loadbalancer',
  google_api_gateway_api: 'loadbalancer',
  google_cloud_run_service: 'serverless',
  google_cloud_run_v2_service: 'serverless',
  google_cloudfunctions_function: 'serverless',
  google_cloudfunctions2_function: 'serverless',
  google_pubsub_topic: 'integration',
  google_pubsub_subscription: 'integration',
};

function inferCategoryFallback(resourceType: string): ServiceCategory {
  if (resourceType.includes('container_')) return 'kubernetes';
  if (resourceType.includes('sql_') || resourceType.includes('redis_') || resourceType.includes('bigquery_')) {
    return 'database';
  }
  if (resourceType.includes('storage_') || resourceType.includes('disk')) return 'storage';
  if (
    resourceType.includes('firewall') ||
    resourceType.includes('iam_') ||
    resourceType.includes('kms_') ||
    resourceType.includes('secret_') ||
    resourceType.includes('security_policy')
  ) {
    return 'security';
  }
  if (resourceType.includes('forwarding_rule') || resourceType.includes('backend_service')) {
    return 'loadbalancer';
  }
  if (resourceType.includes('cloud_run') || resourceType.includes('cloudfunctions')) {
    return 'serverless';
  }
  if (resourceType.includes('network') || resourceType.includes('router') || resourceType.includes('vpn')) {
    return 'network';
  }
  if (resourceType.includes('compute_instance')) return 'compute';
  return 'generic';
}

function asStringArray(val: HclValue | undefined): string[] {
  if (Array.isArray(val)) return val.map((item) => String(item));
  if (typeof val === 'string') return [val];
  return [];
}

function hasPublicZeroCidr(val: HclValue | undefined, raw: string | undefined): boolean {
  const items = asStringArray(val);
  if (items.some((s) => s.includes('0.0.0.0/0') || s === '0.0.0.0')) return true;
  if (raw && raw.includes('0.0.0.0/0')) return true;
  return false;
}

export const gcpPlugin: ProviderPlugin = {
  id: 'gcp',
  displayName: 'Google Cloud (GCP)',

  matchesResourceType(resourceType: string): boolean {
    return resourceType.startsWith('google_') || resourceType === 'google';
  },

  classifyResource(resourceType: string): ResourceClassification {
    return {
      provider: 'gcp',
      category: GCP_CATEGORIES[resourceType] ?? inferCategoryFallback(resourceType),
      isVpcContainer: resourceType === 'google_compute_network',
      isSubnetContainer: resourceType === 'google_compute_subnetwork',
    };
  },

  extractParentReferenceAttrs(
    resourceType: string,
    block: HclBlock,
    rawAttributes: Record<string, string>,
  ): string[] {
    const candidates: string[] = [];

    if (resourceType === 'google_compute_subnetwork') {
      if (rawAttributes.network) candidates.push(rawAttributes.network);
      return candidates;
    }

    if (rawAttributes.subnetwork) candidates.push(rawAttributes.subnetwork);
    if (rawAttributes.network) candidates.push(rawAttributes.network);

    // Check nested network_interface blocks (Compute Engine VMs / Templates)
    for (const nested of block.blocks) {
      if (nested.type === 'network_interface') {
        if (nested.attributes.subnetwork?.rawExpr) {
          candidates.push(nested.attributes.subnetwork.rawExpr);
        }
        if (nested.attributes.network?.rawExpr) {
          candidates.push(nested.attributes.network.rawExpr);
        }
      }
      if (nested.type === 'ip_configuration' && nested.attributes.private_network?.rawExpr) {
        candidates.push(nested.attributes.private_network.rawExpr);
      }
      if (nested.type === 'settings') {
        for (const sub of nested.blocks) {
          if (sub.type === 'ip_configuration' && sub.attributes.private_network?.rawExpr) {
            candidates.push(sub.attributes.private_network.rawExpr);
          }
        }
      }
      if (nested.type === 'subnetwork' && nested.attributes.name?.rawExpr) {
        candidates.push(nested.attributes.name.rawExpr);
      }
      if (nested.type === 'template') {
        for (const sub of nested.blocks) {
          if (sub.type === 'vpc_access') {
            if (sub.attributes.connector?.rawExpr) {
              candidates.push(sub.attributes.connector.rawExpr);
            }
            for (const ni of sub.blocks) {
              if (ni.type === 'network_interfaces') {
                if (ni.attributes.subnetwork?.rawExpr) candidates.push(ni.attributes.subnetwork.rawExpr);
                if (ni.attributes.network?.rawExpr) candidates.push(ni.attributes.network.rawExpr);
              }
            }
          }
        }
      }
      if (nested.type === 'service_config' && nested.attributes.vpc_connector?.rawExpr) {
        candidates.push(nested.attributes.vpc_connector.rawExpr);
      }
    }

    if (rawAttributes.authorized_network) candidates.push(rawAttributes.authorized_network);
    if (rawAttributes.router) candidates.push(rawAttributes.router);
    if (rawAttributes.cluster) candidates.push(rawAttributes.cluster);

    return candidates;
  },

  extractCidr(
    resourceType: string,
    resolvedAttributes: Record<string, HclValue>,
  ): string | undefined {
    if (resourceType === 'google_compute_subnetwork') {
      const cidr = resolvedAttributes.ip_cidr_range;
      return typeof cidr === 'string' && !cidr.includes('${') ? cidr : undefined;
    }
    return undefined;
  },

  extractRegion(
    _resourceType: string,
    resolvedAttributes: Record<string, HclValue>,
  ): string | undefined {
    const region = resolvedAttributes.region ?? resolvedAttributes.location ?? resolvedAttributes.zone;
    if (typeof region === 'string' && !region.includes('${') && !region.startsWith('var.')) {
      return region;
    }
    return undefined;
  },

  runSecurityRules(input: SecurityCheckInput): SecurityFinding[] {
    const findings: SecurityFinding[] = [];
    const { block, nodeId, address, resolvedAttributes, rawAttributes } = input;
    const rType = block.labels[0] ?? '';

    // 1. GCP-NET-001: Public ingress firewall on sensitive ports
    if (rType === 'google_compute_firewall') {
      const direction = String(resolvedAttributes.direction ?? 'INGRESS').toUpperCase();
      const isPublic = hasPublicZeroCidr(
        resolvedAttributes.source_ranges,
        rawAttributes.source_ranges,
      );
      if (direction === 'INGRESS' && isPublic) {
        const allowBlocks = block.blocks.filter((b) => b.type === 'allow');
        const exposedPorts: string[] = [];
        let allowsAll = false;

        for (const allow of allowBlocks) {
          const proto = String(allow.attributes.protocol?.value ?? '').toLowerCase();
          if (proto === 'all') allowsAll = true;
          const ports = asStringArray(allow.attributes.ports?.value);
          if (ports.length === 0 && (proto === 'tcp' || proto === 'all')) {
            allowsAll = true;
          }
          for (const p of ports) {
            if (SENSITIVE_PORTS.has(p)) exposedPorts.push(p);
          }
        }

        if (allowsAll || exposedPorts.length > 0) {
          const detail = allowsAll ? 'all ports' : `ports ${exposedPorts.join(', ')}`;
          findings.push({
            id: `${nodeId}:GCP-NET-001`,
            ruleId: 'GCP-NET-001',
            severity: 'HIGH',
            provider: 'gcp',
            nodeId,
            resourceAddress: address,
            file: block.file,
            line: block.startLine,
            title: {
              id: `Firewall Terbuka ke Publik (0.0.0.0/0) pada ${detail}`,
              en: `Public Ingress Firewall (0.0.0.0/0) on ${detail}`,
            },
            description: {
              id: `Aturan firewall "${address}" mengizinkan akses dari seluruh internet (0.0.0.0/0) menuju ${detail}.`,
              en: `Firewall rule "${address}" permits unrestricted internet ingress (0.0.0.0/0) to ${detail}.`,
            },
            remediation: {
              id: 'Batasi source_ranges ke CIDR internal/VPN atau gunakan rentang IAP Google Cloud (35.235.240.0/20) untuk SSH/RDP.',
              en: 'Restrict source_ranges to internal/VPN CIDRs or use Cloud IAP range (35.235.240.0/20) for administrative access.',
            },
            fixSnippet: `source_ranges = ["35.235.240.0/20"] # Cloud IAP / Internal CIDR`,
          });
        }
      }
    }

    // 2. GCP-STR-001: Public GCS bucket IAM or missing uniform_bucket_level_access
    if (
      rType === 'google_storage_bucket_iam_member' ||
      rType === 'google_storage_bucket_iam_binding'
    ) {
      const memberStr =
        String(resolvedAttributes.member ?? '') +
        ' ' +
        asStringArray(resolvedAttributes.members).join(' ');
      if (memberStr.includes('allUsers') || memberStr.includes('allAuthenticatedUsers')) {
        findings.push({
          id: `${nodeId}:GCP-STR-001-IAM`,
          ruleId: 'GCP-STR-001',
          severity: 'HIGH',
          provider: 'gcp',
          nodeId,
          resourceAddress: address,
          file: block.file,
          line: block.startLine,
          title: {
            id: 'Bucket GCS Terbuka untuk Publik (allUsers / allAuthenticatedUsers)',
            en: 'Publicly Accessible GCS Bucket IAM (allUsers / allAuthenticatedUsers)',
          },
          description: {
            id: `Binding IAM "${address}" membuka akses bucket Cloud Storage ke publik.`,
            en: `IAM policy "${address}" exposes the Cloud Storage bucket publicly.`,
          },
          remediation: {
            id: 'Hapus member allUsers / allAuthenticatedUsers dan terapkan prinsip least-privilege.',
            en: 'Remove allUsers / allAuthenticatedUsers and restrict access to specific service accounts or groups.',
          },
        });
      }
    }

    if (rType === 'google_storage_bucket') {
      const uniform = resolvedAttributes.uniform_bucket_level_access;
      if (uniform !== true) {
        findings.push({
          id: `${nodeId}:GCP-STR-001-UBLA`,
          ruleId: 'GCP-STR-001',
          severity: 'MEDIUM',
          provider: 'gcp',
          nodeId,
          resourceAddress: address,
          file: block.file,
          line: block.startLine,
          title: {
            id: 'GCS Bucket Belum Mengaktifkan Uniform Bucket-Level Access',
            en: 'GCS Bucket Missing Uniform Bucket-Level Access',
          },
          description: {
            id: `Bucket "${address}" tidak mengaktifkan uniform_bucket_level_access = true sehingga masih mengandalkan ACL legacy.`,
            en: `Bucket "${address}" does not enforce uniform_bucket_level_access = true, leaving legacy object ACLs enabled.`,
          },
          remediation: {
            id: 'Tambahkan uniform_bucket_level_access = true dan public_access_prevention = "enforced".',
            en: 'Set uniform_bucket_level_access = true and public_access_prevention = "enforced".',
          },
          fixSnippet: `uniform_bucket_level_access = true\npublic_access_prevention    = "enforced"`,
        });
      }
    }

    // 3. GCP-SQL-001: Cloud SQL public authorized networks / SSL / backup
    if (rType === 'google_sql_database_instance') {
      const settings = block.blocks.find((b) => b.type === 'settings');
      const ipConfig = settings?.blocks.find((b) => b.type === 'ip_configuration');
      const authNets = ipConfig?.blocks.filter((b) => b.type === 'authorized_networks') ?? [];
      const hasPublicSql = authNets.some((net) =>
        hasPublicZeroCidr(net.attributes.value?.value, net.attributes.value?.rawExpr),
      );
      const ipv4Enabled = ipConfig?.attributes.ipv4_enabled?.value;

      if (hasPublicSql) {
        findings.push({
          id: `${nodeId}:GCP-SQL-001-NET`,
          ruleId: 'GCP-SQL-001',
          severity: 'HIGH',
          provider: 'gcp',
          nodeId,
          resourceAddress: address,
          file: block.file,
          line: block.startLine,
          title: {
            id: 'Cloud SQL Mengizinkan Koneksi dari 0.0.0.0/0',
            en: 'Cloud SQL Instance Allows 0.0.0.0/0 Authorized Network',
          },
          description: {
            id: `Database "${address}" membuka authorized_networks 0.0.0.0/0 ke internet.`,
            en: `Database "${address}" exposes authorized_networks to 0.0.0.0/0.`,
          },
          remediation: {
            id: 'Matikan ipv4_enabled dan gunakan Private IP VPC (private_network).',
            en: 'Disable ipv4_enabled and route traffic over VPC private_network.',
          },
          fixSnippet: `ip_configuration {\n  ipv4_enabled    = false\n  private_network = google_compute_network.main.id\n  require_ssl     = true\n}`,
        });
      } else if (ipv4Enabled === true && !ipConfig?.attributes.private_network) {
        findings.push({
          id: `${nodeId}:GCP-SQL-001-PUB`,
          ruleId: 'GCP-SQL-001',
          severity: 'MEDIUM',
          provider: 'gcp',
          nodeId,
          resourceAddress: address,
          file: block.file,
          line: block.startLine,
          title: {
            id: 'Cloud SQL Menggunakan IP Publik Tanpa Private VPC',
            en: 'Cloud SQL Configured with Public IP Without Private Network',
          },
          description: {
            id: `Database "${address}" memiliki ipv4_enabled = true tanpa private_network.`,
            en: `Database "${address}" enables public IPv4 without VPC private_network.`,
          },
          remediation: {
            id: 'Migrasi ke Private IP dengan menghubungkan private_network ke VPC.',
            en: 'Attach private_network to your VPC and disable public IPv4.',
          },
        });
      }
    }

    // 4. GCP-GKE-001: GKE cluster missing private_cluster_config
    if (rType === 'google_container_cluster') {
      const privCfg = block.blocks.find((b) => b.type === 'private_cluster_config');
      const privNodes = privCfg?.attributes.enable_private_nodes?.value;
      if (!privCfg || privNodes !== true) {
        findings.push({
          id: `${nodeId}:GCP-GKE-001`,
          ruleId: 'GCP-GKE-001',
          severity: 'MEDIUM',
          provider: 'gcp',
          nodeId,
          resourceAddress: address,
          file: block.file,
          line: block.startLine,
          title: {
            id: 'Cluster GKE Belum Mengaktifkan Private Nodes',
            en: 'GKE Cluster Missing Private Nodes Configuration',
          },
          description: {
            id: `Cluster "${address}" tidak memiliki private_cluster_config { enable_private_nodes = true }, sehingga node pekerja mendapat IP publik.`,
            en: `Cluster "${address}" omits private_cluster_config with enable_private_nodes = true, exposing worker nodes with external IPs.`,
          },
          remediation: {
            id: 'Aktifkan private_cluster_config dengan enable_private_nodes = true dan Cloud NAT.',
            en: 'Enable private_cluster_config (enable_private_nodes = true) with Cloud NAT for egress.',
          },
          fixSnippet: `private_cluster_config {\n  enable_private_nodes    = true\n  enable_private_endpoint = false\n  master_ipv4_cidr_block  = "172.16.0.0/28"\n}`,
        });
      }
    }

    return findings;
  },
};

import { HclBlock, HclValue, SecurityFinding, ServiceCategory } from '../engine/types';
import { ProviderPlugin, ResourceClassification, SecurityCheckInput } from './types';

const SENSITIVE_PORTS = new Set([
  '22/22',
  '3389/3389',
  '3306/3306',
  '5432/5432',
  '6379/6379',
  '27017/27017',
  '-1/-1',
  '1/65535',
  '22',
  '3389',
]);

const ALICLOUD_CATEGORIES: Record<string, ServiceCategory> = {
  alicloud_vpc: 'network',
  alicloud_vswitch: 'network',
  alicloud_nat_gateway: 'network',
  alicloud_snat_entry: 'network',
  alicloud_forward_entry: 'network',
  alicloud_eip_address: 'network',
  alicloud_eip_association: 'network',
  alicloud_route_table: 'network',
  alicloud_route_entry: 'network',
  alicloud_cen_instance: 'network',
  alicloud_vpn_gateway: 'network',
  alicloud_pvtz_zone: 'network',
  alicloud_security_group: 'security',
  alicloud_security_group_rule: 'security',
  alicloud_kms_key: 'security',
  alicloud_ram_role: 'security',
  alicloud_ram_policy: 'security',
  alicloud_ram_role_policy_attachment: 'security',
  alicloud_wafv3_instance: 'security',
  alicloud_instance: 'compute',
  alicloud_ess_scaling_group: 'compute',
  alicloud_ecs_disk: 'storage',
  alicloud_cs_managed_kubernetes: 'kubernetes',
  alicloud_cs_kubernetes: 'kubernetes',
  alicloud_cs_kubernetes_node_pool: 'kubernetes',
  alicloud_db_instance: 'database',
  alicloud_db_database: 'database',
  alicloud_db_account: 'database',
  alicloud_kvstore_instance: 'database',
  alicloud_polardb_cluster: 'database',
  alicloud_oss_bucket: 'storage',
  alicloud_nas_file_system: 'storage',
  alicloud_nas_mount_target: 'storage',
  alicloud_cr_ee_instance: 'storage',
  alicloud_slb_load_balancer: 'loadbalancer',
  alicloud_alb_load_balancer: 'loadbalancer',
  alicloud_alb_listener: 'loadbalancer',
  alicloud_alb_server_group: 'loadbalancer',
  alicloud_api_gateway_group: 'loadbalancer',
  alicloud_fc_service: 'serverless',
  alicloud_fc_function: 'serverless',
  alicloud_mns_topic: 'integration',
  alicloud_rocketmq_instance: 'integration',
};

function inferCategoryFallback(resourceType: string): ServiceCategory {
  if (resourceType.includes('_cs_')) return 'kubernetes';
  if (
    resourceType.includes('_db_') ||
    resourceType.includes('_kvstore_') ||
    resourceType.includes('_polardb_')
  ) {
    return 'database';
  }
  if (resourceType.includes('_oss_') || resourceType.includes('_nas_') || resourceType.includes('_disk')) {
    return 'storage';
  }
  if (
    resourceType.includes('security_group') ||
    resourceType.includes('_ram_') ||
    resourceType.includes('_kms_') ||
    resourceType.includes('_waf')
  ) {
    return 'security';
  }
  if (resourceType.includes('_slb_') || resourceType.includes('_alb_') || resourceType.includes('_nlb_')) {
    return 'loadbalancer';
  }
  if (resourceType.includes('_fc_')) return 'serverless';
  if (
    resourceType.includes('vpc') ||
    resourceType.includes('vswitch') ||
    resourceType.includes('nat_') ||
    resourceType.includes('eip') ||
    resourceType.includes('route_') ||
    resourceType.includes('cen_')
  ) {
    return 'network';
  }
  if (resourceType.includes('instance')) return 'compute';
  return 'generic';
}

export const alicloudPlugin: ProviderPlugin = {
  id: 'alicloud',
  displayName: 'Alibaba Cloud',

  matchesResourceType(resourceType: string): boolean {
    return resourceType.startsWith('alicloud_') || resourceType === 'alicloud';
  },

  classifyResource(resourceType: string): ResourceClassification {
    return {
      provider: 'alicloud',
      category: ALICLOUD_CATEGORIES[resourceType] ?? inferCategoryFallback(resourceType),
      isVpcContainer: resourceType === 'alicloud_vpc',
      isSubnetContainer: resourceType === 'alicloud_vswitch',
    };
  },

  extractParentReferenceAttrs(
    resourceType: string,
    block: HclBlock,
    rawAttributes: Record<string, string>,
  ): string[] {
    const candidates: string[] = [];

    if (resourceType === 'alicloud_vswitch') {
      if (rawAttributes.vpc_id) candidates.push(rawAttributes.vpc_id);
      return candidates;
    }

    if (rawAttributes.vswitch_id) candidates.push(rawAttributes.vswitch_id);
    if (rawAttributes.vswitch_ids) candidates.push(rawAttributes.vswitch_ids);
    if (rawAttributes.worker_vswitch_ids) candidates.push(rawAttributes.worker_vswitch_ids);
    if (rawAttributes.pod_vswitch_ids) candidates.push(rawAttributes.pod_vswitch_ids);
    for (const nested of block.blocks) {
      if (nested.type === 'zone_mappings' && nested.attributes.vswitch_id?.rawExpr) {
        candidates.push(nested.attributes.vswitch_id.rawExpr);
      }
    }
    if (rawAttributes.vpc_id) candidates.push(rawAttributes.vpc_id);
    if (rawAttributes.security_group_id) candidates.push(rawAttributes.security_group_id);
    if (rawAttributes.cluster_id) candidates.push(rawAttributes.cluster_id);
    if (rawAttributes.nat_gateway_id) candidates.push(rawAttributes.nat_gateway_id);

    return candidates;
  },

  extractCidr(
    resourceType: string,
    resolvedAttributes: Record<string, HclValue>,
  ): string | undefined {
    if (resourceType === 'alicloud_vpc' || resourceType === 'alicloud_vswitch') {
      const cidr = resolvedAttributes.cidr_block;
      return typeof cidr === 'string' && !cidr.includes('${') ? cidr : undefined;
    }
    return undefined;
  },

  extractRegion(
    _resourceType: string,
    resolvedAttributes: Record<string, HclValue>,
  ): string | undefined {
    const zoneOrRegion = resolvedAttributes.region_id ?? resolvedAttributes.zone_id ?? resolvedAttributes.availability_zone;
    if (typeof zoneOrRegion === 'string' && !zoneOrRegion.includes('${') && !zoneOrRegion.startsWith('var.')) {
      return zoneOrRegion;
    }
    return undefined;
  },

  runSecurityRules(input: SecurityCheckInput): SecurityFinding[] {
    const findings: SecurityFinding[] = [];
    const { block, nodeId, address, resolvedAttributes, rawAttributes } = input;
    const rType = block.labels[0] ?? '';

    // 1. ALI-NET-001: Public ingress security group rule on sensitive ports
    if (rType === 'alicloud_security_group_rule') {
      const ruleType = String(resolvedAttributes.type ?? 'ingress').toLowerCase();
      const policy = String(resolvedAttributes.policy ?? 'accept').toLowerCase();
      const cidrIp = String(resolvedAttributes.cidr_ip ?? rawAttributes.cidr_ip ?? '');
      const portRange = String(resolvedAttributes.port_range ?? rawAttributes.port_range ?? '');

      if (
        ruleType === 'ingress' &&
        policy === 'accept' &&
        (cidrIp.includes('0.0.0.0/0') || cidrIp === '0.0.0.0') &&
        SENSITIVE_PORTS.has(portRange)
      ) {
        findings.push({
          id: `${nodeId}:ALI-NET-001`,
          ruleId: 'ALI-NET-001',
          severity: 'HIGH',
          provider: 'alicloud',
          nodeId,
          resourceAddress: address,
          file: block.file,
          line: block.startLine,
          title: {
            id: `Security Group Rule Terbuka ke 0.0.0.0/0 (Port ${portRange})`,
            en: `Open Security Group Ingress 0.0.0.0/0 (Port ${portRange})`,
          },
          description: {
            id: `Aturan "${address}" mengizinkan trafik masuk dari seluruh internet (0.0.0.0/0) ke port sensitif ${portRange}.`,
            en: `Rule "${address}" allows unrestricted ingress (0.0.0.0/0) on sensitive port range ${portRange}.`,
          },
          remediation: {
            id: 'Batasi cidr_ip ke subnet VPC atau IP bastion/VPN kantor dan hindari port_range "-1/-1".',
            en: 'Restrict cidr_ip to internal VPC CIDR or corporate VPN/bastion IP and avoid "-1/-1".',
          },
          fixSnippet: `cidr_ip    = "10.10.0.0/16"\nport_range = "22/22"`,
        });
      }
    }

    // 2. ALI-OSS-001: Public OSS bucket ACL or missing server-side encryption
    if (rType === 'alicloud_oss_bucket') {
      const acl = String(resolvedAttributes.acl ?? 'private').toLowerCase();
      if (acl === 'public-read' || acl === 'public-read-write') {
        findings.push({
          id: `${nodeId}:ALI-OSS-001-ACL`,
          ruleId: 'ALI-OSS-001',
          severity: 'HIGH',
          provider: 'alicloud',
          nodeId,
          resourceAddress: address,
          file: block.file,
          line: block.startLine,
          title: {
            id: `Bucket OSS Memiliki ACL Publik (${acl})`,
            en: `Alibaba OSS Bucket Uses Public ACL (${acl})`,
          },
          description: {
            id: `Bucket OSS "${address}" dikonfigurasi dengan acl = "${acl}" yang dapat diakses publik tanpa autentikasi.`,
            en: `OSS bucket "${address}" sets acl = "${acl}", exposing objects publicly.`,
          },
          remediation: {
            id: 'Ubah acl menjadi "private" dan aktifkan server_side_encryption_rule.',
            en: 'Set acl = "private" and enforce server_side_encryption_rule.',
          },
          fixSnippet: `acl = "private"`,
        });
      }

      const hasSse = block.blocks.some((b) => b.type === 'server_side_encryption_rule');
      if (!hasSse) {
        findings.push({
          id: `${nodeId}:ALI-OSS-001-SSE`,
          ruleId: 'ALI-OSS-001',
          severity: 'MEDIUM',
          provider: 'alicloud',
          nodeId,
          resourceAddress: address,
          file: block.file,
          line: block.startLine,
          title: {
            id: 'Bucket OSS Belum Mengaktifkan Enkripsi Server-Side',
            en: 'Alibaba OSS Bucket Missing Server-Side Encryption',
          },
          description: {
            id: `Bucket "${address}" belum memiliki blok server_side_encryption_rule (AES256/KMS).`,
            en: `Bucket "${address}" lacks a server_side_encryption_rule block (AES256/KMS).`,
          },
          remediation: {
            id: 'Tambahkan blok server_side_encryption_rule dengan sse_algorithm = "AES256" atau "KMS".',
            en: 'Add server_side_encryption_rule with sse_algorithm = "AES256" or "KMS".',
          },
          fixSnippet: `server_side_encryption_rule {\n  sse_algorithm = "AES256"\n}`,
        });
      }
    }

    // 3. ALI-RDS-001: ApsaraDB RDS allowing 0.0.0.0/0 in security_ips
    if (rType === 'alicloud_db_instance') {
      const secIps = resolvedAttributes.security_ips;
      const secRaw = rawAttributes.security_ips ?? '';
      const hasZero =
        (Array.isArray(secIps) && secIps.some((s) => String(s).includes('0.0.0.0'))) ||
        secRaw.includes('0.0.0.0');
      if (hasZero) {
        findings.push({
          id: `${nodeId}:ALI-RDS-001`,
          ruleId: 'ALI-RDS-001',
          severity: 'HIGH',
          provider: 'alicloud',
          nodeId,
          resourceAddress: address,
          file: block.file,
          line: block.startLine,
          title: {
            id: 'ApsaraDB RDS Mengizinkan Whitelist 0.0.0.0/0',
            en: 'ApsaraDB RDS Instance Allows 0.0.0.0/0 in security_ips',
          },
          description: {
            id: `Database RDS "${address}" memasukkan 0.0.0.0/0 ke security_ips sehingga terbuka dari alamat mana pun.`,
            en: `RDS instance "${address}" includes 0.0.0.0/0 in security_ips.`,
          },
          remediation: {
            id: 'Ganti security_ips dengan CIDR VSwitch aplikasi internal saja.',
            en: 'Restrict security_ips to private application VSwitch CIDRs only.',
          },
          fixSnippet: `security_ips = ["10.10.2.0/24"]`,
        });
      }
    }

    // 4. ALI-ECS-001: ECS instance or disk missing encryption
    if (rType === 'alicloud_instance') {
      const sysDiskEncrypted = resolvedAttributes.system_disk_encrypted;
      const dataDisks = block.blocks.filter((b) => b.type === 'data_disks');
      const hasUnencryptedDataDisk = dataDisks.some((d) => d.attributes.encrypted?.value !== true);
      if (sysDiskEncrypted !== true || hasUnencryptedDataDisk) {
        findings.push({
          id: `${nodeId}:ALI-ECS-001`,
          ruleId: 'ALI-ECS-001',
          severity: 'MEDIUM',
          provider: 'alicloud',
          nodeId,
          resourceAddress: address,
          file: block.file,
          line: block.startLine,
          title: {
            id: 'ECS Instance Disk Belum Dienkripsi (encrypted = true)',
            en: 'Alibaba ECS Instance Disk Encryption Not Enforced',
          },
          description: {
            id: `Instance ECS "${address}" tidak menetapkan system_disk_encrypted = true atau memiliki data_disks tanpa encrypted = true.`,
            en: `ECS instance "${address}" does not enforce system_disk_encrypted = true or has unencrypted data_disks.`,
          },
          remediation: {
            id: 'Aktifkan enkripsi disk sistem dan data untuk kepatuhan keamanan.',
            en: 'Set system_disk_encrypted = true and encrypted = true on attached disks.',
          },
          fixSnippet: `system_disk_encrypted = true`,
        });
      }
    }

    return findings;
  },
};

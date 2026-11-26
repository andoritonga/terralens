import { describe, expect, it } from 'vitest';
import { analyzeWorkspace } from '../../src/engine/analyzeWorkspace';
import { HANDOVER_SAMPLES } from '../../src/samples/handoverSamples';

describe('Resolver, Provider Containment & Security Auditor', () => {
  it('detects multi-environment roots and expands local modules for GCP handover sample', () => {
    const gcpSample = HANDOVER_SAMPLES.find((s) => s.id === 'gcp-enterprise-handover')!;
    const prodResult = analyzeWorkspace(gcpSample.files, { selectedRoot: 'envs/prod' });

    expect(prodResult.detectedRoots).toContain('envs/prod');
    expect(prodResult.detectedRoots).toContain('envs/dev');
    expect(prodResult.selectedRoot).toBe('envs/prod');
    expect(prodResult.graph.parseWarnings).toHaveLength(0);
    expect(prodResult.graph.backend?.type).toBe('gcs');

    // Local modules + external module should be tracked
    expect(prodResult.graph.modules.some((m) => m.id === 'module.network' && m.isLocal)).toBe(true);
    expect(prodResult.graph.modules.some((m) => m.id === 'module.cloud_armor_waf' && !m.isLocal)).toBe(true);

    // Subnet nested inside VPC container
    const vpc = prodResult.graph.containers.find((c) => c.kind === 'vpc');
    const subnet = prodResult.graph.containers.find((c) => c.kind === 'subnet');
    expect(vpc).toBeDefined();
    expect(subnet?.parentContainerId).toBe(vpc?.id);
    expect(subnet?.cidr).toBe('10.10.16.0/24'); // Resolved from terraform.tfvars!

    // GKE nested inside subnet/vpc
    const gke = prodResult.graph.nodes.find((n) => n.resourceType === 'google_container_cluster');
    expect(gke?.parentContainerId).toBeDefined();

    // Expected security findings: GCP-NET-001 (SSH 0.0.0.0/0), GCP-SQL-001 (0.0.0.0/0), GCP-STR-001, GCP-GKE-001
    const ruleIds = new Set(prodResult.graph.securityFindings.map((f) => f.ruleId));
    expect(ruleIds.has('GCP-NET-001')).toBe(true);
    expect(ruleIds.has('GCP-SQL-001')).toBe(true);
    expect(ruleIds.has('GCP-STR-001')).toBe(true);
    expect(ruleIds.has('GCP-GKE-001')).toBe(true);
  });

  it('classifies Alibaba Cloud VPC->VSwitch->ACK/ECS/RDS containment and detects ALI security rules', () => {
    const aliSample = HANDOVER_SAMPLES.find((s) => s.id === 'alicloud-jakarta-handover')!;
    const result = analyzeWorkspace(aliSample.files);

    expect(result.graph.parseWarnings).toHaveLength(0);
    expect(result.graph.backend?.type).toBe('oss');

    const vpc = result.graph.containers.find((c) => c.provider === 'alicloud' && c.kind === 'vpc');
    const appVsw = result.graph.containers.find((c) => c.id === 'container:alicloud_vswitch.app_zone_a');
    const dataVsw = result.graph.containers.find((c) => c.id === 'container:alicloud_vswitch.data_zone_b');
    expect(vpc).toBeDefined();
    expect(appVsw?.parentContainerId).toBe(vpc?.id);
    expect(dataVsw?.parentContainerId).toBe(vpc?.id);

    const ecs = result.graph.nodes.find((n) => n.resourceType === 'alicloud_instance');
    const rds = result.graph.nodes.find((n) => n.resourceType === 'alicloud_db_instance');
    expect(ecs?.parentContainerId).toBe(appVsw?.id);
    expect(rds?.parentContainerId).toBe(dataVsw?.id);

    const ruleIds = new Set(result.graph.securityFindings.map((f) => f.ruleId));
    expect(ruleIds.has('ALI-NET-001')).toBe(true);
    expect(ruleIds.has('ALI-OSS-001')).toBe(true);
    expect(ruleIds.has('ALI-RDS-001')).toBe(true);
    expect(ruleIds.has('ALI-ECS-001')).toBe(true);
  });

  it('guards against circular local modules (maxDepth=10) and recognizes AWS/Azure & hardcoded secrets', () => {
    const result = analyzeWorkspace({
      'main.tf': `
module "loop_a" {
  source = "./modules/loop"
}

resource "aws_vpc" "aws_net" {
  cidr_block = "10.60.0.0/16"
}

resource "azurerm_virtual_network" "az_net" {
  name          = "az-vnet"
  address_space = ["10.70.0.0/16"]
  location      = "southeastasia"
}

resource "alicloud_ram_access_key" "leaked" {
  secret_key = "LTAI5tMockSecretKey123456"
}
`,
      'modules/loop/main.tf': `
module "self_loop" {
  source = "../loop"
}
`,
    });

    expect(result.graph.parseWarnings.some((w) => w.message.includes('recursion guard'))).toBe(true);
    expect(result.graph.providerBreakdown.aws).toBe(1);
    expect(result.graph.providerBreakdown.azurerm).toBe(1);
    expect(result.graph.securityFindings.some((f) => f.ruleId === 'GEN-SEC-001')).toBe(true);
    expect(result.graph.securityFindings.some((f) => f.ruleId === 'GEN-HND-001')).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { analyzeWorkspace } from '../../src/engine/analyzeWorkspace';
import { tokenizeHcl } from '../../src/engine/lexer';
import { parseHclFile, parseTfvarsFile } from '../../src/engine/parser';

describe('HCL2 Lexer & Fault-Tolerant Parser', () => {
  it('tokenizes comments, heredocs, and nested string interpolations accurately', () => {
    const src = `
# Hash comment
// Slash comment
/* Multi-line
   block comment */
resource "google_compute_firewall" "allow" {
  name        = "\${var.env == "prod" ? "prod" : "dev"}-fw"
  description = <<-EOF
    Managed by TerraLens
    Line 2
  EOF
}
`;
    const tokens = tokenizeHcl(src);
    expect(tokens.some((t) => t.type === 'HEREDOC' && t.value.includes('Managed by TerraLens'))).toBe(true);

    const parsed = parseHclFile('firewall.tf', src);
    expect(parsed.warnings).toHaveLength(0);
    expect(parsed.blocks).toHaveLength(1);
    expect(parsed.blocks[0].type).toBe('resource');
    expect(parsed.blocks[0].labels).toEqual(['google_compute_firewall', 'allow']);
    expect(parsed.blocks[0].attributes.name.references).toContain('var.env');
  });

  it('parses nested blocks, dynamic blocks, for_each/count, and .tfvars / .tfvars.json', () => {
    const tf = `
resource "google_sql_database_instance" "db" {
  for_each = toset(["primary", "replica"])
  name     = "pg-db"

  settings {
    tier = "db-f1-micro"
    dynamic "authorized_networks" {
      for_each = var.cidrs
      content {
        value = authorized_networks.value
      }
    }
  }
}
`;
    const parsed = parseHclFile('sql.tf', tf);
    expect(parsed.warnings).toHaveLength(0);
    const dbBlock = parsed.blocks[0];
    expect(dbBlock.attributes.for_each.rawExpr).toContain('toset');
    const settingsBlock = dbBlock.blocks.find((b) => b.type === 'settings');
    expect(settingsBlock).toBeDefined();
    expect(settingsBlock?.blocks.some((b) => b.type === 'dynamic' && b.labels[0] === 'authorized_networks')).toBe(true);

    const tfvars = parseTfvarsFile('prod.tfvars', 'region = "asia-southeast2"\nreplicas = 2\n');
    expect(tfvars.warnings).toHaveLength(0);
    expect(tfvars.entries.find((e) => e.name === 'region')?.value).toBe('asia-southeast2');
    expect(tfvars.entries.find((e) => e.name === 'replicas')?.value).toBe(2);

    const tfvarsJson = parseTfvarsFile('prod.tfvars.json', '{"project_id": "demo-123", "ha": true}');
    expect(tfvarsJson.warnings).toHaveLength(0);
    expect(tfvarsJson.entries.find((e) => e.name === 'project_id')?.value).toBe('demo-123');
    expect(tfvarsJson.entries.find((e) => e.name === 'ha')?.value).toBe(true);
  });

  it('recovers gracefully when one .tf file contains syntax errors while healthy files still render', () => {
    const result = analyzeWorkspace({
      'broken.tf': `
resource "google_compute_network" "broken" {
  name = "unclosed"
`,
      'healthy.tf': `
resource "google_compute_network" "good_vpc" {
  name = "healthy-vpc"
}

resource "google_compute_subnetwork" "good_sub" {
  name          = "healthy-sub"
  ip_cidr_range = "10.1.0.0/24"
  network       = google_compute_network.good_vpc.id
}
`,
    });

    expect(result.graph.parseWarnings.length).toBeGreaterThan(0);
    expect(result.graph.parseWarnings[0].file).toBe('broken.tf');
    expect(result.graph.containers.length).toBe(2);
    expect(result.graph.containers.some((c) => c.label === 'healthy-vpc')).toBe(true);
  });
});

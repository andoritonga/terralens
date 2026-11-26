import { describe, expect, it } from 'vitest';
import { analyzeWorkspace } from '../../src/engine/analyzeWorkspace';
import { computeCompoundFlowLayout } from '../../src/engine/layoutEngine';
import { VirtualFileMap } from '../../src/engine/types';

describe('Scale & Performance Benchmark (350 Resources / 60 Files)', () => {
  it('parses, audits, and computes parent-before-child compound layout in < 2000ms with auto-collapse', () => {
    const files: VirtualFileMap = {
      'main.tf': `
terraform {
  backend "gcs" { bucket = "scale-test-state" }
}
provider "google" {
  project = "scale-test"
  region  = "asia-southeast2"
}
resource "google_compute_network" "core" {
  name = "scale-vpc"
}
resource "google_compute_subnetwork" "app" {
  name          = "scale-sub"
  ip_cidr_range = "10.0.0.0/16"
  network       = google_compute_network.core.id
}
`,
    };

    // 59 additional files * 6 resources = 354 resources (+ 2 containers)
    for (let f = 1; f <= 59; f++) {
      const blocks: string[] = [];
      for (let r = 1; r <= 6; r++) {
        if (r % 2 === 0) {
          blocks.push(`
resource "google_compute_instance" "vm_${f}_${r}" {
  name         = "vm-${f}-${r}"
  machine_type = "e2-medium"
  network_interface {
    subnetwork = google_compute_subnetwork.app.id
  }
}
`);
        } else {
          blocks.push(`
resource "alicloud_oss_bucket" "bkt_${f}_${r}" {
  bucket = "scale-bkt-${f}-${r}"
  acl    = "private"
  server_side_encryption_rule {
    sse_algorithm = "AES256"
  }
}
`);
        }
      }
      files[`workload_${f}.tf`] = blocks.join('\n');
    }

    const t0 = performance.now();
    const result = analyzeWorkspace(files);
    const defaultCollapsed = new Set(
      result.graph.containers.filter((c) => c.collapsedByDefault).map((c) => c.id),
    );
    const layout = computeCompoundFlowLayout(result.graph, { collapsedIds: defaultCollapsed });
    const elapsed = performance.now() - t0;

    expect(result.tfFilesParsed).toBe(60);
    expect(result.graph.nodes.length).toBe(354);
    expect(elapsed).toBeLessThan(2000);

    // > 150 resources must trigger collapsedByDefault on containers
    expect(result.graph.containers.every((c) => c.collapsedByDefault === true)).toBe(true);

    // Verify strict parent-before-child ordering in React Flow nodes
    const seenIds = new Set<string>();
    for (const fn of layout.flowNodes) {
      if (fn.parentId) {
        expect(seenIds.has(fn.parentId)).toBe(true);
      }
      seenIds.add(fn.id);
    }
  });
});

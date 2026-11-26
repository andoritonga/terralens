import { describe, expect, it } from 'vitest';
import { analyzeWorkspace } from '../../src/engine/analyzeWorkspace';
import { SCAFFOLDER_PRESETS, generateLandingZoneFiles } from '../../src/scaffolder/generator';

describe('Landing Zone Scaffolder (GCP & Alibaba Cloud)', () => {
  it('generates valid HCL2 blueprints with 0 parse warnings and 0 HIGH findings across all presets', () => {
    for (const preset of SCAFFOLDER_PRESETS) {
      const blueprint = generateLandingZoneFiles({
        cloud: preset.cloud,
        presetId: preset.id,
        projectName: 'enterprise-test',
        environment: 'prod',
        region: preset.defaultRegion,
        vpcCidr: preset.defaultCidr,
        enableKubernetes: true,
        enableDatabase: true,
        enableObjectStorage: true,
        enableNatGateway: true,
        highAvailability: true,
      });

      const result = analyzeWorkspace(blueprint.files, {
        selectedRoot: blueprint.rootDirectory,
      });

      expect(result.graph.parseWarnings).toHaveLength(0);
      expect(result.graph.containers.length).toBeGreaterThanOrEqual(2);
      expect(result.graph.nodes.length).toBeGreaterThanOrEqual(3);
      expect(result.graph.edges.length).toBeGreaterThanOrEqual(1);
      expect(result.graph.backend).toBeDefined();

      const highFindings = result.graph.securityFindings.filter((f) => f.severity === 'HIGH');
      expect(highFindings).toHaveLength(0);
    }
  });
});

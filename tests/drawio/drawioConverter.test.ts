import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildInitialMappings, inferDominantCloud } from '../../src/drawio/catalog';
import { buildDrawioXml } from '../../src/drawio/drawioExporter';
import { emitTerraformFromDrawio } from '../../src/drawio/hclEmitter';
import { DRAWIO_SAMPLES } from '../../src/drawio/samples';
import { parseDrawioDocument } from '../../src/drawio/xmlParser';
import { analyzeWorkspace } from '../../src/engine/analyzeWorkspace';
import { HANDOVER_SAMPLES } from '../../src/samples/handoverSamples';

describe('Draw.io <-> Terraform Converter (GCP & Alibaba Cloud)', () => {
  it('converts built-in GCP and Alibaba Cloud .drawio samples into valid HCL2 with 0 parse warnings and 0 HIGH/MEDIUM findings', async () => {
    for (const sample of DRAWIO_SAMPLES) {
      const pages = await parseDrawioDocument(sample.xml);
      expect(pages.length).toBeGreaterThanOrEqual(1);
      const page = pages[0];
      const detectedCloud = inferDominantCloud(page, sample.cloud);
      expect(detectedCloud).toBe(sample.cloud);

      const mappings = buildInitialMappings(page, detectedCloud);
      const bundle = emitTerraformFromDrawio(page, mappings, {
        defaultCloud: detectedCloud,
        projectName: 'audit-clean-app',
        environment: 'prod',
        gcpRegion: 'asia-southeast2',
        alicloudRegion: 'ap-southeast-5',
        defaultVpcCidr: '10.20.0.0/16',
        includeBackend: true,
      });

      const result = analyzeWorkspace(bundle.files, { selectedRoot: '.' });
      expect(result.graph.parseWarnings).toHaveLength(0);
      expect(result.graph.containers.length).toBeGreaterThanOrEqual(2);
      expect(result.graph.nodes.length).toBeGreaterThanOrEqual(4);
      expect(result.graph.edges.length).toBeGreaterThanOrEqual(1);
      expect(result.graph.backend).toBeDefined();

      const highOrMed = result.graph.securityFindings.filter(
        (f) => f.severity === 'HIGH' || f.severity === 'MEDIUM',
      );
      expect(highOrMed).toHaveLength(0);
    }
  });

  it('decompresses URL-encoded deflate-raw base64 <diagram> payloads and .drawio.svg embeds', async () => {
    const innerModel = `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="n1" value="Primary Cloud Run API" style="shape=mxgraph.gcp2.cloud_run;" vertex="1" parent="1"><mxGeometry x="40" y="40" width="160" height="60" as="geometry"/></mxCell><mxCell id="n2" value="Archive Storage GCS" style="shape=mxgraph.gcp2.cloud_storage;" vertex="1" parent="1"><mxGeometry x="260" y="40" width="160" height="60" as="geometry"/></mxCell></root></mxGraphModel>`;
    const compressedB64 = deflateRawSync(
      Buffer.from(encodeURIComponent(innerModel), 'utf8'),
    ).toString('base64');

    const compressedDrawio = `<mxfile><diagram id="p1" name="Compressed Page">${compressedB64}</diagram></mxfile>`;
    const pagesFromDeflate = await parseDrawioDocument(compressedDrawio);
    expect(pagesFromDeflate).toHaveLength(1);
    expect(pagesFromDeflate[0].name).toBe('Compressed Page');
    expect(pagesFromDeflate[0].vertices).toHaveLength(2);

    const svgWrapped = `<svg xmlns="http://www.w3.org/2000/svg" content="${compressedDrawio
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')}"><rect width="100" height="100"/></svg>`;
    const pagesFromSvg = await parseDrawioDocument(svgWrapped);
    expect(pagesFromSvg).toHaveLength(1);
    expect(pagesFromSvg[0].vertices).toHaveLength(2);
  });

  it('resolves geometric bounding-box containment when workloads are visually placed inside unlinked VPC/Subnet shapes', async () => {
    const unlinkedXml = `<mxfile>
      <diagram id="geom" name="Geometric Hierarchy">
        <mxGraphModel>
          <root>
            <mxCell id="0"/>
            <mxCell id="1" parent="0"/>
            <mxCell id="vpc" value="Main VPC 10.40.0.0/16" style="rounded=1;" vertex="1" parent="1">
              <mxGeometry x="20" y="20" width="700" height="400" as="geometry"/>
            </mxCell>
            <mxCell id="sub" value="Private Subnet 10.40.10.0/24" style="rounded=1;dashed=1;" vertex="1" parent="1">
              <mxGeometry x="60" y="70" width="600" height="300" as="geometry"/>
            </mxCell>
            <mxCell id="vm" value="Backend API VM" style="rounded=1;" vertex="1" parent="1">
              <mxGeometry x="100" y="120" width="180" height="70" as="geometry"/>
            </mxCell>
            <mxCell id="db" value="Postgres Cloud SQL" style="rounded=1;" vertex="1" parent="1">
              <mxGeometry x="340" y="120" width="180" height="70" as="geometry"/>
            </mxCell>
          </root>
        </mxGraphModel>
      </diagram>
    </mxfile>`;

    const [page] = await parseDrawioDocument(unlinkedXml);
    const mappings = buildInitialMappings(page, 'gcp');
    const vmItem = mappings.find((m) => m.cellId === 'vm')!;
    const dbItem = mappings.find((m) => m.cellId === 'db')!;
    const subItem = mappings.find((m) => m.cellId === 'sub')!;

    expect(subItem.parentCellId).toBe('vpc');
    expect(vmItem.parentCellId).toBe('sub');
    expect(dbItem.parentCellId).toBe('sub');

    const bundle = emitTerraformFromDrawio(page, mappings, {
      defaultCloud: 'gcp',
      projectName: 'geom-test',
      environment: 'prod',
      gcpRegion: 'asia-southeast2',
      alicloudRegion: 'ap-southeast-5',
      defaultVpcCidr: '10.40.0.0/16',
      includeBackend: false,
    });

    expect(bundle.files['network.tf']).toContain('10.40.10.0/24');
    expect(bundle.files['workloads.tf']).toContain('google_compute_subnetwork.');
    const analysis = analyzeWorkspace(bundle.files, { selectedRoot: '.' });
    expect(analysis.graph.parseWarnings).toHaveLength(0);
    expect(analysis.graph.containers.length).toBeGreaterThanOrEqual(2);
  });

  it('supports full two-way round-trip: Terraform -> .drawio -> Terraform for GCP and Alibaba Cloud', async () => {
    const samplePairs = [
      { sample: HANDOVER_SAMPLES[0], cloud: 'gcp' as const },
      { sample: HANDOVER_SAMPLES[1], cloud: 'alicloud' as const },
    ];

    for (const { sample, cloud } of samplePairs) {
      const initial = analyzeWorkspace(sample.files);
      const xml = buildDrawioXml(initial.graph, sample.badge);
      expect(xml).toContain('<mxfile');
      expect(xml).toContain('terralensType=');

      const pages = await parseDrawioDocument(xml);
      expect(pages).toHaveLength(1);
      const mappings = buildInitialMappings(pages[0], cloud);
      expect(mappings.some((m) => m.confidence === 'exact')).toBe(true);

      const bundle = emitTerraformFromDrawio(pages[0], mappings, {
        defaultCloud: cloud,
        projectName: 'roundtrip-check',
        environment: 'prod',
        gcpRegion: 'asia-southeast2',
        alicloudRegion: 'ap-southeast-5',
        defaultVpcCidr: '10.20.0.0/16',
        includeBackend: true,
      });

      const reAnalyzed = analyzeWorkspace(bundle.files, { selectedRoot: '.' });
      expect(reAnalyzed.graph.parseWarnings).toHaveLength(0);
      expect(reAnalyzed.graph.nodes.length).toBeGreaterThanOrEqual(2);
      const highFindings = reAnalyzed.graph.securityFindings.filter(
        (f) => f.severity === 'HIGH',
      );
      expect(highFindings).toHaveLength(0);
    }
  });
});

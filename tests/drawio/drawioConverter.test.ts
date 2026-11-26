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

  it('merges Draw.io group/prIcon wrappers, filters edgeLabels, snaps floating arrows, and skips grouping boxes cleanly', async () => {
    const complexXml = `<mxfile>
      <diagram id="real-diagram" name="Real Diagrams.net Export">
        <mxGraphModel>
          <root>
            <mxCell id="0"/>
            <mxCell id="1" parent="0"/>

            <mxCell id="tier-box" value="Database Tier" style="swimlane;rounded=1;" vertex="1" parent="1">
              <mxGeometry x="360" y="60" width="380" height="320" as="geometry" />
            </mxCell>

            <mxCell id="az-box" value="Availability Zone B" style="rounded=1;dashed=1;" vertex="1" parent="1">
              <mxGeometry x="40" y="60" width="280" height="320" as="geometry" />
            </mxCell>

            <!-- Draw.io group wrapper with blank icon child + text label child -->
            <mxCell id="sql-grp" value="" style="group;" vertex="1" parent="tier-box">
              <mxGeometry x="60" y="80" width="220" height="90" as="geometry" />
            </mxCell>
            <mxCell id="sql-icon" value="" style="shape=mxgraph.gcp2.doubleRect;prIcon=cloud_sql;" vertex="1" parent="sql-grp">
              <mxGeometry x="0" y="0" width="44" height="44" as="geometry" />
            </mxCell>
            <mxCell id="sql-txt" value="Order MySQL 8.0" style="text;html=1;" vertex="1" parent="sql-grp">
              <mxGeometry x="50" y="10" width="160" height="30" as="geometry" />
            </mxCell>

            <!-- Unlabelled prIcon + adjacent sibling text caption inside AZ B box -->
            <mxCell id="vm-1" value="" style="shape=mxgraph.gcp2.doubleRect;prIcon=compute_engine;" vertex="1" parent="az-box">
              <mxGeometry x="70" y="100" width="80" height="60" as="geometry" />
            </mxCell>
            <mxCell id="vm-caption" value="Checkout VM&#xa;e2-standard-4" style="text;html=1;" vertex="1" parent="az-box">
              <mxGeometry x="50" y="170" width="120" height="30" as="geometry" />
            </mxCell>

            <!-- Floating arrow (no source/target attrs, only mxPoints) + edgeLabel child -->
            <mxCell id="floating-arrow" value="" style="edgeStyle=orthogonalEdgeStyle;html=1;" edge="1" parent="1">
              <mxGeometry relative="1" as="geometry">
                <mxPoint x="150" y="190" as="sourcePoint" />
                <mxPoint x="460" y="185" as="targetPoint" />
              </mxGeometry>
            </mxCell>
            <mxCell id="arrow-lbl" value="SQL TCP 3306" style="edgeLabel;html=1;" vertex="1" parent="floating-arrow">
              <mxGeometry relative="1" as="geometry" />
            </mxCell>
          </root>
        </mxGraphModel>
      </diagram>
    </mxfile>`;

    const [page] = await parseDrawioDocument(complexXml);
    expect(page.vertices.some((v) => v.id === 'arrow-lbl')).toBe(false);
    expect(page.edges).toHaveLength(1);
    expect(page.edges[0].label).toContain('SQL TCP 3306');
    expect(page.edges[0].sourceId).toBe('vm-1');
    expect(page.edges[0].targetId).toBe('sql-grp');

    const mappings = buildInitialMappings(page, 'gcp');
    const tierBox = mappings.find((m) => m.cellId === 'tier-box')!;
    const azBox = mappings.find((m) => m.cellId === 'az-box')!;
    const sqlItem = mappings.find((m) => m.cellId === 'sql-grp')!;
    const vmItem = mappings.find((m) => m.cellId === 'vm-1')!;

    expect(tierBox.targetType).toBe('skip');
    expect(azBox.targetType).toBe('skip');
    expect(sqlItem.targetType).toBe('google_sql_database_instance');
    expect(sqlItem.specs?.dbVersion).toBe('MYSQL_8_0');
    expect(vmItem.targetType).toBe('google_compute_instance');
    expect(vmItem.specs?.machineType).toBe('e2-standard-4');
    expect(vmItem.specs?.zoneSuffix).toBe('b');

    const bundle = emitTerraformFromDrawio(page, mappings, {
      defaultCloud: 'gcp',
      projectName: 'shop-core',
      environment: 'prod',
      gcpRegion: 'asia-southeast2',
      alicloudRegion: 'ap-southeast-5',
      defaultVpcCidr: '10.20.0.0/16',
      includeBackend: false,
    });

    expect(bundle.files['data_storage.tf']).toContain('MYSQL_8_0');
    expect(bundle.files['workloads.tf']).toContain('e2-standard-4');
    expect(bundle.files['workloads.tf']).toContain('${var.gcp_region}-b');
    expect(bundle.files['workloads.tf']).toContain('depends_on = [google_sql_database_instance.order_mysql_8_0]');

    const check = analyzeWorkspace(bundle.files, { selectedRoot: '.' });
    expect(check.graph.parseWarnings).toHaveLength(0);
    expect(check.graph.securityFindings.filter((f) => f.severity === 'HIGH')).toHaveLength(0);
  });

  it('preserves explicit subnet containment and Cloud Run VPC access for built-in samples', async () => {
    const [gcpPage] = await parseDrawioDocument(DRAWIO_SAMPLES[0].xml);
    const gcpMappings = buildInitialMappings(gcpPage, 'gcp');
    const gcpBundle = emitTerraformFromDrawio(gcpPage, gcpMappings, {
      defaultCloud: 'gcp',
      projectName: 'gcp-fidelity',
      environment: 'prod',
      gcpRegion: 'asia-southeast2',
      alicloudRegion: 'ap-southeast-5',
      defaultVpcCidr: '10.20.0.0/16',
      includeBackend: true,
    });
    expect(gcpBundle.files['workloads.tf']).toContain('vpc_access');
    expect(gcpBundle.files['workloads.tf']).toContain('google_compute_subnetwork.app_subnet.id');
    const gcpGraph = analyzeWorkspace(gcpBundle.files, { selectedRoot: '.' }).graph;
    const sqlNode = gcpGraph.nodes.find((n) => n.resourceType === 'google_sql_database_instance')!;
    const runNode = gcpGraph.nodes.find((n) => n.resourceType === 'google_cloud_run_v2_service')!;
    expect(sqlNode.parentContainerId).toBe('container:google_compute_subnetwork.data_subnet');
    expect(runNode.parentContainerId).toBe('container:google_compute_subnetwork.app_subnet');

    const [aliPage] = await parseDrawioDocument(DRAWIO_SAMPLES[1].xml);
    const aliMappings = buildInitialMappings(aliPage, 'alicloud');
    const aliBundle = emitTerraformFromDrawio(aliPage, aliMappings, {
      defaultCloud: 'alicloud',
      projectName: 'ali-fidelity',
      environment: 'prod',
      gcpRegion: 'asia-southeast2',
      alicloudRegion: 'ap-southeast-5',
      defaultVpcCidr: '10.30.0.0/16',
      includeBackend: true,
    });
    expect(aliBundle.files['network.tf']).toContain('${var.alicloud_region}b');
    const aliGraph = analyzeWorkspace(aliBundle.files, { selectedRoot: '.' }).graph;
    const albNode = aliGraph.nodes.find((n) => n.resourceType === 'alicloud_alb_load_balancer')!;
    expect(albNode.parentContainerId).toBe('container:alicloud_vswitch.app_vswitch_zone_a');
  });
});

import { DrawioCloud } from './types';

export interface DrawioSampleItem {
  id: string;
  badge: string;
  cloud: DrawioCloud;
  xml: string;
}

export const DRAWIO_SAMPLES: DrawioSampleItem[] = [
  {
    id: 'gcp-drawio-sample',
    badge: 'GCP GKE + SQL .drawio',
    cloud: 'gcp',
    xml: `<mxfile host="app.diagrams.net" version="24.7.0">
  <diagram id="gcp-prod-arch" name="GCP Production Architecture">
    <mxGraphModel dx="1200" dy="800" grid="1" gridSize="10" page="1" pageWidth="1200" pageHeight="800">
      <root>
        <mxCell id="0" />
        <mxCell id="1" parent="0" />

        <mxCell id="vpc-1" value="Production VPC&#xa;10.20.0.0/16" style="swimlane;startSize=36;rounded=1;html=1;strokeColor=#1A73E8;fillColor=#F8FAFF;" vertex="1" parent="1">
          <mxGeometry x="80" y="60" width="760" height="460" as="geometry" />
        </mxCell>

        <mxCell id="sub-app" value="App Subnet&#xa;10.20.10.0/24" style="swimlane;startSize=30;rounded=1;dashed=1;html=1;strokeColor=#4285F4;fillColor=#F1F6FE;" vertex="1" parent="vpc-1">
          <mxGeometry x="30" y="60" width="330" height="360" as="geometry" />
        </mxCell>

        <mxCell id="sub-data" value="Data Subnet&#xa;10.20.20.0/24" style="swimlane;startSize=30;rounded=1;dashed=1;html=1;strokeColor=#4285F4;fillColor=#F1F6FE;" vertex="1" parent="vpc-1">
          <mxGeometry x="400" y="60" width="330" height="360" as="geometry" />
        </mxCell>

        <mxCell id="lb-1" value="HTTPS Cloud Load Balancer" style="shape=mxgraph.gcp2.cloud_load_balancing;rounded=1;html=1;fillColor=#FFFFFF;strokeColor=#1A73E8;" vertex="1" parent="1">
          <mxGeometry x="890" y="80" width="200" height="72" as="geometry" />
        </mxCell>

        <mxCell id="gke-1" value="Private GKE Core Cluster" style="shape=mxgraph.gcp2.google_kubernetes_engine;rounded=1;html=1;fillColor=#FFFFFF;strokeColor=#1A73E8;" vertex="1" parent="sub-app">
          <mxGeometry x="45" y="60" width="240" height="78" as="geometry" />
        </mxCell>

        <mxCell id="run-1" value="Payment Webhook Cloud Run" style="shape=mxgraph.gcp2.cloud_run;rounded=1;html=1;fillColor=#FFFFFF;strokeColor=#1A73E8;" vertex="1" parent="sub-app">
          <mxGeometry x="45" y="165" width="240" height="78" as="geometry" />
        </mxCell>

        <mxCell id="nat-1" value="Cloud NAT Gateway" style="shape=mxgraph.gcp2.cloud_nat;rounded=1;html=1;fillColor=#FFFFFF;strokeColor=#1A73E8;" vertex="1" parent="sub-app">
          <mxGeometry x="45" y="265" width="240" height="72" as="geometry" />
        </mxCell>

        <!-- Deliberately parented to root (1) inside Data Subnet bounds to demonstrate geometric detection -->
        <mxCell id="sql-1" value="Core Cloud SQL Postgres" style="shape=mxgraph.gcp2.cloud_sql;rounded=1;html=1;fillColor=#E6F4EA;strokeColor=#137333;" vertex="1" parent="1">
          <mxGeometry x="520" y="190" width="240" height="78" as="geometry" />
        </mxCell>

        <mxCell id="redis-1" value="Session Cache Redis" style="shape=mxgraph.gcp2.memorystore;rounded=1;html=1;fillColor=#E6F4EA;strokeColor=#137333;" vertex="1" parent="sub-data">
          <mxGeometry x="40" y="180" width="240" height="78" as="geometry" />
        </mxCell>

        <mxCell id="gcs-1" value="Audit Archive GCS Bucket" style="shape=mxgraph.gcp2.cloud_storage;rounded=1;html=1;fillColor=#FFFFFF;strokeColor=#1A73E8;" vertex="1" parent="1">
          <mxGeometry x="890" y="210" width="200" height="78" as="geometry" />
        </mxCell>

        <mxCell id="edge-lb-gke" style="edgeStyle=orthogonalEdgeStyle;html=1;" edge="1" parent="1" source="lb-1" target="gke-1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="edge-gke-sql" style="edgeStyle=orthogonalEdgeStyle;html=1;" edge="1" parent="1" source="gke-1" target="sql-1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="edge-gke-redis" style="edgeStyle=orthogonalEdgeStyle;html=1;" edge="1" parent="1" source="gke-1" target="redis-1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="edge-run-gcs" style="edgeStyle=orthogonalEdgeStyle;html=1;" edge="1" parent="1" source="run-1" target="gcs-1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
      </root>
    </mxGraphModel>
  </diagram>
</mxfile>`,
  },
  {
    id: 'alicloud-drawio-sample',
    badge: 'Alibaba 3-Tier .drawio',
    cloud: 'alicloud',
    xml: `<mxfile host="app.diagrams.net" version="24.7.0">
  <diagram id="ali-jakarta-3tier" name="Alibaba Cloud Jakarta 3-Tier">
    <mxGraphModel dx="1200" dy="800" grid="1" gridSize="10" page="1" pageWidth="1200" pageHeight="800">
      <root>
        <mxCell id="0" />
        <mxCell id="1" parent="0" />

        <mxCell id="ali-vpc" value="Jakarta Prod VPC&#xa;10.30.0.0/16" style="swimlane;startSize=36;rounded=1;html=1;strokeColor=#C2410C;fillColor=#FFF7ED;" vertex="1" parent="1">
          <mxGeometry x="70" y="60" width="760" height="440" as="geometry" />
        </mxCell>

        <mxCell id="vsw-app" value="App VSwitch Zone A&#xa;10.30.10.0/24" style="swimlane;startSize=30;rounded=1;dashed=1;html=1;strokeColor=#FB923C;fillColor=#FFFBF7;" vertex="1" parent="ali-vpc">
          <mxGeometry x="30" y="60" width="330" height="340" as="geometry" />
        </mxCell>

        <mxCell id="vsw-data" value="Data VSwitch Zone B&#xa;10.30.20.0/24" style="swimlane;startSize=30;rounded=1;dashed=1;html=1;strokeColor=#FB923C;fillColor=#FFFBF7;" vertex="1" parent="ali-vpc">
          <mxGeometry x="400" y="60" width="330" height="340" as="geometry" />
        </mxCell>

        <mxCell id="alb-1" value="Public ALB Ingress" style="shape=mxgraph.alibaba_cloud.alb;rounded=1;html=1;fillColor=#FFFFFF;strokeColor=#C2410C;" vertex="1" parent="vsw-app">
          <mxGeometry x="45" y="55" width="230" height="76" as="geometry" />
        </mxCell>

        <mxCell id="ecs-1" value="Core Backend ECS Node" style="shape=mxgraph.alibaba_cloud.ecs;rounded=1;html=1;fillColor=#FFFFFF;strokeColor=#C2410C;" vertex="1" parent="vsw-app">
          <mxGeometry x="45" y="155" width="230" height="76" as="geometry" />
        </mxCell>

        <mxCell id="nat-ali" value="Outbound NAT Gateway" style="shape=mxgraph.alibaba_cloud.nat_gateway;rounded=1;html=1;fillColor=#FFFFFF;strokeColor=#C2410C;" vertex="1" parent="vsw-app">
          <mxGeometry x="45" y="250" width="230" height="70" as="geometry" />
        </mxCell>

        <mxCell id="rds-1" value="ApsaraDB RDS Postgres" style="shape=mxgraph.alibaba_cloud.apsaradb_rds;rounded=1;html=1;fillColor=#E6F4EA;strokeColor=#137333;" vertex="1" parent="vsw-data">
          <mxGeometry x="45" y="75" width="230" height="76" as="geometry" />
        </mxCell>

        <mxCell id="tair-1" value="Tair KVStore Cache" style="shape=mxgraph.alibaba_cloud.kvstore;rounded=1;html=1;fillColor=#E6F4EA;strokeColor=#137333;" vertex="1" parent="vsw-data">
          <mxGeometry x="45" y="185" width="230" height="76" as="geometry" />
        </mxCell>

        <mxCell id="oss-1" value="Media Storage OSS Bucket" style="shape=mxgraph.alibaba_cloud.object_storage_service;rounded=1;html=1;fillColor=#FFFFFF;strokeColor=#C2410C;" vertex="1" parent="1">
          <mxGeometry x="880" y="180" width="210" height="78" as="geometry" />
        </mxCell>

        <mxCell id="e1" style="edgeStyle=orthogonalEdgeStyle;html=1;" edge="1" parent="1" source="alb-1" target="ecs-1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="e2" style="edgeStyle=orthogonalEdgeStyle;html=1;" edge="1" parent="1" source="ecs-1" target="rds-1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="e3" style="edgeStyle=orthogonalEdgeStyle;html=1;" edge="1" parent="1" source="ecs-1" target="tair-1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
        <mxCell id="e4" style="edgeStyle=orthogonalEdgeStyle;html=1;" edge="1" parent="1" source="ecs-1" target="oss-1">
          <mxGeometry relative="1" as="geometry" />
        </mxCell>
      </root>
    </mxGraphModel>
  </diagram>
</mxfile>`,
  },
];

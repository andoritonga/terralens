export type DrawioCloud = 'gcp' | 'alicloud';

export type GcpTargetType =
  | 'google_compute_network'
  | 'google_compute_subnetwork'
  | 'google_compute_router_nat'
  | 'google_compute_firewall'
  | 'google_compute_security_policy'
  | 'google_vpc_access_connector'
  | 'google_compute_ha_vpn_gateway'
  | 'google_kms_crypto_key'
  | 'google_secret_manager_secret'
  | 'google_service_account'
  | 'google_compute_instance'
  | 'google_container_cluster'
  | 'google_cloud_run_v2_service'
  | 'google_cloudfunctions2_function'
  | 'google_compute_global_forwarding_rule'
  | 'google_api_gateway_api'
  | 'google_sql_database_instance'
  | 'google_redis_instance'
  | 'google_bigquery_dataset'
  | 'google_spanner_instance'
  | 'google_storage_bucket'
  | 'google_artifact_registry_repository'
  | 'google_dns_managed_zone'
  | 'google_pubsub_topic';

export type AlicloudTargetType =
  | 'alicloud_vpc'
  | 'alicloud_vswitch'
  | 'alicloud_nat_gateway'
  | 'alicloud_security_group'
  | 'alicloud_wafv3_instance'
  | 'alicloud_cen_instance'
  | 'alicloud_kms_key'
  | 'alicloud_instance'
  | 'alicloud_cs_managed_kubernetes'
  | 'alicloud_fc_service'
  | 'alicloud_alb_load_balancer'
  | 'alicloud_slb_load_balancer'
  | 'alicloud_api_gateway_group'
  | 'alicloud_db_instance'
  | 'alicloud_polardb_cluster'
  | 'alicloud_kvstore_instance'
  | 'alicloud_oss_bucket'
  | 'alicloud_nas_file_system'
  | 'alicloud_cr_ee_instance'
  | 'alicloud_pvtz_zone'
  | 'alicloud_rocketmq_instance';

export type TerraformTargetType = GcpTargetType | AlicloudTargetType | 'skip';

export interface DrawioVertex {
  id: string;
  label: string;
  rawValue: string;
  style: string;
  parentCellId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  absX: number;
  absY: number;
  metadata: Record<string, string>;
}

export interface DrawioEdge {
  id: string;
  sourceId: string;
  targetId: string;
  label: string;
  style: string;
}

export interface DrawioDiagramPage {
  id: string;
  name: string;
  vertices: DrawioVertex[];
  edges: DrawioEdge[];
}

export type MappingConfidence = 'exact' | 'stencil' | 'keyword' | 'manual' | 'skipped';

export interface ExtractedResourceSpecs {
  dbEngine?: 'POSTGRES' | 'MYSQL' | 'SQLSERVER' | 'REDIS';
  dbVersion?: string;
  machineType?: string;
  zoneSuffix?: 'a' | 'b' | 'c';
  regionHint?: string;
  ports?: string[];
}

export interface MappedDrawioItem {
  cellId: string;
  originalLabel: string;
  logicalName: string;
  targetType: TerraformTargetType;
  confidence: MappingConfidence;
  cidr?: string;
  parentCellId?: string;
  provider: DrawioCloud | 'skip';
  specs?: ExtractedResourceSpecs;
  isContainerShape?: boolean;
}

export interface DrawioConvertConfig {
  defaultCloud: DrawioCloud;
  projectName: string;
  environment: 'prod' | 'staging' | 'dev';
  gcpRegion: string;
  alicloudRegion: string;
  defaultVpcCidr: string;
  includeBackend: boolean;
}

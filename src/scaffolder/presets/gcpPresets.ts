import { VirtualFileMap } from '../../engine/types';
import { ScaffolderConfig } from '../types';

function deriveSubnetCidrs(vpcCidr: string): { app: string; data: string; pods: string; svcs: string } {
  const parts = vpcCidr.split('/')[0].split('.');
  const a = parts[0] || '10';
  const b = parts[1] || '20';
  return {
    app: `${a}.${b}.10.0/24`,
    data: `${a}.${b}.20.0/24`,
    pods: `${a}.${b === '20' ? '21' : '121'}.0.0/16`,
    svcs: `${a}.${b === '20' ? '22' : '122'}.0.0/20`,
  };
}

export function generateGcpBlueprint(config: ScaffolderConfig): VirtualFileMap {
  const envDir = `envs/${config.environment}`;
  const slug = config.projectName.toLowerCase().replace(/[^a-z0-9-]/g, '-') || 'acme-cloud';
  const cidrs = deriveSubnetCidrs(config.vpcCidr);
  const files: VirtualFileMap = {};
  const isServerless = config.presetId === 'gcp-serverless-stack';

  files[`${envDir}/backend.tf`] = `terraform {
  required_version = ">= 1.6.0"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }

  backend "gcs" {
    bucket = "${slug}-tfstate-${config.environment}"
    prefix = "landing-zone/${config.environment}"
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}
`;

  files[`${envDir}/variables.tf`] = `variable "project_id" {
  description = "GCP Project ID target"
  type        = string
}

variable "region" {
  description = "Primary GCP region"
  type        = string
  default     = "${config.region}"
}

variable "environment" {
  description = "Deployment environment"
  type        = string
  default     = "${config.environment}"
}

variable "app_subnet_cidr" {
  description = "Primary application subnet CIDR"
  type        = string
  default     = "${cidrs.app}"
}
`;

  files[`${envDir}/terraform.tfvars.example`] = `project_id      = "${slug}-${config.environment}-01"
region          = "${config.region}"
environment     = "${config.environment}"
app_subnet_cidr = "${cidrs.app}"
`;

  // Module: VPC
  files['modules/vpc/variables.tf'] = `variable "name_prefix" { type = string }
variable "region" { type = string }
variable "app_subnet_cidr" { type = string }
`;

  files['modules/vpc/main.tf'] = `resource "google_compute_network" "main" {
  name                    = "\${var.name_prefix}-vpc"
  auto_create_subnetworks = false
  routing_mode            = "REGIONAL"
}

resource "google_compute_subnetwork" "app" {
  name                     = "\${var.name_prefix}-app-subnet"
  ip_cidr_range            = var.app_subnet_cidr
  region                   = var.region
  network                  = google_compute_network.main.id
  private_ip_google_access = true

  secondary_ip_range {
    range_name    = "pods"
    ip_cidr_range = "${cidrs.pods}"
  }

  secondary_ip_range {
    range_name    = "services"
    ip_cidr_range = "${cidrs.svcs}"
  }
}

resource "google_compute_firewall" "allow_iap_ssh" {
  name      = "\${var.name_prefix}-allow-iap-ssh"
  network   = google_compute_network.main.id
  direction = "INGRESS"

  allow {
    protocol = "tcp"
    ports    = ["22"]
  }

  source_ranges = ["35.235.240.0/20"]
  target_tags   = ["iap-ssh"]
}

resource "google_compute_firewall" "allow_internal" {
  name      = "\${var.name_prefix}-allow-internal"
  network   = google_compute_network.main.id
  direction = "INGRESS"

  allow {
    protocol = "tcp"
    ports    = ["443", "8080"]
  }

  source_ranges = [var.app_subnet_cidr]
}
${
  config.enableNatGateway
    ? `
resource "google_compute_router" "nat_router" {
  name    = "\${var.name_prefix}-router"
  region  = var.region
  network = google_compute_network.main.id
}

resource "google_compute_router_nat" "nat" {
  name                               = "\${var.name_prefix}-cloud-nat"
  router                             = google_compute_router.nat_router.name
  region                             = var.region
  nat_ip_allocate_option             = "AUTO_ONLY"
  source_subnetwork_ip_ranges_to_nat = "ALL_SUBNETWORKS_ALL_IP_RANGES"
}
`
    : ''
}`;

  files['modules/vpc/outputs.tf'] = `output "network_id" {
  value = google_compute_network.main.id
}

output "app_subnet_id" {
  value = google_compute_subnetwork.app.id
}
`;

  const mainCalls: string[] = [
    `locals {
  name_prefix = "${slug}-${config.environment}"
}

module "vpc" {
  source          = "../../modules/vpc"
  name_prefix     = local.name_prefix
  region          = var.region
  app_subnet_cidr = var.app_subnet_cidr
}`,
  ];

  const rootOutputs: string[] = [
    `output "vpc_id" {
  description = "Main VPC network ID"
  value       = module.vpc.network_id
}`,
  ];

  // Workload module: GKE or Cloud Run Serverless
  if (isServerless) {
    files['modules/serverless/variables.tf'] = `variable "name_prefix" { type = string }
variable "region" { type = string }
variable "network_id" { type = string }
`;
    files['modules/serverless/main.tf'] = `resource "google_vpc_access_connector" "connector" {
  name          = "\${var.name_prefix}-vpc-conn"
  region        = var.region
  network       = var.network_id
  ip_cidr_range = "10.8.0.0/28"
}

resource "google_service_account" "run_sa" {
  account_id   = "cloudrun-runtime"
  display_name = "Cloud Run Least-Privilege Service Account"
}

resource "google_cloud_run_v2_service" "api" {
  name     = "\${var.name_prefix}-api"
  location = var.region
  ingress  = "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER"

  template {
    service_account = google_service_account.run_sa.email

    vpc_access {
      connector = google_vpc_access_connector.connector.id
      egress    = "PRIVATE_RANGES_ONLY"
    }

    containers {
      image = "us-docker.pkg.dev/cloudrun/container/hello"
    }
  }
}

resource "google_compute_security_policy" "waf" {
  name = "\${var.name_prefix}-cloud-armor"

  rule {
    action   = "allow"
    priority = 2147483647
    match {
      versioned_expr = "SRC_IPS_V1"
      config {
        src_ip_ranges = ["*"]
      }
    }
  }
}

resource "google_compute_global_forwarding_rule" "https_lb" {
  name       = "\${var.name_prefix}-https-lb"
  port_range = "443"
}
`;
    files['modules/serverless/outputs.tf'] = `output "service_uri" {
  value = google_cloud_run_v2_service.api.uri
}
`;
    mainCalls.push(`module "serverless" {
  source      = "../../modules/serverless"
  name_prefix = local.name_prefix
  region      = var.region
  network_id  = module.vpc.network_id
}`);
    rootOutputs.push(`output "cloud_run_uri" {
  description = "Cloud Run service endpoint"
  value       = module.serverless.service_uri
}`);
  } else if (config.enableKubernetes) {
    files['modules/gke/variables.tf'] = `variable "name_prefix" { type = string }
variable "region" { type = string }
variable "network_id" { type = string }
variable "subnet_id" { type = string }
`;
    files['modules/gke/main.tf'] = `resource "google_service_account" "gke_nodes" {
  account_id   = "gke-node-sa"
  display_name = "GKE Minimal Node Service Account"
}

resource "google_container_cluster" "primary" {
  name                     = "\${var.name_prefix}-gke"
  location                 = var.region
  network                  = var.network_id
  subnetwork               = var.subnet_id
  remove_default_node_pool = true
  initial_node_count       = 1

  ip_allocation_policy {
    cluster_secondary_range_name  = "pods"
    services_secondary_range_name = "services"
  }

  private_cluster_config {
    enable_private_nodes    = true
    enable_private_endpoint = false
    master_ipv4_cidr_block  = "172.16.0.0/28"
  }
}

resource "google_container_node_pool" "general" {
  name       = "general-pool"
  location   = var.region
  cluster    = google_container_cluster.primary.id
  node_count = ${config.highAvailability ? 2 : 1}

  node_config {
    machine_type    = "e2-standard-2"
    service_account = google_service_account.gke_nodes.email
    oauth_scopes    = ["https://www.googleapis.com/auth/cloud-platform"]
  }
}
`;
    files['modules/gke/outputs.tf'] = `output "cluster_name" {
  value = google_container_cluster.primary.name
}
`;
    mainCalls.push(`module "gke" {
  source      = "../../modules/gke"
  name_prefix = local.name_prefix
  region      = var.region
  network_id  = module.vpc.network_id
  subnet_id   = module.vpc.app_subnet_id
}`);
    rootOutputs.push(`output "gke_cluster_name" {
  description = "Private GKE cluster name"
  value       = module.gke.cluster_name
}`);
  }

  if (config.enableDatabase) {
    files['modules/cloudsql/variables.tf'] = `variable "name_prefix" { type = string }
variable "region" { type = string }
variable "network_id" { type = string }
`;
    files['modules/cloudsql/main.tf'] = `resource "google_compute_global_address" "private_ip_range" {
  name          = "\${var.name_prefix}-sql-peering"
  purpose       = "VPC_PEERING"
  address_type  = "INTERNAL"
  prefix_length = 16
  network       = var.network_id
}

resource "google_service_networking_connection" "private_vpc_connection" {
  network                 = var.network_id
  service                 = "servicenetworking.googleapis.com"
  reserved_peering_ranges = [google_compute_global_address.private_ip_range.name]
}

resource "google_sql_database_instance" "postgres" {
  name                = "\${var.name_prefix}-pg"
  database_version    = "POSTGRES_16"
  region              = var.region
  deletion_protection = ${config.environment === 'prod' ? 'true' : 'false'}
  depends_on          = [google_service_networking_connection.private_vpc_connection]

  settings {
    tier              = "${config.highAvailability ? 'db-custom-2-7680' : 'db-f1-micro'}"
    availability_type = "${config.highAvailability ? 'REGIONAL' : 'ZONAL'}"

    ip_configuration {
      ipv4_enabled    = false
      private_network = var.network_id
      require_ssl     = true
    }

    backup_configuration {
      enabled                        = true
      point_in_time_recovery_enabled = ${config.highAvailability ? 'true' : 'false'}
    }
  }
}
`;
    files['modules/cloudsql/outputs.tf'] = `output "private_ip_address" {
  value = google_sql_database_instance.postgres.private_ip_address
}
`;
    mainCalls.push(`module "cloudsql" {
  source      = "../../modules/cloudsql"
  name_prefix = local.name_prefix
  region      = var.region
  network_id  = module.vpc.network_id
}`);
    rootOutputs.push(`output "cloudsql_private_ip" {
  description = "Private IP of Cloud SQL PostgreSQL"
  value       = module.cloudsql.private_ip_address
}`);
  }

  if (config.enableObjectStorage) {
    files['modules/gcs/variables.tf'] = `variable "name_prefix" { type = string }
variable "region" { type = string }
`;
    files['modules/gcs/main.tf'] = `resource "google_kms_key_ring" "storage_ring" {
  name     = "\${var.name_prefix}-keyring"
  location = var.region
}

resource "google_kms_crypto_key" "storage_key" {
  name     = "\${var.name_prefix}-bucket-key"
  key_ring = google_kms_key_ring.storage_ring.id
}

resource "google_storage_bucket" "assets" {
  name                        = "\${var.name_prefix}-assets-bucket"
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"

  versioning {
    enabled = true
  }

  encryption {
    default_kms_key_name = google_kms_crypto_key.storage_key.id
  }
}
`;
    files['modules/gcs/outputs.tf'] = `output "bucket_name" {
  value = google_storage_bucket.assets.name
}
`;
    mainCalls.push(`module "gcs" {
  source      = "../../modules/gcs"
  name_prefix = local.name_prefix
  region      = var.region
}`);
  }

  files[`${envDir}/main.tf`] = mainCalls.join('\n\n') + '\n';
  files[`${envDir}/outputs.tf`] = rootOutputs.join('\n\n') + '\n';
  files['README.md'] = `# ${config.projectName}: Google Cloud Landing Zone (${config.environment})

Generated by **TerraLens** (Zero-Upload Terraform Studio).

## Quickstart
\`\`\`bash
cd ${envDir}
cp terraform.tfvars.example terraform.tfvars
terraform init
terraform plan
\`\`\`
`;

  return files;
}

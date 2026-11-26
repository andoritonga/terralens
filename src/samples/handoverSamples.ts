import { VirtualFileMap } from '../engine/types';

export interface HandoverSample {
  id: string;
  label: { id: string; en: string };
  badge: string;
  files: VirtualFileMap;
}

export const HANDOVER_SAMPLES: HandoverSample[] = [
  {
    id: 'gcp-enterprise-handover',
    badge: 'GCP Multi-Env',
    label: {
      id: 'Handover GCP Enterprise (Prod/Dev + GKE + Cloud SQL)',
      en: 'GCP Enterprise Handover (Prod/Dev + GKE + Cloud SQL)',
    },
    files: {
      'envs/prod/backend.tf': `terraform {
  required_version = ">= 1.5.0"
  backend "gcs" {
    bucket = "client-a-tfstate-prod"
    prefix = "core-infra/prod"
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}
`,
      'envs/prod/variables.tf': `variable "project_id" {
  description = "GCP Production Project ID"
  type        = string
}

variable "region" {
  type    = string
  default = "asia-southeast2"
}

variable "subnet_cidr" {
  type    = string
  default = "10.10.10.0/24"
}
`,
      'envs/prod/terraform.tfvars': `project_id  = "finpay-prod-419201"
region      = "asia-southeast2"
subnet_cidr = "10.10.16.0/24"
`,
      'envs/prod/main.tf': `locals {
  prefix = "finpay-prod"
}

module "network" {
  source      = "../../modules/vpc"
  name_prefix = local.prefix
  region      = var.region
  subnet_cidr = var.subnet_cidr
}

module "gke_core" {
  source      = "../../modules/gke"
  name_prefix = local.prefix
  region      = var.region
  network_id  = module.network.network_id
  subnet_id   = module.network.subnet_id
}

resource "google_sql_database_instance" "ledger_db" {
  name             = "\${local.prefix}-ledger-pg"
  database_version = "POSTGRES_15"
  region           = var.region

  settings {
    tier = "db-custom-4-15360"
    ip_configuration {
      ipv4_enabled    = true
      private_network = module.network.network_id
      authorized_networks {
        name  = "legacy-office"
        value = "0.0.0.0/0"
      }
    }
  }
}

resource "google_storage_bucket" "invoices" {
  name     = "\${local.prefix}-invoices-raw"
  location = "ASIA-SOUTHEAST2"
}

module "cloud_armor_waf" {
  source  = "terraform-google-modules/cloud-armor/google"
  version = "~> 2.0"
  name    = "\${local.prefix}-waf"
}
`,
      'envs/prod/outputs.tf': `output "vpc_id" {
  value = module.network.network_id
}

output "gke_endpoint" {
  value = module.gke_core.cluster_name
}
`,
      'envs/dev/main.tf': `provider "google" {
  project = "finpay-dev-419201"
  region  = "asia-southeast2"
}

module "network_dev" {
  source      = "../../modules/vpc"
  name_prefix = "finpay-dev"
  region      = "asia-southeast2"
  subnet_cidr = "10.99.10.0/24"
}
`,
      'modules/vpc/variables.tf': `variable "name_prefix" { type = string }
variable "region" { type = string }
variable "subnet_cidr" { type = string }
`,
      'modules/vpc/main.tf': `resource "google_compute_network" "main" {
  name                    = "\${var.name_prefix}-vpc"
  auto_create_subnetworks = false
}

resource "google_compute_subnetwork" "app" {
  name          = "\${var.name_prefix}-app-sub"
  ip_cidr_range = var.subnet_cidr
  region        = var.region
  network       = google_compute_network.main.id
}

resource "google_compute_firewall" "ssh_legacy" {
  name      = "\${var.name_prefix}-allow-ssh"
  network   = google_compute_network.main.id
  direction = "INGRESS"

  allow {
    protocol = "tcp"
    ports    = ["22"]
  }

  source_ranges = ["0.0.0.0/0"]
}

resource "google_compute_router" "router" {
  name    = "\${var.name_prefix}-router"
  region  = var.region
  network = google_compute_network.main.id
}

resource "google_compute_router_nat" "nat" {
  name                               = "\${var.name_prefix}-nat"
  router                             = google_compute_router.router.name
  region                             = var.region
  nat_ip_allocate_option             = "AUTO_ONLY"
  source_subnetwork_ip_ranges_to_nat = "ALL_SUBNETWORKS_ALL_IP_RANGES"
}
`,
      'modules/vpc/outputs.tf': `output "network_id" { value = google_compute_network.main.id }
output "subnet_id" { value = google_compute_subnetwork.app.id }
`,
      'modules/gke/variables.tf': `variable "name_prefix" { type = string }
variable "region" { type = string }
variable "network_id" { type = string }
variable "subnet_id" { type = string }
`,
      'modules/gke/main.tf': `resource "google_container_cluster" "primary" {
  name       = "\${var.name_prefix}-gke"
  location   = var.region
  network    = var.network_id
  subnetwork = var.subnet_id
}

resource "google_container_node_pool" "app" {
  name       = "app-pool"
  location   = var.region
  cluster    = google_container_cluster.primary.id
  node_count = 3
}
`,
      'modules/gke/outputs.tf': `output "cluster_name" { value = google_container_cluster.primary.name }
`,
    },
  },
  {
    id: 'alicloud-jakarta-handover',
    badge: 'Alibaba Cloud',
    label: {
      id: 'Handover Alibaba Cloud Jakarta (ACK + RDS + OSS + ECS)',
      en: 'Alibaba Cloud Jakarta Handover (ACK + RDS + OSS + ECS)',
    },
    files: {
      'main.tf': `terraform {
  required_version = ">= 1.4.0"
  backend "oss" {
    bucket = "tokonusantara-tfstate"
    prefix = "jakarta-prod"
    region = "ap-southeast-5"
  }
}

provider "alicloud" {
  region = var.region
}

resource "alicloud_vpc" "core" {
  vpc_name   = "toko-jkt-vpc"
  cidr_block = "10.50.0.0/16"
}

resource "alicloud_vswitch" "app_zone_a" {
  vswitch_name = "vsw-app-jkt-a"
  vpc_id       = alicloud_vpc.core.id
  cidr_block   = "10.50.10.0/24"
  zone_id      = "ap-southeast-5a"
}

resource "alicloud_vswitch" "data_zone_b" {
  vswitch_name = "vsw-data-jkt-b"
  vpc_id       = alicloud_vpc.core.id
  cidr_block   = "10.50.20.0/24"
  zone_id      = "ap-southeast-5b"
}

resource "alicloud_security_group" "web_sg" {
  security_group_name = "toko-web-sg"
  vpc_id              = alicloud_vpc.core.id
}

resource "alicloud_security_group_rule" "allow_ssh_public" {
  type              = "ingress"
  ip_protocol       = "tcp"
  policy            = "accept"
  port_range        = "22/22"
  priority          = 1
  security_group_id = alicloud_security_group.web_sg.id
  cidr_ip           = "0.0.0.0/0"
}

resource "alicloud_alb_load_balancer" "ingress" {
  load_balancer_name = "toko-alb-jkt"
  vpc_id             = alicloud_vpc.core.id
  address_type       = "Internet"
}

resource "alicloud_cs_managed_kubernetes" "ack_prod" {
  name         = "toko-ack-jkt"
  cluster_spec = "ack.pro.small"
  vswitch_ids  = [alicloud_vswitch.app_zone_a.id]
}

resource "alicloud_instance" "bastion" {
  instance_name   = "toko-bastion"
  instance_type   = "ecs.t6-c1m2.large"
  vswitch_id      = alicloud_vswitch.app_zone_a.id
  security_groups = [alicloud_security_group.web_sg.id]
}

resource "alicloud_db_instance" "orders_rds" {
  engine           = "PostgreSQL"
  engine_version   = "15.0"
  instance_type    = "pg.n2.2c.2m"
  db_instance_name = "toko-orders-rds"
  vpc_id           = alicloud_vpc.core.id
  vswitch_id       = alicloud_vswitch.data_zone_b.id
  security_ips     = ["0.0.0.0/0"]
}

resource "alicloud_oss_bucket" "media" {
  bucket = "toko-media-cdn"
  acl    = "public-read"
}
`,
      'variables.tf': `variable "region" {
  type    = string
  default = "ap-southeast-5"
}

variable "env" {
  type        = string
  description = "Environment label"
}
`,
      'terraform.tfvars': `region = "ap-southeast-5"
env    = "production"
`,
      'outputs.tf': `output "ack_cluster_id" {
  value = alicloud_cs_managed_kubernetes.ack_prod.id
}
output "rds_conn" {
  value = alicloud_db_instance.orders_rds.connection_string
}
`,
    },
  },
  {
    id: 'hybrid-gcp-alicloud-aws',
    badge: 'Multi-Cloud',
    label: {
      id: 'Arsitektur Hybrid: GCP + Alibaba Cloud + AWS/Azure Badges',
      en: 'Hybrid Multi-Cloud: GCP + Alibaba Cloud + AWS/Azure Badges',
    },
    files: {
      'main.tf': `provider "google" {
  project = "hybrid-core-01"
  region  = "asia-southeast2"
}

provider "alicloud" {
  region = "ap-southeast-5"
}

resource "google_compute_network" "gcp_hub" {
  name                    = "gcp-analytics-hub"
  auto_create_subnetworks = false
}

resource "google_compute_subnetwork" "gcp_bi" {
  name          = "bi-subnet"
  ip_cidr_range = "10.10.1.0/24"
  region        = "asia-southeast2"
  network       = google_compute_network.gcp_hub.id
}

resource "google_cloud_run_v2_service" "ingest_api" {
  name       = "data-ingest-api"
  location   = "asia-southeast2"
  depends_on = [alicloud_db_instance.core_pg]
}

resource "google_bigquery_dataset" "warehouse" {
  dataset_id = "enterprise_dw"
  location   = "asia-southeast2"
  depends_on = [google_cloud_run_v2_service.ingest_api]
}

resource "alicloud_vpc" "ali_spoke" {
  vpc_name   = "ali-commerce-spoke"
  cidr_block = "10.40.0.0/16"
}

resource "alicloud_vswitch" "ali_app" {
  vswitch_name = "ali-app-vsw"
  vpc_id       = alicloud_vpc.ali_spoke.id
  cidr_block   = "10.40.10.0/24"
}

resource "alicloud_db_instance" "core_pg" {
  engine         = "PostgreSQL"
  vpc_id         = alicloud_vpc.ali_spoke.id
  vswitch_id     = alicloud_vswitch.ali_app.id
  security_ips   = ["10.40.10.0/24"]
}

resource "aws_s3_bucket" "archive_replica" {
  bucket = "cross-cloud-dr-archive"
}
`,
    },
  },
];

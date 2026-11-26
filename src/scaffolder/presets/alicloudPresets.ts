import { VirtualFileMap } from '../../engine/types';
import { ScaffolderConfig } from '../types';

function deriveVswitchCidrs(vpcCidr: string): { app: string; data: string } {
  const parts = vpcCidr.split('/')[0].split('.');
  const a = parts[0] || '10';
  const b = parts[1] || '30';
  return {
    app: `${a}.${b}.10.0/24`,
    data: `${a}.${b}.20.0/24`,
  };
}

export function generateAlicloudBlueprint(config: ScaffolderConfig): VirtualFileMap {
  const envDir = `envs/${config.environment}`;
  const slug = config.projectName.toLowerCase().replace(/[^a-z0-9-]/g, '-') || 'acme-ali';
  const cidrs = deriveVswitchCidrs(config.vpcCidr);
  const files: VirtualFileMap = {};
  const isThreeTier = config.presetId === 'alicloud-3tier-ecs';

  files[`${envDir}/backend.tf`] = `terraform {
  required_version = ">= 1.6.0"

  required_providers {
    alicloud = {
      source  = "aliyun/alicloud"
      version = "~> 1.230"
    }
  }

  backend "oss" {
    bucket = "${slug}-tfstate-${config.environment}"
    prefix = "landing-zone/${config.environment}"
    region = "${config.region}"
  }
}

provider "alicloud" {
  region = var.region
}
`;

  files[`${envDir}/variables.tf`] = `variable "region" {
  description = "Primary Alibaba Cloud region (e.g. ap-southeast-5 Jakarta)"
  type        = string
  default     = "${config.region}"
}

variable "environment" {
  description = "Deployment environment"
  type        = string
  default     = "${config.environment}"
}

variable "vpc_cidr" {
  description = "VPC CIDR block"
  type        = string
  default     = "${config.vpcCidr}"
}

variable "app_vswitch_cidr" {
  description = "Application VSwitch CIDR"
  type        = string
  default     = "${cidrs.app}"
}

variable "data_vswitch_cidr" {
  description = "Database VSwitch CIDR"
  type        = string
  default     = "${cidrs.data}"
}
`;

  files[`${envDir}/terraform.tfvars.example`] = `region            = "${config.region}"
environment       = "${config.environment}"
vpc_cidr          = "${config.vpcCidr}"
app_vswitch_cidr  = "${cidrs.app}"
data_vswitch_cidr = "${cidrs.data}"
`;

  // Module: VPC + VSwitches + Security Group + NAT
  files['modules/vpc/variables.tf'] = `variable "name_prefix" { type = string }
variable "region" { type = string }
variable "vpc_cidr" { type = string }
variable "app_vswitch_cidr" { type = string }
variable "data_vswitch_cidr" { type = string }
`;

  files['modules/vpc/main.tf'] = `resource "alicloud_vpc" "main" {
  vpc_name   = "\${var.name_prefix}-vpc"
  cidr_block = var.vpc_cidr
}

resource "alicloud_vswitch" "app" {
  vswitch_name = "\${var.name_prefix}-app-vsw"
  vpc_id       = alicloud_vpc.main.id
  cidr_block   = var.app_vswitch_cidr
  zone_id      = "\${var.region}a"
}

resource "alicloud_vswitch" "data" {
  vswitch_name = "\${var.name_prefix}-data-vsw"
  vpc_id       = alicloud_vpc.main.id
  cidr_block   = var.data_vswitch_cidr
  zone_id      = "\${var.region}${config.highAvailability ? 'b' : 'a'}"
}

resource "alicloud_security_group" "internal" {
  security_group_name = "\${var.name_prefix}-internal-sg"
  vpc_id              = alicloud_vpc.main.id
}

resource "alicloud_security_group_rule" "allow_vpc_https" {
  type              = "ingress"
  ip_protocol       = "tcp"
  policy            = "accept"
  port_range        = "443/443"
  priority          = 1
  security_group_id = alicloud_security_group.internal.id
  cidr_ip           = var.vpc_cidr
}
${
  config.enableNatGateway
    ? `
resource "alicloud_eip_address" "nat_eip" {
  address_name         = "\${var.name_prefix}-nat-eip"
  bandwidth            = "10"
  internet_charge_type = "PayByTraffic"
}

resource "alicloud_nat_gateway" "main" {
  vpc_id           = alicloud_vpc.main.id
  nat_gateway_name = "\${var.name_prefix}-nat"
  vswitch_id       = alicloud_vswitch.app.id
  nat_type         = "Enhanced"
  payment_type     = "PayAsYouGo"
}

resource "alicloud_eip_association" "nat_assoc" {
  allocation_id = alicloud_eip_address.nat_eip.id
  instance_id   = alicloud_nat_gateway.main.id
}
`
    : ''
}`;

  files['modules/vpc/outputs.tf'] = `output "vpc_id" { value = alicloud_vpc.main.id }
output "app_vswitch_id" { value = alicloud_vswitch.app.id }
output "data_vswitch_id" { value = alicloud_vswitch.data.id }
output "security_group_id" { value = alicloud_security_group.internal.id }
`;

  const mainCalls: string[] = [
    `locals {
  name_prefix = "${slug}-${config.environment}"
}

module "vpc" {
  source            = "../../modules/vpc"
  name_prefix       = local.name_prefix
  region            = var.region
  vpc_cidr          = var.vpc_cidr
  app_vswitch_cidr  = var.app_vswitch_cidr
  data_vswitch_cidr = var.data_vswitch_cidr
}`,
  ];

  const rootOutputs: string[] = [
    `output "vpc_id" {
  description = "Alibaba Cloud VPC ID"
  value       = module.vpc.vpc_id
}`,
  ];

  if (isThreeTier) {
    files['modules/ecs/variables.tf'] = `variable "name_prefix" { type = string }
variable "app_vswitch_id" { type = string }
variable "data_vswitch_id" { type = string }
variable "vpc_id" { type = string }
variable "security_group_id" { type = string }
`;
    files['modules/ecs/main.tf'] = `resource "alicloud_alb_load_balancer" "web_alb" {
  load_balancer_name     = "\${var.name_prefix}-alb"
  vpc_id                 = var.vpc_id
  address_type           = "Internet"
  address_ip_version     = "IPv4"
  load_balancer_edition  = "Standard"

  zone_mappings {
    vswitch_id = var.app_vswitch_id
    zone_id    = "${config.region}a"
  }
  zone_mappings {
    vswitch_id = var.data_vswitch_id
    zone_id    = "${config.region}${config.highAvailability ? 'b' : 'a'}"
  }
}

resource "alicloud_instance" "app_node" {
  instance_name         = "\${var.name_prefix}-app-01"
  instance_type         = "ecs.g7.large"
  image_id              = "ubuntu_22_04_x64_20G_alibase_20240508.vhd"
  vswitch_id            = var.app_vswitch_id
  security_groups       = [var.security_group_id]
  system_disk_category  = "cloud_essd"
  system_disk_encrypted = true
}
`;
    files['modules/ecs/outputs.tf'] = `output "alb_dns_name" {
  value = alicloud_alb_load_balancer.web_alb.dns_name
}
`;
    mainCalls.push(`module "ecs" {
  source            = "../../modules/ecs"
  name_prefix       = local.name_prefix
  vpc_id            = module.vpc.vpc_id
  app_vswitch_id    = module.vpc.app_vswitch_id
  data_vswitch_id   = module.vpc.data_vswitch_id
  security_group_id = module.vpc.security_group_id
}`);
    rootOutputs.push(`output "alb_dns" {
  description = "ALB DNS Endpoint"
  value       = module.ecs.alb_dns_name
}`);
  } else if (config.enableKubernetes) {
    files['modules/ack/variables.tf'] = `variable "name_prefix" { type = string }
variable "vpc_id" { type = string }
variable "app_vswitch_id" { type = string }
`;
    files['modules/ack/main.tf'] = `resource "alicloud_cs_managed_kubernetes" "ack" {
  name                  = "\${var.name_prefix}-ack"
  cluster_spec          = "ack.pro.small"
  vswitch_ids           = [var.app_vswitch_id]
  pod_cidr              = "172.20.0.0/16"
  service_cidr          = "172.21.0.0/20"
  slb_internet_enabled  = false
  deletion_protection   = ${config.environment === 'prod' ? 'true' : 'false'}
}

resource "alicloud_cs_kubernetes_node_pool" "workers" {
  node_pool_name = "general-workers"
  cluster_id     = alicloud_cs_managed_kubernetes.ack.id
  vswitch_ids    = [var.app_vswitch_id]
  instance_types = ["ecs.g7.large"]
  desired_size   = ${config.highAvailability ? 3 : 2}
}
`;
    files['modules/ack/outputs.tf'] = `output "ack_cluster_id" {
  value = alicloud_cs_managed_kubernetes.ack.id
}
`;
    mainCalls.push(`module "ack" {
  source         = "../../modules/ack"
  name_prefix    = local.name_prefix
  vpc_id         = module.vpc.vpc_id
  app_vswitch_id = module.vpc.app_vswitch_id
}`);
    rootOutputs.push(`output "ack_cluster_id" {
  description = "Managed ACK Cluster ID"
  value       = module.ack.ack_cluster_id
}`);
  }

  if (config.enableDatabase) {
    files['modules/rds/variables.tf'] = `variable "name_prefix" { type = string }
variable "vpc_id" { type = string }
variable "data_vswitch_id" { type = string }
variable "app_vswitch_cidr" { type = string }
`;
    files['modules/rds/main.tf'] = `resource "alicloud_db_instance" "postgres" {
  engine               = "PostgreSQL"
  engine_version       = "16.0"
  instance_type        = "pg.n2.2c.2m"
  instance_storage     = 100
  instance_charge_type = "Postpaid"
  db_instance_name     = "\${var.name_prefix}-rds"
  vpc_id               = var.vpc_id
  vswitch_id           = var.data_vswitch_id
  security_ips         = [var.app_vswitch_cidr]
}
`;
    files['modules/rds/outputs.tf'] = `output "rds_connection_string" {
  value = alicloud_db_instance.postgres.connection_string
}
`;
    mainCalls.push(`module "rds" {
  source           = "../../modules/rds"
  name_prefix      = local.name_prefix
  vpc_id           = module.vpc.vpc_id
  data_vswitch_id  = module.vpc.data_vswitch_id
  app_vswitch_cidr = var.app_vswitch_cidr
}`);
    rootOutputs.push(`output "rds_endpoint" {
  description = "Private ApsaraDB RDS endpoint"
  value       = module.rds.rds_connection_string
}`);
  }

  if (config.enableObjectStorage) {
    files['modules/oss/variables.tf'] = `variable "name_prefix" { type = string }
`;
    files['modules/oss/main.tf'] = `resource "alicloud_kms_key" "oss_key" {
  description             = "CMK for OSS bucket encryption"
  pending_window_in_days  = 7
}

resource "alicloud_oss_bucket" "assets" {
  bucket = "\${var.name_prefix}-assets-oss"
  acl    = "private"

  server_side_encryption_rule {
    sse_algorithm = "AES256"
  }

  versioning {
    status = "Enabled"
  }
}
`;
    files['modules/oss/outputs.tf'] = `output "oss_bucket_name" {
  value = alicloud_oss_bucket.assets.bucket
}
`;
    mainCalls.push(`module "oss" {
  source      = "../../modules/oss"
  name_prefix = local.name_prefix
}`);
  }

  files[`${envDir}/main.tf`] = mainCalls.join('\n\n') + '\n';
  files[`${envDir}/outputs.tf`] = rootOutputs.join('\n\n') + '\n';
  files['README.md'] = `# ${config.projectName}: Alibaba Cloud Landing Zone (${config.environment})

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

import { generateAlicloudBlueprint } from './presets/alicloudPresets';
import { generateGcpBlueprint } from './presets/gcpPresets';
import { GeneratedBlueprint, PresetDefinition, ScaffolderConfig } from './types';

export const SCAFFOLDER_PRESETS: PresetDefinition[] = [
  {
    id: 'gcp-gke-landing-zone',
    cloud: 'gcp',
    defaultRegion: 'asia-southeast2',
    defaultCidr: '10.20.0.0/16',
    regions: ['asia-southeast2', 'asia-southeast1', 'us-central1', 'europe-west1'],
    title: {
      id: 'GCP Enterprise GKE Landing Zone',
      en: 'GCP Enterprise GKE Landing Zone',
    },
    summary: {
      id: 'VPC Custom + Subnet Sekunder Pod/Svc + Cloud NAT + Firewall IAP + Private GKE + Private Cloud SQL + GCS KMS',
      en: 'Custom VPC + Secondary Pod/Svc Subnets + Cloud NAT + IAP Firewall + Private GKE + Private Cloud SQL + KMS GCS',
    },
  },
  {
    id: 'gcp-serverless-stack',
    cloud: 'gcp',
    defaultRegion: 'asia-southeast2',
    defaultCidr: '10.24.0.0/16',
    regions: ['asia-southeast2', 'asia-southeast1', 'us-central1'],
    title: {
      id: 'GCP Cloud Run + Cloud Armor WAF Stack',
      en: 'GCP Cloud Run + Cloud Armor WAF Stack',
    },
    summary: {
      id: 'VPC + VPC Access Connector + Cloud Run v2 + HTTPS LB + Cloud Armor WAF + Private Cloud SQL',
      en: 'VPC + VPC Access Connector + Cloud Run v2 + HTTPS LB + Cloud Armor WAF + Private Cloud SQL',
    },
  },
  {
    id: 'alicloud-ack-landing-zone',
    cloud: 'alicloud',
    defaultRegion: 'ap-southeast-5',
    defaultCidr: '10.30.0.0/16',
    regions: ['ap-southeast-5', 'ap-southeast-1', 'ap-southeast-3', 'cn-hongkong'],
    title: {
      id: 'Alibaba Cloud ACK Enterprise Landing Zone',
      en: 'Alibaba Cloud ACK Enterprise Landing Zone',
    },
    summary: {
      id: 'VPC + Multi-Zone VSwitch + NAT EIP + Security Group Ketat + Private ACK + Private RDS + OSS AES256',
      en: 'VPC + Multi-Zone VSwitches + NAT EIP + Strict SG + Private ACK + Private RDS + AES256 OSS',
    },
  },
  {
    id: 'alicloud-3tier-ecs',
    cloud: 'alicloud',
    defaultRegion: 'ap-southeast-5',
    defaultCidr: '10.32.0.0/16',
    regions: ['ap-southeast-5', 'ap-southeast-1', 'ap-southeast-3'],
    title: {
      id: 'Alibaba Cloud 3-Tier ALB + ECS + RDS Stack',
      en: 'Alibaba Cloud 3-Tier ALB + ECS + RDS Stack',
    },
    summary: {
      id: 'VPC + VSwitch App/Data + ALB Load Balancer + Encrypted ECS + Private ApsaraDB RDS + OSS',
      en: 'VPC + App/Data VSwitches + ALB Load Balancer + Encrypted ECS + Private ApsaraDB RDS + OSS',
    },
  },
];

export function generateLandingZoneFiles(config: ScaffolderConfig): GeneratedBlueprint {
  const files =
    config.cloud === 'gcp'
      ? generateGcpBlueprint(config)
      : generateAlicloudBlueprint(config);
  const slug = config.projectName.toLowerCase().replace(/[^a-z0-9-]/g, '-') || 'terralens-blueprint';
  return {
    files,
    rootDirectory: `envs/${config.environment}`,
    archiveFilename: `${slug}-${config.cloud}-${config.environment}-terraform.zip`,
  };
}

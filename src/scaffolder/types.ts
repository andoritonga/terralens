import { VirtualFileMap } from '../engine/types';

export type ScaffolderCloud = 'gcp' | 'alicloud';

export type ScaffolderPresetId =
  | 'gcp-gke-landing-zone'
  | 'gcp-serverless-stack'
  | 'alicloud-ack-landing-zone'
  | 'alicloud-3tier-ecs';

export interface ScaffolderConfig {
  cloud: ScaffolderCloud;
  presetId: ScaffolderPresetId;
  projectName: string;
  environment: 'prod' | 'staging' | 'dev';
  region: string;
  vpcCidr: string;
  enableKubernetes: boolean;
  enableDatabase: boolean;
  enableObjectStorage: boolean;
  enableNatGateway: boolean;
  highAvailability: boolean;
}

export interface PresetDefinition {
  id: ScaffolderPresetId;
  cloud: ScaffolderCloud;
  defaultRegion: string;
  defaultCidr: string;
  regions: string[];
  title: { id: string; en: string };
  summary: { id: string; en: string };
}

export interface GeneratedBlueprint {
  files: VirtualFileMap;
  rootDirectory: string;
  archiveFilename: string;
}

export type VirtualFileMap = Record<string, string>;

export type HclTokenType =
  | 'IDENT'
  | 'STRING'
  | 'HEREDOC'
  | 'NUMBER'
  | 'BOOL'
  | 'LBRACE'
  | 'RBRACE'
  | 'LBRACK'
  | 'RBRACK'
  | 'LPAREN'
  | 'RPAREN'
  | 'EQUALS'
  | 'COMMA'
  | 'DOT'
  | 'COLON'
  | 'ARROW'
  | 'SYMBOL'
  | 'NEWLINE'
  | 'EOF';

export interface HclToken {
  type: HclTokenType;
  value: string;
  line: number;
  col: number;
  offset: number;
  endOffset: number;
}

export type HclValue =
  | string
  | number
  | boolean
  | null
  | HclValue[]
  | { [key: string]: HclValue };

export interface HclAttribute {
  name: string;
  value: HclValue;
  rawExpr: string;
  references: string[];
  line: number;
}

export interface HclBlock {
  type: string;
  labels: string[];
  attributes: Record<string, HclAttribute>;
  blocks: HclBlock[];
  file: string;
  startLine: number;
  endLine: number;
  sourceSnippet: string;
  references: string[];
}

export interface ParseWarning {
  file: string;
  line: number;
  message: string;
}

export interface ParsedFileResult {
  file: string;
  blocks: HclBlock[];
  warnings: ParseWarning[];
}

export interface ParsedTfvarEntry {
  name: string;
  value: HclValue;
  rawExpr: string;
  file: string;
  line: number;
}

export type ProviderId =
  | 'gcp'
  | 'alicloud'
  | 'aws'
  | 'azurerm'
  | 'terraform'
  | 'generic';

export type ContainerKind = 'region' | 'vpc' | 'subnet' | 'module';

export type ServiceCategory =
  | 'network'
  | 'compute'
  | 'kubernetes'
  | 'database'
  | 'storage'
  | 'security'
  | 'loadbalancer'
  | 'serverless'
  | 'integration'
  | 'module'
  | 'generic';

export type SecuritySeverity = 'HIGH' | 'MEDIUM' | 'LOW';

export interface BilingualText {
  id: string;
  en: string;
}

export interface SecurityFinding {
  id: string;
  ruleId: string;
  severity: SecuritySeverity;
  provider: ProviderId;
  nodeId?: string;
  resourceAddress?: string;
  file: string;
  line: number;
  title: BilingualText;
  description: BilingualText;
  remediation: BilingualText;
  fixSnippet?: string;
}

export interface ContainerNode {
  id: string;
  kind: ContainerKind;
  provider: ProviderId;
  label: string;
  subtitle?: string;
  cidr?: string;
  region?: string;
  parentContainerId?: string;
  collapsedByDefault?: boolean;
  sourceLocation?: string;
  resourceCount: number;
}

export interface ResourceNode {
  id: string;
  address: string;
  blockType: 'resource' | 'data' | 'external_module';
  resourceType: string;
  logicalName: string;
  modulePath?: string;
  provider: ProviderId;
  category: ServiceCategory;
  label: string;
  subtitle?: string;
  parentContainerId?: string;
  region?: string;
  cidr?: string;
  file: string;
  startLine: number;
  endLine: number;
  sourceSnippet: string;
  attributes: Record<string, HclValue>;
  rawAttributes: Record<string, string>;
  expressionBadges: string[];
  references: string[];
  dependsOn: string[];
  findingIds: string[];
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  kind: 'reference' | 'depends_on' | 'module_link';
  label?: string;
}

export interface ModuleCallInfo {
  id: string;
  name: string;
  source: string;
  version?: string;
  isLocal: boolean;
  resolvedPath?: string;
  parentModule?: string;
  file: string;
  line: number;
  inputs: Record<string, string>;
  resourceCount: number;
  cycleDetected?: boolean;
}

export interface VariableInfo {
  name: string;
  type?: string;
  description?: string;
  defaultValue?: HclValue;
  hasDefault: boolean;
  sensitive: boolean;
  tfvarsValue?: HclValue;
  tfvarsFile?: string;
  file: string;
  line: number;
}

export interface OutputInfo {
  name: string;
  description?: string;
  valueExpr: string;
  sensitive: boolean;
  file: string;
  line: number;
}

export interface BackendInfo {
  type: string;
  file: string;
  line: number;
  config: Record<string, string>;
}

export interface InfraGraph {
  rootDirectory: string;
  containers: ContainerNode[];
  nodes: ResourceNode[];
  edges: GraphEdge[];
  modules: ModuleCallInfo[];
  variables: VariableInfo[];
  outputs: OutputInfo[];
  backend?: BackendInfo;
  securityFindings: SecurityFinding[];
  parseWarnings: ParseWarning[];
  providerBreakdown: Record<ProviderId, number>;
}

export interface WorkspaceAnalysisResult {
  graph: InfraGraph;
  detectedRoots: string[];
  selectedRoot: string;
  totalFilesScanned: number;
  tfFilesParsed: number;
  ignoredFilesCount: number;
  parseDurationMs: number;
}

export interface ResolvedModuleData {
  modulePath: string;
  blocks: HclBlock[];
  variables: Record<string, HclValue>;
  locals: Record<string, { value: HclValue; rawExpr: string }>;
}

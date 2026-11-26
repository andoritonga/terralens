import { BackendInfo, ResourceNode, SecurityFinding, VirtualFileMap } from '../engine/types';
import { getProviderPlugin } from '../providers/registry';
import { ExpandedBlock } from './resolver';

const SECRET_ATTR_KEY_REGEX =
  /^(password|passwd|secret|secret_key|access_key|private_key|api_key|token|master_password|admin_password|root_password|db_password)$/i;

const KNOWN_KEY_PATTERN = /(AKIA[0-9A-Z]{16}|LTAI[a-zA-Z0-9]{12,24}|-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----)/;

const SAFE_PLACEHOLDER_REGEX = /^(var\.|local\.|data\.|module\.|random_|replace|changeme|example|<.*>|\$\{)/i;

export function runSecurityAudit(
  expandedBlocks: ExpandedBlock[],
  nodeIdByAddress: Map<string, string>,
  backend: BackendInfo | undefined,
  rootFiles: VirtualFileMap,
  rootDirectory: string,
): { findings: SecurityFinding[]; findingsByNode: Map<string, string[]> } {
  const findings: SecurityFinding[] = [];
  const findingsByNode = new Map<string, string[]>();

  const attachFinding = (f: SecurityFinding) => {
    findings.push(f);
    if (f.nodeId) {
      const list = findingsByNode.get(f.nodeId) ?? [];
      list.push(f.id);
      findingsByNode.set(f.nodeId, list);
    }
  };

  for (const item of expandedBlocks) {
    const { block, modulePrefix, resolvedAttributes, rawAttributes } = item;
    if (block.type !== 'resource') continue;
    const rType = block.labels[0] ?? '';
    const rName = block.labels[1] ?? '';
    const baseAddr = `${rType}.${rName}`;
    const address = modulePrefix ? `${modulePrefix}.${baseAddr}` : baseAddr;
    const nodeId = nodeIdByAddress.get(address) ?? address;

    const plugin = getProviderPlugin(rType);
    const providerFindings = plugin.runSecurityRules({
      block,
      nodeId,
      address,
      provider: plugin.id,
      resolvedAttributes,
      rawAttributes,
    });
    for (const pf of providerFindings) attachFinding(pf);

    // Universal rule GEN-SEC-001: Hardcoded secrets in resource attributes
    for (const [attrKey, rawVal] of Object.entries(rawAttributes)) {
      const resolvedVal = resolvedAttributes[attrKey];
      const strVal = typeof resolvedVal === 'string' ? resolvedVal : rawVal;
      const isKeyMatch = SECRET_ATTR_KEY_REGEX.test(attrKey);
      const isTokenLeak = KNOWN_KEY_PATTERN.test(strVal);

      if (isTokenLeak || (isKeyMatch && typeof resolvedVal === 'string' && strVal.length >= 6 && !SAFE_PLACEHOLDER_REGEX.test(rawVal.trim()))) {
        attachFinding({
          id: `${nodeId}:GEN-SEC-001:${attrKey}`,
          ruleId: 'GEN-SEC-001',
          severity: 'HIGH',
          provider: plugin.id,
          nodeId,
          resourceAddress: address,
          file: block.file,
          line: block.attributes[attrKey]?.line ?? block.startLine,
          title: {
            id: `Potensi Kredensial Hardcoded pada "${attrKey}"`,
            en: `Potential Hardcoded Secret in "${attrKey}"`,
          },
          description: {
            id: `Atribut "${attrKey}" pada ${address} tampak berisi nilai rahasia/kredensial langsung di kode Terraform.`,
            en: `Attribute "${attrKey}" on ${address} appears to contain a plaintext secret or static credential.`,
          },
          remediation: {
            id: 'Pindahkan nilai sensitif ke Secret Manager / KMS / variable sensitive = true, atau gunakan random_password.',
            en: 'Move secret values to Secret Manager, KMS, or a sensitive variable / random_password resource.',
          },
        });
      }
    }
  }

  // Scan root .tf/.tfvars files for leaked cloud key patterns (AKIA / LTAI / PEM private keys)
  const prefix = rootDirectory ? `${rootDirectory}/` : '';
  for (const [filePath, content] of Object.entries(rootFiles)) {
    if (prefix && !filePath.startsWith(prefix)) continue;
    if (!filePath.endsWith('.tf') && !filePath.endsWith('.tfvars')) continue;
    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const lineText = lines[i];
      if (KNOWN_KEY_PATTERN.test(lineText)) {
        attachFinding({
          id: `file:${filePath}:${i + 1}:GEN-SEC-001`,
          ruleId: 'GEN-SEC-001',
          severity: 'HIGH',
          provider: lineText.includes('LTAI') ? 'alicloud' : 'generic',
          file: filePath,
          line: i + 1,
          title: {
            id: `Terdeteksi Pola Access Key / Private Key di ${filePath}`,
            en: `Cloud Access Key or Private Key Pattern Detected in ${filePath}`,
          },
          description: {
            id: `Ditemukan pola kunci kredensial statis (LTAI/AKIA/PEM) pada baris ${i + 1}.`,
            en: `Static credential pattern (LTAI/AKIA/PEM) found at line ${i + 1}.`,
          },
          remediation: {
            id: 'Segera rotasi kredensial tersebut dan jangan simpan di file repositori Terraform.',
            en: 'Rotate the exposed credential immediately and remove it from Terraform source files.',
          },
        });
      }
    }
  }

  // Universal handover check GEN-HND-001: Missing remote state backend
  const hasResources = expandedBlocks.some((b) => b.block.type === 'resource');
  if (hasResources && !backend) {
    findings.push({
      id: 'root:GEN-HND-001',
      ruleId: 'GEN-HND-001',
      severity: 'LOW',
      provider: 'terraform',
      file: rootDirectory ? `${rootDirectory}/main.tf` : 'main.tf',
      line: 1,
      title: {
        id: 'Belum Ada Konfigurasi Remote Backend State (GCS / OSS)',
        en: 'Missing Remote State Backend Configuration (GCS / OSS)',
      },
      description: {
        id: 'Root module belum mendefinisikan blok backend { ... }, sehingga state berisiko tersimpan lokal di laptop engineer sebelumnya.',
        en: 'Root module lacks a backend { ... } block; state may have been stored locally by the previous engineer.',
      },
      remediation: {
        id: 'Konfirmasikan lokasi terraform.tfstate saat handover dan konfigurasikan backend "gcs" atau backend "oss".',
        en: 'Confirm where terraform.tfstate lives during handover and configure backend "gcs" or backend "oss".',
      },
    });
  }

  return { findings, findingsByNode };
}

export function attachFindingIdsToNodes(
  nodes: ResourceNode[],
  findingsByNode: Map<string, string[]>,
): ResourceNode[] {
  return nodes.map((n) => ({
    ...n,
    findingIds: findingsByNode.get(n.id) ?? [],
  }));
}

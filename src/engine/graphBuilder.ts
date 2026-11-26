import { extractReferencesFromExpr } from './parser';
import { ResolvedWorkspace, normalizePath } from './resolver';
import { attachFindingIdsToNodes, runSecurityAudit } from './securityAuditor';
import {
  ContainerNode,
  GraphEdge,
  HclValue,
  InfraGraph,
  ProviderId,
  ResourceNode,
  VirtualFileMap,
} from './types';
import { getProviderPlugin } from '../providers/registry';

const REF_ADDRESS_PATTERN =
  /((?:module\.[a-zA-Z0-9_-]+\.)*(?:data\.)?[a-zA-Z0-9_]+\.[a-zA-Z0-9_-]+)/g;

function findFirstMatchInSet(expr: string, knownAddresses: Set<string>): string | undefined {
  const matches = expr.match(REF_ADDRESS_PATTERN);
  if (!matches) return undefined;
  for (const m of matches) {
    // Strip trailing attribute if `google_compute_network.main.id` was matched partially
    if (knownAddresses.has(m)) return m;
    const parts = m.split('.');
    // Try progressively shorter prefixes ending at resource name (2 parts, or module.x.type.name)
    for (let end = parts.length; end >= 2; end--) {
      const candidate = parts.slice(0, end).join('.');
      if (knownAddresses.has(candidate)) return candidate;
    }
  }
  return undefined;
}

function buildModuleOutputLookup(
  workspace: ResolvedWorkspace,
  rawFiles: VirtualFileMap,
): Map<string, string> {
  // Maps `module.<modName>.<outputName>` -> underlying target resource address (best-effort)
  const lookup = new Map<string, string>();
  const normalizedFiles: VirtualFileMap = {};
  for (const [k, v] of Object.entries(rawFiles)) {
    normalizedFiles[normalizePath(k)] = v;
  }

  for (const mod of workspace.allModuleCalls) {
    if (!mod.isLocal || !mod.resolvedPath) continue;
    const modPrefix = mod.id;
    // Scan expandedBlocks belonging to this module to match common output names or output blocks
    // Plus scan outputs directly from files in resolvedPath
    for (const [filePath, content] of Object.entries(normalizedFiles)) {
      const dir = filePath.includes('/') ? filePath.slice(0, filePath.lastIndexOf('/')) : '';
      if (dir !== mod.resolvedPath || !filePath.endsWith('.tf')) continue;
      // Simple targeted scan for output "x" { value = ... }
      const outRegex = /output\s+"([a-zA-Z0-9_-]+)"\s*\{([^}]*)\}/g;
      let m: RegExpExecArray | null;
      while ((m = outRegex.exec(content)) !== null) {
        const outName = m[1];
        const body = m[2];
        const refs = extractReferencesFromExpr(body);
        for (const r of refs) {
          const parts = r.split('.');
          if (parts.length >= 2 && parts[0] !== 'var' && parts[0] !== 'local') {
            const addr =
              parts[0] === 'data' && parts.length >= 3
                ? `${modPrefix}.data.${parts[1]}.${parts[2]}`
                : `${modPrefix}.${parts[0]}.${parts[1]}`;
            lookup.set(`${modPrefix}.${outName}`, addr);
            break;
          }
        }
      }
    }
  }

  return lookup;
}

export function buildInfraGraph(
  workspace: ResolvedWorkspace,
  rawFiles: VirtualFileMap,
): InfraGraph {
  const containers: ContainerNode[] = [];
  const containerById = new Map<string, ContainerNode>();
  const containerAddressToId = new Map<string, string>();
  const resourceAddressSet = new Set<string>();
  const nodes: ResourceNode[] = [];
  const nodeIdByAddress = new Map<string, string>();

  // Pre-collect all resource and data addresses
  for (const item of workspace.expandedBlocks) {
    const { block, modulePrefix } = item;
    if (block.type !== 'resource' && block.type !== 'data') continue;
    const rType = block.labels[0] ?? 'unknown';
    const rName = block.labels[1] ?? 'unnamed';
    const baseAddr = block.type === 'data' ? `data.${rType}.${rName}` : `${rType}.${rName}`;
    const address = modulePrefix ? `${modulePrefix}.${baseAddr}` : baseAddr;
    resourceAddressSet.add(address);
  }

  // Also register external modules as targetable addresses
  for (const ext of workspace.externalModuleCalls) {
    resourceAddressSet.add(ext.id);
  }

  const moduleOutputLookup = buildModuleOutputLookup(workspace, rawFiles);

  const resolveExprAddress = (expr: string, modulePrefix?: string): string | undefined => {
    // 1. Direct or prefixed resource address
    if (modulePrefix) {
      const prefixed = findFirstMatchInSet(
        expr.replace(/\b((?:data\.)?[a-zA-Z0-9_]+\.[a-zA-Z0-9_-]+)/g, (m) =>
          m.startsWith('module.') || m.startsWith('var.') || m.startsWith('local.')
            ? m
            : `${modulePrefix}.${m}`,
        ),
        resourceAddressSet,
      );
      if (prefixed) return prefixed;
    }

    const direct = findFirstMatchInSet(expr, resourceAddressSet);
    if (direct) return direct;

    // 2. Module output reference: module.vpc.vpc_id
    const modOutMatch = expr.match(/\b(module\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+)/);
    if (modOutMatch) {
      const resolvedTarget = moduleOutputLookup.get(modOutMatch[1]);
      if (resolvedTarget && resourceAddressSet.has(resolvedTarget)) {
        return resolvedTarget;
      }
      // Fallback to external module node if it exists
      const parts = modOutMatch[1].split('.');
      const modNodeAddr = `${parts[0]}.${parts[1]}`;
      if (resourceAddressSet.has(modNodeAddr)) return modNodeAddr;
    }

    return undefined;
  };

  // Pass 1: Identify VPC containers and Subnet/VSwitch containers
  const subnetParentExprs = new Map<string, string[]>();

  for (const item of workspace.expandedBlocks) {
    const { block, modulePrefix, resolvedAttributes, rawAttributes } = item;
    if (block.type !== 'resource') continue;
    const rType = block.labels[0] ?? '';
    const rName = block.labels[1] ?? '';
    const baseAddr = `${rType}.${rName}`;
    const address = modulePrefix ? `${modulePrefix}.${baseAddr}` : baseAddr;
    const plugin = getProviderPlugin(rType);
    const classification = plugin.classifyResource(rType);

    if (classification.isVpcContainer || classification.isSubnetContainer) {
      const containerId = `container:${address}`;
      const labelAttr =
        (typeof resolvedAttributes.name === 'string' && !resolvedAttributes.name.includes('${')
          ? resolvedAttributes.name
          : undefined) ||
        (typeof resolvedAttributes.vpc_name === 'string' && !resolvedAttributes.vpc_name.includes('${')
          ? resolvedAttributes.vpc_name
          : undefined) ||
        (typeof resolvedAttributes.vswitch_name === 'string' && !resolvedAttributes.vswitch_name.includes('${')
          ? resolvedAttributes.vswitch_name
          : undefined) ||
        rName;

      const region =
        plugin.extractRegion(rType, resolvedAttributes) ??
        workspace.defaultRegionByProvider[classification.provider];

      const container: ContainerNode = {
        id: containerId,
        kind: classification.isVpcContainer ? 'vpc' : 'subnet',
        provider: classification.provider,
        label: modulePrefix ? `${modulePrefix.replace(/^module\./, '')} / ${labelAttr}` : labelAttr,
        subtitle: rType,
        cidr: plugin.extractCidr(rType, resolvedAttributes),
        region,
        sourceLocation: `${block.file}:${block.startLine}`,
        resourceCount: 0,
      };
      containers.push(container);
      containerById.set(containerId, container);
      containerAddressToId.set(address, containerId);

      if (classification.isSubnetContainer) {
        const candidates = plugin.extractParentReferenceAttrs(rType, block, rawAttributes);
        // Also include resolved string attrs (when module input passed e.g. vpc_id = google_compute_network.main.id)
        for (const v of Object.values(resolvedAttributes)) {
          if (typeof v === 'string') candidates.push(v);
        }
        subnetParentExprs.set(containerId, candidates);
      }
    }
  }

  // Link subnets to their parent VPC containers
  for (const [subnetId, exprs] of subnetParentExprs.entries()) {
    const subnetContainer = containerById.get(subnetId);
    if (!subnetContainer) continue;
    const modPrefix = subnetId.replace(/^container:/, '').includes('.module.') ||
      subnetId.replace(/^container:/, '').startsWith('module.')
      ? subnetId
          .replace(/^container:/, '')
          .split('.')
          .slice(0, -2)
          .join('.')
      : undefined;

    for (const expr of exprs) {
      const targetAddr = resolveExprAddress(expr, modPrefix || undefined);
      if (targetAddr) {
        const parentCid = containerAddressToId.get(targetAddr);
        if (parentCid && parentCid !== subnetId) {
          subnetContainer.parentContainerId = parentCid;
          break;
        }
      }
    }
  }

  // Pass 2: Build ResourceNodes & determine parent containers
  const resourceParentVpcGuess = new Map<string, string>();
  const pendingNodes: Array<{
    node: ResourceNode;
    parentCandidates: string[];
    modulePrefix?: string;
  }> = [];

  for (const item of workspace.expandedBlocks) {
    const { block, modulePrefix, resolvedAttributes, rawAttributes, resolvedReferences } = item;
    if (block.type !== 'resource' && block.type !== 'data') continue;
    const rType = block.labels[0] ?? 'unknown';
    const rName = block.labels[1] ?? 'unnamed';
    const baseAddr = block.type === 'data' ? `data.${rType}.${rName}` : `${rType}.${rName}`;
    const address = modulePrefix ? `${modulePrefix}.${baseAddr}` : baseAddr;

    // Skip creating leaf nodes for resources that already act as VPC/Subnet containers
    if (block.type === 'resource' && containerAddressToId.has(address)) {
      nodeIdByAddress.set(address, containerAddressToId.get(address)!);
      continue;
    }

    const plugin = getProviderPlugin(rType);
    const classification = plugin.classifyResource(rType);
    const nodeId = `node:${address}`;
    nodeIdByAddress.set(address, nodeId);

    const expressionBadges: string[] = [];
    if ('for_each' in block.attributes) expressionBadges.push('for_each');
    if ('count' in block.attributes) expressionBadges.push('count');
    for (const nested of block.blocks) {
      if (nested.type === 'dynamic' && nested.labels[0]) {
        expressionBadges.push(`dynamic:${nested.labels[0]}`);
      }
    }

    const dependsOnRaw = block.attributes.depends_on?.value;
    const dependsOn: string[] = [];
    if (Array.isArray(dependsOnRaw)) {
      for (const dep of dependsOnRaw) {
        if (typeof dep === 'string') {
          dependsOn.push(modulePrefix ? `${modulePrefix}.${dep}` : dep);
        }
      }
    }

    // Extract human-friendly label
    const preferredName =
      resolvedAttributes.name ??
      resolvedAttributes.instance_name ??
      resolvedAttributes.bucket ??
      resolvedAttributes.db_instance_name ??
      resolvedAttributes.cluster_name;
    const displayLabel =
      typeof preferredName === 'string' &&
      !preferredName.includes('${') &&
      preferredName.length > 0 &&
      preferredName.length <= 42
        ? preferredName
        : rName;

    const parentCandidates = [
      ...plugin.extractParentReferenceAttrs(rType, block, rawAttributes),
    ];
    // Include resolved string attributes for cross-module variable forwarding
    for (const key of [
      'subnetwork',
      'network',
      'vswitch_id',
      'vpc_id',
      'subnet_id',
      'security_group_id',
      'private_network',
      'authorized_network',
    ]) {
      const rv = resolvedAttributes[key];
      if (typeof rv === 'string') parentCandidates.push(rv);
      if (Array.isArray(rv)) {
        for (const itemVal of rv) {
          if (typeof itemVal === 'string') parentCandidates.push(itemVal);
        }
      }
    }

    // Rewrite module-output references inside resolvedReferences as well
    const normalizedRefs = resolvedReferences.map((ref) => {
      const resolved = moduleOutputLookup.get(ref);
      return resolved ?? ref;
    });

    const node: ResourceNode = {
      id: nodeId,
      address,
      blockType: block.type === 'data' ? 'data' : 'resource',
      resourceType: rType,
      logicalName: rName,
      modulePath: modulePrefix,
      provider: classification.provider,
      category: block.type === 'data' ? 'integration' : classification.category,
      label: displayLabel,
      subtitle: block.type === 'data' ? `data.${rType}` : rType,
      region:
        plugin.extractRegion(rType, resolvedAttributes) ??
        workspace.defaultRegionByProvider[classification.provider],
      cidr: plugin.extractCidr(rType, resolvedAttributes),
      file: block.file,
      startLine: block.startLine,
      endLine: block.endLine,
      sourceSnippet: block.sourceSnippet,
      attributes: resolvedAttributes,
      rawAttributes,
      expressionBadges,
      references: normalizedRefs,
      dependsOn,
      findingIds: [],
    };

    pendingNodes.push({ node, parentCandidates, modulePrefix });
  }

  // Assign direct VPC/Subnet container parents (prefer Subnet when resource links to both VPC & Subnet)
  for (const item of pendingNodes) {
    if (item.node.blockType === 'data') continue; // keep data sources outside VPC unless needed
    for (const expr of item.parentCandidates) {
      const targetAddr = resolveExprAddress(expr, item.modulePrefix);
      if (!targetAddr) continue;
      const cid = containerAddressToId.get(targetAddr);
      if (cid) {
        item.node.parentContainerId = cid;
        const cObj = containerById.get(cid);
        if (cObj) {
          cObj.resourceCount++;
          resourceParentVpcGuess.set(item.node.address, cObj.parentContainerId ?? cid);
        }
        break;
      }
    }

    // Refine VPC-parented resource into specific child Subnet if dependsOn / references explicitly target it
    const curCid = item.node.parentContainerId;
    const curContainer = curCid ? containerById.get(curCid) : undefined;
    if (curContainer && curContainer.kind === 'vpc') {
      for (const depExpr of [...item.node.dependsOn, ...item.node.references]) {
        const depAddr = resolveExprAddress(depExpr, item.modulePrefix);
        if (!depAddr) continue;
        const depCid = containerAddressToId.get(depAddr);
        const depContainer = depCid ? containerById.get(depCid) : undefined;
        if (depCid && depContainer && depContainer.kind === 'subnet' && depContainer.parentContainerId === curCid) {
          curContainer.resourceCount = Math.max(0, curContainer.resourceCount - 1);
          depContainer.resourceCount++;
          item.node.parentContainerId = depCid;
          break;
        }
      }
    }
  }

  // Second pass: resources referencing a security group / cluster inherit its container
  for (const item of pendingNodes) {
    if (item.node.parentContainerId || item.node.blockType === 'data') continue;
    for (const expr of item.parentCandidates) {
      const targetAddr = resolveExprAddress(expr, item.modulePrefix);
      if (targetAddr && resourceParentVpcGuess.has(targetAddr)) {
        const inheritedCid = resourceParentVpcGuess.get(targetAddr)!;
        item.node.parentContainerId = inheritedCid;
        const cObj = containerById.get(inheritedCid);
        if (cObj) cObj.resourceCount++;
        break;
      }
    }
  }

  for (const item of pendingNodes) {
    nodes.push(item.node);
  }

  // Add External Module nodes
  for (const ext of workspace.externalModuleCalls) {
    const nodeId = `node:${ext.id}`;
    nodeIdByAddress.set(ext.id, nodeId);
    const refs: string[] = [];
    for (const v of Object.values(ext.inputs)) {
      refs.push(...extractReferencesFromExpr(v));
    }
    const inputAttrs: Record<string, HclValue> = {};
    for (const [k, v] of Object.entries(ext.inputs)) {
      inputAttrs[k] = v;
    }

    nodes.push({
      id: nodeId,
      address: ext.id,
      blockType: 'external_module',
      resourceType: 'module',
      logicalName: ext.name,
      modulePath: ext.parentModule,
      provider: 'terraform',
      category: 'module',
      label: ext.name,
      subtitle: ext.source,
      file: ext.file,
      startLine: ext.line,
      endLine: ext.line,
      sourceSnippet: `module "${ext.name}" {\n  source = "${ext.source}"${ext.version ? `\n  version = "${ext.version}"` : ''}\n}`,
      attributes: inputAttrs,
      rawAttributes: ext.inputs,
      expressionBadges: ext.cycleDetected ? ['cycle-guard'] : ['external-module'],
      references: refs,
      dependsOn: [],
      findingIds: [],
    });
  }

  // Pass 3: Build deduplicated dependency edges
  const edges: GraphEdge[] = [];
  const edgeKeys = new Set<string>();

  const addEdge = (
    sourceId: string,
    targetId: string,
    kind: GraphEdge['kind'],
    label?: string,
  ) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const key = `${sourceId}->${targetId}:${kind}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({
      id: `edge:${key}`,
      source: sourceId,
      target: targetId,
      kind,
      label,
    });
  };

  for (const node of nodes) {
    for (const ref of node.references) {
      const targetAddr = resolveExprAddress(ref, node.modulePath);
      if (!targetAddr) continue;
      const targetId = nodeIdByAddress.get(targetAddr);
      if (targetId && targetId !== node.parentContainerId) {
        addEdge(targetId, node.id, 'reference');
      }
    }
    for (const dep of node.dependsOn) {
      const targetAddr = resolveExprAddress(dep, node.modulePath);
      if (!targetAddr) continue;
      const targetId = nodeIdByAddress.get(targetAddr);
      if (targetId) {
        addEdge(targetId, node.id, 'depends_on', 'depends_on');
      }
    }
  }

  // Also add edges for Subnets that reference VPCs (as parent containment is visual, keep container hierarchy clean)
  // Auto-collapse containers when total resource count exceeds 150
  if (nodes.length > 150) {
    for (const c of containers) {
      c.collapsedByDefault = true;
    }
  }

  // Security Audit
  const { findings, findingsByNode } = runSecurityAudit(
    workspace.expandedBlocks,
    nodeIdByAddress,
    workspace.backend,
    rawFiles,
    workspace.rootDirectory,
  );
  const auditedNodes = attachFindingIdsToNodes(nodes, findingsByNode);

  // Provider breakdown
  const providerBreakdown: Record<ProviderId, number> = {
    gcp: 0,
    alicloud: 0,
    aws: 0,
    azurerm: 0,
    terraform: 0,
    generic: 0,
  };
  for (const c of containers) {
    providerBreakdown[c.provider]++;
  }
  for (const n of auditedNodes) {
    providerBreakdown[n.provider]++;
  }

  return {
    rootDirectory: workspace.rootDirectory,
    containers,
    nodes: auditedNodes,
    edges,
    modules: workspace.allModuleCalls,
    variables: workspace.variables,
    outputs: workspace.outputs,
    backend: workspace.backend,
    securityFindings: findings,
    parseWarnings: workspace.parseWarnings,
    providerBreakdown,
  };
}

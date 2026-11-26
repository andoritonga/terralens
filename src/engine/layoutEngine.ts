import type { Edge, Node } from '@xyflow/react';
import { ContainerNode, InfraGraph, ResourceNode } from './types';

export type ContainerFlowData = {
  container: ContainerNode;
  isCollapsed: boolean;
  childCount: number;
  findingCount: number;
} & Record<string, unknown>;

export type ResourceFlowData = {
  resource: ResourceNode;
  findingCount: number;
  highestSeverity?: 'HIGH' | 'MEDIUM' | 'LOW';
  dimmed?: boolean;
  highlightRole?: 'selected' | 'upstream' | 'downstream';
  onSelectResource?: (nodeId: string) => void;
} & Record<string, unknown>;

export type TerraFlowNode = Node<ContainerFlowData | ResourceFlowData>;

const NODE_W = 256;
const NODE_H = 92;
const NODE_GAP_X = 22;
const NODE_GAP_Y = 18;
const CONTAINER_HEADER_H = 52;
const CONTAINER_PAD_X = 20;
const CONTAINER_PAD_BOTTOM = 20;
const COLLAPSED_CONTAINER_W = 300;
const COLLAPSED_CONTAINER_H = 88;
const VPC_GAP_Y = 36;
const ROOT_GAP_X = 48;

interface BoxSize {
  width: number;
  height: number;
}

export interface LayoutResult {
  flowNodes: TerraFlowNode[];
  flowEdges: Edge[];
}

export interface LayoutOptions {
  collapsedIds?: Set<string>;
  searchQuery?: string;
  providerFilter?: string;
  categoryFilter?: string;
  selectedNodeId?: string | null;
}

function getSeverityScore(sev: 'HIGH' | 'MEDIUM' | 'LOW'): number {
  return sev === 'HIGH' ? 3 : sev === 'MEDIUM' ? 2 : 1;
}

export function computeCompoundFlowLayout(
  graph: InfraGraph,
  options: LayoutOptions = {},
): LayoutResult {
  const collapsedIds = options.collapsedIds ?? new Set<string>();
  const query = (options.searchQuery ?? '').trim().toLowerCase();
  const providerFilter = options.providerFilter ?? 'all';
  const categoryFilter = options.categoryFilter ?? 'all';

  const findingsById = new Map(graph.securityFindings.map((f) => [f.id, f]));

  const matchesFilter = (r: ResourceNode): boolean => {
    if (providerFilter !== 'all' && r.provider !== providerFilter) return false;
    if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
    if (query) {
      const hay = `${r.label} ${r.address} ${r.resourceType} ${r.file}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  };

  const isFiltering =
    query.length > 0 || providerFilter !== 'all' || categoryFilter !== 'all';

  const filteredNodes = graph.nodes.filter(matchesFilter);
  const filteredNodeIds = new Set(filteredNodes.map((n) => n.id));

  if (isFiltering && filteredNodes.length === 0) {
    return { flowNodes: [], flowEdges: [] };
  }

  // Build parent -> child container & child resource maps
  const containersById = new Map<string, ContainerNode>();
  const childContainersByParent = new Map<string, ContainerNode[]>();
  const topContainers: ContainerNode[] = [];

  for (const c of graph.containers) {
    containersById.set(c.id, c);
  }

  for (const c of graph.containers) {
    if (c.parentContainerId && containersById.has(c.parentContainerId)) {
      const list = childContainersByParent.get(c.parentContainerId) ?? [];
      list.push(c);
      childContainersByParent.set(c.parentContainerId, list);
    } else {
      topContainers.push(c);
    }
  }

  const resourcesByContainer = new Map<string, ResourceNode[]>();
  const standaloneResources: ResourceNode[] = [];

  for (const r of filteredNodes) {
    if (r.parentContainerId && containersById.has(r.parentContainerId)) {
      const list = resourcesByContainer.get(r.parentContainerId) ?? [];
      list.push(r);
      resourcesByContainer.set(r.parentContainerId, list);
    } else {
      standaloneResources.push(r);
    }
  }

  // Helper to compute total hidden/visible resources & findings under a container
  const getSubtreeStats = (cid: string): { count: number; findings: number } => {
    const directRes = resourcesByContainer.get(cid) ?? [];
    let count = directRes.length;
    let findings = directRes.reduce((acc, r) => acc + r.findingIds.length, 0);
    for (const sub of childContainersByParent.get(cid) ?? []) {
      const subStats = getSubtreeStats(sub.id);
      count += subStats.count;
      findings += subStats.findings;
    }
    return { count, findings };
  };

  // Bottom-up size calculation for any container
  const containerSizeCache = new Map<string, BoxSize>();

  const measureContainer = (cid: string): BoxSize => {
    const cached = containerSizeCache.get(cid);
    if (cached) return cached;

    if (collapsedIds.has(cid)) {
      const size = { width: COLLAPSED_CONTAINER_W, height: COLLAPSED_CONTAINER_H };
      containerSizeCache.set(cid, size);
      return size;
    }

    const childSubs = childContainersByParent.get(cid) ?? [];
    const directRes = resourcesByContainer.get(cid) ?? [];

    // Arrange child subnets in a grid (2 columns when >1 subnet)
    const subCols = childSubs.length >= 2 ? 2 : Math.max(1, childSubs.length);
    const subSizes = childSubs.map((s) => measureContainer(s.id));

    let subsAreaW = 0;
    let subsAreaH = 0;
    if (childSubs.length > 0) {
      const colWidths: number[] = new Array(subCols).fill(0);
      const rowHeights: number[] = [];
      for (let i = 0; i < childSubs.length; i++) {
        const col = i % subCols;
        const row = Math.floor(i / subCols);
        colWidths[col] = Math.max(colWidths[col], subSizes[i].width);
        rowHeights[row] = Math.max(rowHeights[row] ?? 0, subSizes[i].height);
      }
      subsAreaW = colWidths.reduce((a, b) => a + b, 0) + Math.max(0, subCols - 1) * NODE_GAP_X;
      subsAreaH = rowHeights.reduce((a, b) => a + b, 0) + Math.max(0, rowHeights.length - 1) * NODE_GAP_Y;
    }

    // Arrange direct resources in a clean grid (up to 3 cols in VPC, 2 cols in Subnet)
    const isVpc = containersById.get(cid)?.kind === 'vpc';
    const resCols = directRes.length === 0 ? 0 : isVpc ? Math.min(3, directRes.length) : Math.min(2, directRes.length);
    const resRows = resCols === 0 ? 0 : Math.ceil(directRes.length / resCols);
    const resAreaW = resCols === 0 ? 0 : resCols * NODE_W + (resCols - 1) * NODE_GAP_X;
    const resAreaH = resRows === 0 ? 0 : resRows * NODE_H + (resRows - 1) * NODE_GAP_Y;

    const innerW = Math.max(280, subsAreaW, resAreaW);
    const gapBetweenSubsAndRes = subsAreaH > 0 && resAreaH > 0 ? NODE_GAP_Y : 0;
    const innerH = Math.max(64, subsAreaH + gapBetweenSubsAndRes + resAreaH);

    const size = {
      width: innerW + CONTAINER_PAD_X * 2,
      height: CONTAINER_HEADER_H + innerH + CONTAINER_PAD_BOTTOM,
    };
    containerSizeCache.set(cid, size);
    return size;
  };

  // Compute Blast-Radius selection sets
  const upstreamIds = new Set<string>();
  const downstreamIds = new Set<string>();
  const selectedId = options.selectedNodeId ?? null;
  if (selectedId) {
    // Traverse up to 2 hops upstream & downstream for crisp blast-radius highlight
    const directUpstream: string[] = [];
    const directDownstream: string[] = [];
    for (const e of graph.edges) {
      if (e.target === selectedId) {
        upstreamIds.add(e.source);
        directUpstream.push(e.source);
      }
      if (e.source === selectedId) {
        downstreamIds.add(e.target);
        directDownstream.push(e.target);
      }
    }
    for (const e of graph.edges) {
      if (directUpstream.includes(e.target) && e.source !== selectedId) {
        upstreamIds.add(e.source);
      }
      if (directDownstream.includes(e.source) && e.target !== selectedId) {
        downstreamIds.add(e.target);
      }
    }
  }

  const flowNodes: TerraFlowNode[] = [];
  const visibleNodeIdMap = new Map<string, string>(); // original id -> visible id (self or collapsed ancestor)

  const makeResourceFlowNode = (
    r: ResourceNode,
    x: number,
    y: number,
    parentId?: string,
  ): TerraFlowNode => {
    let highestSeverity: 'HIGH' | 'MEDIUM' | 'LOW' | undefined;
    for (const fid of r.findingIds) {
      const f = findingsById.get(fid);
      if (!f) continue;
      if (!highestSeverity || getSeverityScore(f.severity) > getSeverityScore(highestSeverity)) {
        highestSeverity = f.severity;
      }
    }

    let highlightRole: ResourceFlowData['highlightRole'];
    let dimmed = false;
    if (selectedId) {
      if (r.id === selectedId) highlightRole = 'selected';
      else if (upstreamIds.has(r.id)) highlightRole = 'upstream';
      else if (downstreamIds.has(r.id)) highlightRole = 'downstream';
      else dimmed = true;
    }

    visibleNodeIdMap.set(r.id, r.id);

    return {
      id: r.id,
      type: 'cloudResource',
      position: { x, y },
      ...(parentId ? { parentId, extent: 'parent' as const } : {}),
      width: NODE_W,
      height: NODE_H,
      data: {
        resource: r,
        findingCount: r.findingIds.length,
        highestSeverity,
        dimmed,
        highlightRole,
      },
    };
  };

  // Emit containers in strict parent-before-child order
  const emitContainerTree = (
    c: ContainerNode,
    x: number,
    y: number,
    parentId?: string,
    ancestorCollapsed = false,
  ) => {
    const isCollapsed = collapsedIds.has(c.id);
    const size = measureContainer(c.id);
    const stats = getSubtreeStats(c.id);

    if (!ancestorCollapsed) {
      visibleNodeIdMap.set(c.id, c.id);
      flowNodes.push({
        id: c.id,
        type: 'cloudContainer',
        position: { x, y },
        ...(parentId ? { parentId, extent: 'parent' as const } : {}),
        width: size.width,
        height: size.height,
        style: { width: size.width, height: size.height },
        data: {
          container: c,
          isCollapsed,
          childCount: stats.count,
          findingCount: stats.findings,
        },
      });
    } else if (parentId) {
      const topVisible = visibleNodeIdMap.get(parentId) ?? parentId;
      visibleNodeIdMap.set(c.id, topVisible);
    }

    if (ancestorCollapsed || isCollapsed) {
      // Map all hidden descendants to this collapsed container so edges route cleanly
      const mapHiddenDescendants = (curCid: string, targetVisibleId: string) => {
        for (const r of resourcesByContainer.get(curCid) ?? []) {
          visibleNodeIdMap.set(r.id, targetVisibleId);
        }
        for (const sub of childContainersByParent.get(curCid) ?? []) {
          visibleNodeIdMap.set(sub.id, targetVisibleId);
          mapHiddenDescendants(sub.id, targetVisibleId);
        }
      };
      const targetVis = ancestorCollapsed ? (visibleNodeIdMap.get(c.id) ?? c.id) : c.id;
      mapHiddenDescendants(c.id, targetVis);
      return;
    }

    const childSubs = childContainersByParent.get(c.id) ?? [];
    const directRes = resourcesByContainer.get(c.id) ?? [];

    let cursorY = CONTAINER_HEADER_H;

    if (childSubs.length > 0) {
      const subCols = childSubs.length >= 2 ? 2 : 1;
      const subSizes = childSubs.map((s) => measureContainer(s.id));
      const colWidths: number[] = new Array(subCols).fill(0);
      const rowHeights: number[] = [];
      for (let i = 0; i < childSubs.length; i++) {
        colWidths[i % subCols] = Math.max(colWidths[i % subCols], subSizes[i].width);
        rowHeights[Math.floor(i / subCols)] = Math.max(
          rowHeights[Math.floor(i / subCols)] ?? 0,
          subSizes[i].height,
        );
      }

      const colOffsets: number[] = [];
      let accX = CONTAINER_PAD_X;
      for (let col = 0; col < subCols; col++) {
        colOffsets[col] = accX;
        accX += colWidths[col] + NODE_GAP_X;
      }

      const rowOffsets: number[] = [];
      let accY = cursorY;
      for (let row = 0; row < rowHeights.length; row++) {
        rowOffsets[row] = accY;
        accY += rowHeights[row] + NODE_GAP_Y;
      }

      for (let i = 0; i < childSubs.length; i++) {
        const col = i % subCols;
        const row = Math.floor(i / subCols);
        emitContainerTree(childSubs[i], colOffsets[col], rowOffsets[row], c.id, false);
      }

      cursorY = accY;
    }

    if (directRes.length > 0) {
      const isVpc = c.kind === 'vpc';
      const cols = isVpc ? Math.min(3, directRes.length) : Math.min(2, directRes.length);
      for (let i = 0; i < directRes.length; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const rx = CONTAINER_PAD_X + col * (NODE_W + NODE_GAP_X);
        const ry = cursorY + row * (NODE_H + NODE_GAP_Y);
        flowNodes.push(makeResourceFlowNode(directRes[i], rx, ry, c.id));
      }
    }
  };

  // Layout top-level VPC containers stacked vertically on the left
  let vpcCursorY = 0;
  let maxVpcWidth = 0;
  for (const vpc of topContainers) {
    const size = measureContainer(vpc.id);
    emitContainerTree(vpc, 0, vpcCursorY, undefined, false);
    vpcCursorY += size.height + VPC_GAP_Y;
    maxVpcWidth = Math.max(maxVpcWidth, size.width);
  }

  // Layout standalone / global / data / external-module resources in clean columns to the right
  if (standaloneResources.length > 0) {
    const startX = maxVpcWidth > 0 ? maxVpcWidth + ROOT_GAP_X : 0;
    const cols = topContainers.length > 0 ? Math.min(2, standaloneResources.length) : Math.min(4, standaloneResources.length);
    for (let i = 0; i < standaloneResources.length; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const rx = startX + col * (NODE_W + NODE_GAP_X);
      const ry = row * (NODE_H + NODE_GAP_Y);
      flowNodes.push(makeResourceFlowNode(standaloneResources[i], rx, ry));
    }
  }

  // Build visible edges
  const flowEdges: Edge[] = [];
  const emittedEdgePairs = new Set<string>();

  for (const edge of graph.edges) {
    if (!filteredNodeIds.has(edge.source) && !containersById.has(edge.source)) continue;
    if (!filteredNodeIds.has(edge.target) && !containersById.has(edge.target)) continue;

    const visSrc = visibleNodeIdMap.get(edge.source);
    const visTgt = visibleNodeIdMap.get(edge.target);
    if (!visSrc || !visTgt || visSrc === visTgt) continue;

    const pairKey = `${visSrc}->${visTgt}:${edge.kind}`;
    if (emittedEdgePairs.has(pairKey)) continue;
    emittedEdgePairs.add(pairKey);

    const isHighlighted =
      selectedId !== null &&
      (edge.source === selectedId ||
        edge.target === selectedId ||
        visSrc === selectedId ||
        visTgt === selectedId);
    const isDimmed = selectedId !== null && !isHighlighted;

    const strokeColor = isHighlighted
      ? edge.target === selectedId || visTgt === selectedId
        ? '#1A73E8'
        : '#C2410C'
      : edge.kind === 'depends_on'
        ? '#8F4B00'
        : '#80868B';

    flowEdges.push({
      id: `flow:${pairKey}`,
      source: visSrc,
      target: visTgt,
      animated: false,
      label: edge.kind === 'depends_on' ? 'depends_on' : undefined,
      style: {
        stroke: strokeColor,
        strokeWidth: isHighlighted ? 2.2 : 1.5,
        strokeDasharray: edge.kind === 'depends_on' ? '6 4' : undefined,
        opacity: isDimmed ? 0.18 : 0.9,
      },
      labelStyle: {
        fontSize: 10,
        fill: '#5F6368',
        fontFamily: 'IBM Plex Mono, monospace',
      },
    });
  }

  return { flowNodes, flowEdges };
}

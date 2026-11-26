import { computeCompoundFlowLayout, ContainerFlowData, ResourceFlowData } from '../engine/layoutEngine';
import { ContainerNode, InfraGraph, ResourceNode } from '../engine/types';
import { CATALOG_BY_TYPE } from './catalog';
import { TerraformTargetType } from './types';

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '&#xa;');
}

function getDrawioContainerType(c: ContainerNode): TerraformTargetType {
  if (c.kind === 'vpc') {
    return c.provider === 'alicloud' ? 'alicloud_vpc' : 'google_compute_network';
  }
  if (c.kind === 'subnet') {
    return c.provider === 'alicloud' ? 'alicloud_vswitch' : 'google_compute_subnetwork';
  }
  return 'skip';
}

function getContainerStyle(c: ContainerNode): string {
  const isAli = c.provider === 'alicloud';
  if (c.kind === 'vpc') {
    const stroke = isAli ? '#C2410C' : '#1A73E8';
    const fill = isAli ? '#FFF7ED' : '#F8FAFF';
    const font = isAli ? '#9A3412' : '#174EA6';
    return `swimlane;startSize=36;rounded=1;arcSize=8;html=1;whiteSpace=wrap;container=1;collapsible=0;strokeColor=${stroke};fillColor=${fill};fontColor=${font};fontStyle=1;fontSize=12;strokeWidth=2;`;
  }
  if (c.kind === 'subnet') {
    const stroke = isAli ? '#FB923C' : '#4285F4';
    const fill = isAli ? '#FFFBF7' : '#F1F6FE';
    return `swimlane;startSize=32;rounded=1;arcSize=8;html=1;whiteSpace=wrap;container=1;collapsible=0;dashed=1;strokeColor=${stroke};fillColor=${fill};fontColor=#202124;fontStyle=1;fontSize=11;strokeWidth=1.5;`;
  }
  return 'swimlane;startSize=30;rounded=1;arcSize=8;html=1;whiteSpace=wrap;container=1;collapsible=0;dashed=1;strokeColor=#9AA0A6;fillColor=#F8F9FA;fontColor=#3C4043;fontSize=11;';
}

function getResourceStyle(r: ResourceNode): string {
  const isAli = r.provider === 'alicloud';
  const stroke = isAli ? '#C2410C' : r.provider === 'gcp' ? '#1A73E8' : '#5F6368';
  const fill = r.category === 'security' ? '#FEF7E0' : r.category === 'database' ? '#E6F4EA' : '#FFFFFF';
  return `rounded=1;whiteSpace=wrap;html=1;arcSize=10;fillColor=${fill};strokeColor=${stroke};fontColor=#202124;fontSize=11;strokeWidth=1.5;spacing=6;`;
}

function resolveRoundTripTargetType(r: ResourceNode, graphTypes: Set<string>): string {
  if (r.blockType !== 'resource') return 'skip';
  if (CATALOG_BY_TYPE.has(r.resourceType as Exclude<TerraformTargetType, 'skip'>)) {
    return r.resourceType;
  }
  // Companion resources automatically emitted alongside primary resources
  if (r.resourceType === 'google_compute_router' && graphTypes.has('google_compute_router_nat')) {
    return 'skip';
  }
  if (r.resourceType === 'alicloud_eip_address' || r.resourceType === 'alicloud_eip_association') {
    return 'skip';
  }
  if (r.resourceType === 'alicloud_security_group_rule' && graphTypes.has('alicloud_security_group')) {
    return 'skip';
  }
  if (r.resourceType === 'google_compute_router') return 'google_compute_router_nat';
  if (r.resourceType === 'alicloud_security_group_rule') return 'alicloud_security_group';
  return 'skip';
}

export function buildDrawioXml(graph: InfraGraph, workspaceLabel: string): string {
  const layout = computeCompoundFlowLayout(graph);
  const graphTypes = new Set(graph.nodes.map((n) => n.resourceType));

  const cellIdMap = new Map<string, string>();
  let nextNumericId = 2;
  for (const node of layout.flowNodes) {
    cellIdMap.set(node.id, String(nextNumericId++));
  }

  const lines: string[] = [];
  lines.push(
    `<mxfile host="TerraLens" modified="${new Date().toISOString()}" agent="TerraLens Exporter" version="1.0.0">`,
  );
  lines.push(
    `  <diagram id="terralens-topology" name="${escapeXmlAttr(workspaceLabel || 'Terraform Architecture')}">`,
  );
  lines.push(
    '    <mxGraphModel dx="1420" dy="860" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1600" pageHeight="1200" math="0" shadow="0">',
  );
  lines.push('      <root>');
  lines.push('        <mxCell id="0" />');
  lines.push('        <mxCell id="1" parent="0" />');

  for (const flowNode of layout.flowNodes) {
    const drawId = cellIdMap.get(flowNode.id)!;
    const parentDrawId = flowNode.parentId ? cellIdMap.get(flowNode.parentId) ?? '1' : '1';
    const x = Math.round(flowNode.position.x);
    const y = Math.round(flowNode.position.y);
    const w = Math.round(flowNode.width ?? 248);
    const h = Math.round(flowNode.height ?? 84);

    if (flowNode.type === 'cloudContainer') {
      const data = flowNode.data as ContainerFlowData;
      const c = data.container;
      const targetType = getDrawioContainerType(c);
      const label = [c.label, c.cidr || c.subtitle].filter(Boolean).join('\n');
      const logicalName = c.label.split('.').pop()?.replace(/[^a-zA-Z0-9_]/g, '_') || 'vpc';

      lines.push(
        `        <object id="${drawId}" label="${escapeXmlAttr(label)}" terralensType="${targetType}" terralensProvider="${c.provider}" terralensLogicalName="${escapeXmlAttr(logicalName)}"${c.cidr ? ` terralensCidr="${escapeXmlAttr(c.cidr)}"` : ''}>`,
      );
      lines.push(
        `          <mxCell style="${getContainerStyle(c)}" vertex="1" parent="${parentDrawId}">`,
      );
      lines.push(
        `            <mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry" />`,
      );
      lines.push('          </mxCell>');
      lines.push('        </object>');
    } else if (flowNode.type === 'cloudResource') {
      const data = flowNode.data as ResourceFlowData;
      const r = data.resource;
      const targetType = resolveRoundTripTargetType(r, graphTypes);
      const subtitle = r.subtitle && r.subtitle !== r.resourceType ? r.subtitle : r.resourceType;
      const label = `${r.label}\n(${subtitle})`;

      lines.push(
        `        <object id="${drawId}" label="${escapeXmlAttr(label)}" terralensType="${targetType}" terralensProvider="${r.provider}" terralensLogicalName="${escapeXmlAttr(r.logicalName)}" terralensAddress="${escapeXmlAttr(r.address)}"${r.cidr ? ` terralensCidr="${escapeXmlAttr(r.cidr)}"` : ''}>`,
      );
      lines.push(
        `          <mxCell style="${getResourceStyle(r)}" vertex="1" parent="${parentDrawId}">`,
      );
      lines.push(
        `            <mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry" />`,
      );
      lines.push('          </mxCell>');
      lines.push('        </object>');
    }
  }

  for (const edge of layout.flowEdges) {
    const src = cellIdMap.get(edge.source);
    const tgt = cellIdMap.get(edge.target);
    if (!src || !tgt) continue;
    const drawEdgeId = String(nextNumericId++);
    const labelStr = typeof edge.label === 'string' ? edge.label : '';
    lines.push(
      `        <mxCell id="${drawEdgeId}" value="${escapeXmlAttr(labelStr)}" style="edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#5F6368;strokeWidth=1.5;" edge="1" parent="1" source="${src}" target="${tgt}">`,
    );
    lines.push('          <mxGeometry relative="1" as="geometry" />');
    lines.push('        </mxCell>');
  }

  lines.push('      </root>');
  lines.push('    </mxGraphModel>');
  lines.push('  </diagram>');
  lines.push('</mxfile>');
  return lines.join('\n');
}

export function exportGraphAsDrawioFile(graph: InfraGraph, workspaceLabel: string): void {
  const xml = buildDrawioXml(graph, workspaceLabel);
  const slug =
    (workspaceLabel || 'terralens-topology')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'terralens-topology';
  const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}.drawio`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

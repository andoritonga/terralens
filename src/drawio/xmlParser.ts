import { DrawioDiagramPage, DrawioEdge, DrawioVertex } from './types';

interface XmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16)),
    )
    .replace(/&#([0-9]+);/g, (_, dec: string) =>
      String.fromCodePoint(parseInt(dec, 10)),
    )
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/g, '&');
}

function parseAttributes(attrText: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = attrRegex.exec(attrText)) !== null) {
    attrs[m[1]] = decodeXmlEntities(m[2] ?? m[3] ?? '');
  }
  return attrs;
}

function parseXmlString(xml: string): XmlNode | null {
  const root: XmlNode = { tag: '__root__', attrs: {}, children: [], text: '' };
  const stack: XmlNode[] = [root];
  let i = 0;
  const len = xml.length;

  while (i < len) {
    const lt = xml.indexOf('<', i);
    if (lt === -1) {
      stack[stack.length - 1].text += decodeXmlEntities(xml.slice(i));
      break;
    }

    if (lt > i) {
      stack[stack.length - 1].text += decodeXmlEntities(xml.slice(i, lt));
    }

    // Comments <!-- ... -->
    if (xml.startsWith('<!--', lt)) {
      const endComment = xml.indexOf('-->', lt + 4);
      if (endComment === -1) break;
      i = endComment + 3;
      continue;
    }

    // CDATA <![CDATA[ ... ]]>
    if (xml.startsWith('<![CDATA[', lt)) {
      const endCdata = xml.indexOf(']]>', lt + 9);
      if (endCdata === -1) break;
      stack[stack.length - 1].text += xml.slice(lt + 9, endCdata);
      i = endCdata + 3;
      continue;
    }

    // XML declaration <?...?> or DOCTYPE <!...>
    if (xml.startsWith('<?', lt) || xml.startsWith('<!', lt)) {
      const gt = xml.indexOf('>', lt + 2);
      if (gt === -1) break;
      i = gt + 1;
      continue;
    }

    // Closing tag </tag>
    if (xml.startsWith('</', lt)) {
      const gt = xml.indexOf('>', lt + 2);
      if (gt === -1) break;
      const closeName = xml.slice(lt + 2, gt).trim();
      for (let s = stack.length - 1; s > 0; s--) {
        if (stack[s].tag === closeName) {
          stack.length = s;
          break;
        }
      }
      i = gt + 1;
      continue;
    }

    // Opening or self-closing tag (respecting quotes)
    let pos = lt + 1;
    let inQuote: string | null = null;
    while (pos < len) {
      const ch = xml[pos];
      if (inQuote) {
        if (ch === inQuote) inQuote = null;
      } else {
        if (ch === '"' || ch === "'") inQuote = ch;
        else if (ch === '>') break;
      }
      pos++;
    }
    if (pos >= len) break;

    let tagInner = xml.slice(lt + 1, pos).trim();
    const selfClosing = tagInner.endsWith('/');
    if (selfClosing) {
      tagInner = tagInner.slice(0, -1).trim();
    }

    const spaceIdx = tagInner.search(/\s/);
    const tagName = spaceIdx === -1 ? tagInner : tagInner.slice(0, spaceIdx);
    const attrStr = spaceIdx === -1 ? '' : tagInner.slice(spaceIdx + 1);
    const node: XmlNode = {
      tag: tagName,
      attrs: parseAttributes(attrStr),
      children: [],
      text: '',
    };

    stack[stack.length - 1].children.push(node);
    if (!selfClosing) {
      stack.push(node);
    }
    i = pos + 1;
  }

  return root.children[0] ?? null;
}

export function cleanDrawioLabel(raw: string): string {
  if (!raw) return '';
  const withNewlines = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  const decoded = decodeXmlEntities(withNewlines);
  return decoded
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

function findDescendants(node: XmlNode, tag: string, acc: XmlNode[] = []): XmlNode[] {
  if (node.tag === tag) acc.push(node);
  for (const child of node.children) {
    findDescendants(child, tag, acc);
  }
  return acc;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const cleaned = base64.replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const bin = atob(cleaned);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }
  // Fallback lookup if running in a minimal JS runtime without atob
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const cleanPad = cleaned.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((cleanPad.length * 3) / 4));
  let ptr = 0;
  for (let i = 0; i < cleanPad.length; i += 4) {
    const c0 = alphabet.indexOf(cleanPad[i]);
    const c1 = alphabet.indexOf(cleanPad[i + 1]);
    const c2 = i + 2 < cleanPad.length ? alphabet.indexOf(cleanPad[i + 2]) : -1;
    const c3 = i + 3 < cleanPad.length ? alphabet.indexOf(cleanPad[i + 3]) : -1;
    out[ptr++] = (c0 << 2) | (c1 >> 4);
    if (c2 !== -1) out[ptr++] = ((c1 & 15) << 4) | (c2 >> 2);
    if (c3 !== -1) out[ptr++] = ((c2 & 3) << 6) | c3;
  }
  return out;
}

async function inflateDrawioDiagramText(compressedText: string): Promise<string> {
  const trimmed = compressedText.trim();
  if (!trimmed) {
    throw new Error('Diagram page is empty.');
  }
  if (trimmed.startsWith('<mxGraphModel')) {
    return trimmed;
  }

  const rawBytes = base64ToUint8Array(trimmed);
  if (typeof DecompressionStream !== 'function') {
    throw new Error(
      'DecompressionStream is unavailable in this runtime. Export draw.io with "Compressed" disabled or use a modern browser.',
    );
  }

  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  await writer.write(new Uint8Array(rawBytes));
  await writer.close();

  const inflatedBuf = await new Response(ds.readable).arrayBuffer();
  const decoded = new TextDecoder().decode(inflatedBuf);
  if (decoded.startsWith('<')) return decoded;
  try {
    return decodeURIComponent(decoded);
  } catch {
    return decoded;
  }
}

interface RawCellEntry {
  id: string;
  cellNode: XmlNode;
  wrapperAttrs?: Record<string, string>;
  mergedAttrs: Record<string, string>;
  rawValue: string;
  label: string;
  style: string;
  parentCellId: string;
  geom?: XmlNode;
}

interface Point2D {
  x: number;
  y: number;
}

interface RawEdgeRecord {
  id: string;
  sourceId?: string;
  targetId?: string;
  parentCellId: string;
  label: string;
  style: string;
  sourcePoint?: Point2D;
  targetPoint?: Point2D;
}

function isTextCellStyle(style: string): boolean {
  const s = style.toLowerCase();
  return (
    (s.startsWith('text;') || s.includes(';text;') || /\btext\b/.test(s)) &&
    !s.includes('shape=') &&
    !s.includes('pricon=') &&
    !s.includes('image=') &&
    !s.includes('swimlane')
  );
}

function isStencilStyle(style: string): boolean {
  return /mxgraph\.gcp2|pricon=|img\/lib\/google|img\/lib\/gcp2|mxgraph\.alibaba_cloud|img\/lib\/alibaba_cloud|img\/lib\/aliyun/i.test(
    style,
  );
}

function readGeometryPoint(geom: XmlNode | undefined, role: 'sourcePoint' | 'targetPoint'): Point2D | undefined {
  if (!geom) return undefined;
  const pt = geom.children.find((c) => c.tag === 'mxPoint' && c.attrs.as === role);
  if (!pt) return undefined;
  const x = Number(pt.attrs.x);
  const y = Number(pt.attrs.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
  return { x, y };
}

function rectDistanceToPoint(v: DrawioVertex, pt: Point2D, expand = 18): number | null {
  if (v.width <= 0 || v.height <= 0) return null;
  if (
    pt.x < v.absX - expand ||
    pt.x > v.absX + v.width + expand ||
    pt.y < v.absY - expand ||
    pt.y > v.absY + v.height + expand
  ) {
    return null;
  }
  const cx = v.absX + v.width / 2;
  const cy = v.absY + v.height / 2;
  return Math.hypot(pt.x - cx, pt.y - cy);
}

function extractCellsFromModel(
  modelNode: XmlNode,
  pageId: string,
  pageName: string,
): DrawioDiagramPage {
  const rootNode = modelNode.children.find((c) => c.tag === 'root') ?? modelNode;
  const entries: RawCellEntry[] = [];

  const collectEntry = (cellNode: XmlNode, wrapperAttrs?: Record<string, string>) => {
    const mergedAttrs = wrapperAttrs
      ? { ...wrapperAttrs, ...cellNode.attrs }
      : cellNode.attrs;
    const id = wrapperAttrs?.id ?? cellNode.attrs.id ?? '';
    if (!id || id === '0' || id === '1') return;

    const rawValue = wrapperAttrs?.label ?? cellNode.attrs.value ?? '';
    entries.push({
      id,
      cellNode,
      wrapperAttrs,
      mergedAttrs,
      rawValue,
      label: cleanDrawioLabel(rawValue),
      style: cellNode.attrs.style ?? '',
      parentCellId: cellNode.attrs.parent ?? '1',
      geom: cellNode.children.find((c) => c.tag === 'mxGeometry'),
    });
  };

  for (const child of rootNode.children) {
    if (child.tag === 'mxCell') {
      collectEntry(child);
    } else if (child.tag === 'object' || child.tag === 'UserObject') {
      const innerCell = child.children.find((c) => c.tag === 'mxCell');
      if (innerCell) {
        collectEntry(innerCell, child.attrs);
      }
    }
  }

  // Pass 1: Identify all edge cells first regardless of XML child ordering
  const edgeIds = new Set<string>();
  const rawEdges: RawEdgeRecord[] = [];

  for (const entry of entries) {
    const sourcePoint = readGeometryPoint(entry.geom, 'sourcePoint');
    const targetPoint = readGeometryPoint(entry.geom, 'targetPoint');
    const isEdgeCell =
      entry.cellNode.attrs.edge === '1' ||
      Boolean(entry.cellNode.attrs.source && entry.cellNode.attrs.target) ||
      (entry.cellNode.attrs.vertex !== '1' && Boolean(sourcePoint && targetPoint));

    if (isEdgeCell) {
      edgeIds.add(entry.id);
      rawEdges.push({
        id: entry.id,
        sourceId: entry.cellNode.attrs.source || undefined,
        targetId: entry.cellNode.attrs.target || undefined,
        parentCellId: entry.parentCellId,
        label: entry.label,
        style: entry.style,
        sourcePoint,
        targetPoint,
      });
    }
  }

  const edgeById = new Map(rawEdges.map((e) => [e.id, e]));

  // Pass 2: Collect vertices while filtering edgeLabel cells onto parent edges
  let rawVertices: DrawioVertex[] = [];
  for (const entry of entries) {
    if (edgeIds.has(entry.id)) continue;

    const isEdgeLabel =
      entry.style.toLowerCase().includes('edgelabel') ||
      edgeIds.has(entry.parentCellId);

    if (isEdgeLabel) {
      const parentEdge = edgeById.get(entry.parentCellId);
      if (parentEdge && entry.label) {
        parentEdge.label = parentEdge.label
          ? `${parentEdge.label} ${entry.label}`
          : entry.label;
      }
      continue;
    }

    const isExplicitVertex =
      entry.cellNode.attrs.vertex === '1' ||
      Boolean(entry.style) ||
      Boolean(entry.rawValue) ||
      Boolean(entry.wrapperAttrs?.terralensType);

    if (!isExplicitVertex) continue;

    const metadata: Record<string, string> = {};
    for (const [k, v] of Object.entries(entry.mergedAttrs)) {
      if (
        k !== 'id' &&
        k !== 'value' &&
        k !== 'label' &&
        k !== 'style' &&
        k !== 'parent' &&
        k !== 'vertex' &&
        k !== 'edge' &&
        k !== 'source' &&
        k !== 'target'
      ) {
        metadata[k] = v;
      }
    }

    const x = Number(entry.geom?.attrs.x ?? 0) || 0;
    const y = Number(entry.geom?.attrs.y ?? 0) || 0;
    const width = Number(entry.geom?.attrs.width ?? 0) || 0;
    const height = Number(entry.geom?.attrs.height ?? 0) || 0;

    rawVertices.push({
      id: entry.id,
      label: entry.label,
      rawValue: entry.rawValue,
      style: entry.style,
      parentCellId: entry.parentCellId,
      x,
      y,
      width,
      height,
      absX: x,
      absY: y,
      metadata,
    });
  }

  // Pass 3: Resolve absolute diagram coordinates up parentCellId chain
  const byId = new Map(rawVertices.map((v) => [v.id, v]));
  const absCache = new Map<string, Point2D>();

  const computeAbs = (
    v: DrawioVertex,
    visiting = new Set<string>(),
  ): Point2D => {
    const cached = absCache.get(v.id);
    if (cached) return cached;
    if (visiting.has(v.id)) return { x: v.x, y: v.y };
    visiting.add(v.id);

    const parent = byId.get(v.parentCellId);
    const pos = parent
      ? (() => {
          const p = computeAbs(parent, visiting);
          return { x: p.x + v.x, y: p.y + v.y };
        })()
      : { x: v.x, y: v.y };
    absCache.set(v.id, pos);
    return pos;
  };

  for (const v of rawVertices) {
    const abs = computeAbs(v);
    v.absX = abs.x;
    v.absY = abs.y;
  }

  // Pass 4: Merge draw.io group wrappers (1 icon + text captions) and adjacent captions
  const childrenByParent = new Map<string, DrawioVertex[]>();
  for (const v of rawVertices) {
    const list = childrenByParent.get(v.parentCellId) ?? [];
    list.push(v);
    childrenByParent.set(v.parentCellId, list);
  }

  const removedIds = new Set<string>();
  const idRedirect = new Map<string, string>();
  const resolveRedirect = (id: string): string => {
    let cur = id;
    const seen = new Set<string>();
    while (idRedirect.has(cur) && !seen.has(cur)) {
      seen.add(cur);
      cur = idRedirect.get(cur)!;
    }
    return cur;
  };

  for (const g of rawVertices) {
    if (removedIds.has(g.id)) continue;
    const directChildren = childrenByParent.get(g.id) ?? [];
    if (directChildren.length === 0) continue;

    const gStyle = g.style.toLowerCase();
    const looksLikeGroupWrapper =
      /\bgroup\b/.test(gStyle) ||
      (!g.label && !gStyle.includes('swimlane') && directChildren.length >= 2);
    if (!looksLikeGroupWrapper) continue;

    const hasGrandchildren = directChildren.some(
      (c) => (childrenByParent.get(c.id)?.length ?? 0) > 0,
    );
    if (hasGrandchildren) continue;

    const shapeChildren = directChildren.filter((c) => !isTextCellStyle(c.style));
    const textChildren = directChildren.filter((c) => isTextCellStyle(c.style));

    if (shapeChildren.length <= 1 && textChildren.length >= 1) {
      const primaryShape = shapeChildren[0];
      const mergedLabels = [
        g.label,
        primaryShape?.label ?? '',
        ...textChildren.map((tc) => tc.label),
      ].filter(Boolean);

      g.label = mergedLabels.join('\n');
      g.rawValue = g.label;
      g.style = primaryShape ? `${primaryShape.style};${g.style}` : g.style;
      if (primaryShape) {
        g.metadata = { ...primaryShape.metadata, ...g.metadata };
        if (g.width <= 0 || g.height <= 0) {
          g.width = primaryShape.width;
          g.height = primaryShape.height;
          g.absX = primaryShape.absX;
          g.absY = primaryShape.absY;
        }
      }
      for (const tc of textChildren) {
        g.metadata = { ...tc.metadata, ...g.metadata };
      }

      for (const child of directChildren) {
        removedIds.add(child.id);
        idRedirect.set(child.id, g.id);
      }
    }
  }

  // Also pair standalone unlabelled stencil icons with an adjacent text caption
  const claimableTexts = rawVertices.filter(
    (v) => !removedIds.has(v.id) && isTextCellStyle(v.style) && Boolean(v.label),
  );
  for (const icon of rawVertices) {
    if (removedIds.has(icon.id)) continue;
    if (icon.label || !isStencilStyle(icon.style)) continue;

    const iconCx = icon.absX + icon.width / 2;
    const iconCy = icon.absY + icon.height / 2;

    let bestCaption: DrawioVertex | undefined;
    let bestScore = Infinity;

    for (const txt of claimableTexts) {
      if (removedIds.has(txt.id)) continue;
      if (txt.parentCellId !== icon.parentCellId) continue;
      if ((childrenByParent.get(txt.id)?.length ?? 0) > 0) continue;

      const dx = Math.max(
        0,
        txt.absX - (icon.absX + icon.width),
        icon.absX - (txt.absX + txt.width),
      );
      const dy = Math.max(
        0,
        txt.absY - (icon.absY + icon.height),
        icon.absY - (txt.absY + txt.height),
      );
      const edgeGap = Math.hypot(dx, dy);
      if (edgeGap > 32) continue;

      const txtCx = txt.absX + txt.width / 2;
      const txtCy = txt.absY + txt.height / 2;
      const centerDist = Math.hypot(iconCx - txtCx, iconCy - txtCy);
      if (centerDist < bestScore) {
        bestScore = centerDist;
        bestCaption = txt;
      }
    }

    if (bestCaption) {
      icon.label = bestCaption.label;
      icon.rawValue = bestCaption.rawValue;
      removedIds.add(bestCaption.id);
      idRedirect.set(bestCaption.id, icon.id);
    }
  }

  rawVertices = rawVertices.filter((v) => !removedIds.has(v.id));
  for (const v of rawVertices) {
    v.parentCellId = resolveRedirect(v.parentCellId);
  }

  // Pass 5: Redirect edge endpoints & snap floating sourcePoint/targetPoint arrows
  const finalById = new Map(rawVertices.map((v) => [v.id, v]));

  const findVertexAtPoint = (pt: Point2D): DrawioVertex | undefined => {
    const hits: Array<{ v: DrawioVertex; isSwimlane: boolean; area: number; dist: number }> = [];
    for (const v of rawVertices) {
      const dist = rectDistanceToPoint(v, pt, 18);
      if (dist === null) continue;
      const s = v.style.toLowerCase();
      const isSwimlane = s.includes('swimlane') || s.includes('container=1');
      hits.push({
        v,
        isSwimlane,
        area: Math.max(1, v.width * v.height),
        dist,
      });
    }
    if (hits.length === 0) return undefined;
    hits.sort((a, b) => {
      if (a.isSwimlane !== b.isSwimlane) return a.isSwimlane ? 1 : -1;
      if (Math.abs(a.area - b.area) > 100) return a.area - b.area;
      return a.dist - b.dist;
    });
    return hits[0].v;
  };

  const edges: DrawioEdge[] = [];
  for (const re of rawEdges) {
    let sourceId = re.sourceId ? resolveRedirect(re.sourceId) : undefined;
    let targetId = re.targetId ? resolveRedirect(re.targetId) : undefined;

    const parentOffset =
      re.parentCellId !== '0' && re.parentCellId !== '1'
        ? finalById.get(resolveRedirect(re.parentCellId))
        : undefined;
    const ox = parentOffset?.absX ?? 0;
    const oy = parentOffset?.absY ?? 0;

    if ((!sourceId || !finalById.has(sourceId)) && re.sourcePoint) {
      const snapped = findVertexAtPoint({
        x: re.sourcePoint.x + ox,
        y: re.sourcePoint.y + oy,
      });
      if (snapped) sourceId = snapped.id;
    }

    if ((!targetId || !finalById.has(targetId)) && re.targetPoint) {
      const snapped = findVertexAtPoint({
        x: re.targetPoint.x + ox,
        y: re.targetPoint.y + oy,
      });
      if (snapped) targetId = snapped.id;
    }

    if (sourceId && targetId && sourceId !== targetId && finalById.has(sourceId) && finalById.has(targetId)) {
      edges.push({
        id: re.id,
        sourceId,
        targetId,
        label: re.label,
        style: re.style,
      });
    }
  }

  return {
    id: pageId,
    name: pageName,
    vertices: rawVertices,
    edges,
  };
}

export async function parseDrawioDocument(rawInput: string): Promise<DrawioDiagramPage[]> {
  let content = rawInput.trim();
  if (!content) {
    throw new Error('Draw.io file is empty.');
  }

  // Support .drawio.svg exports whose <svg content="..."> embeds the mxfile XML
  if (content.startsWith('<svg') || content.includes('<svg ')) {
    const svgRoot = parseXmlString(content);
    const embedded = svgRoot?.attrs.content;
    if (embedded && embedded.includes('mxfile')) {
      content = embedded.trim();
    } else {
      throw new Error(
        'SVG file does not contain embedded draw.io mxfile metadata.',
      );
    }
  }

  const root = parseXmlString(content);
  if (!root) {
    throw new Error('Invalid XML content in Draw.io file.');
  }

  if (root.tag === 'mxGraphModel') {
    return [extractCellsFromModel(root, 'page-1', 'Page-1')];
  }

  const diagramNodes =
    root.tag === 'mxfile'
      ? root.children.filter((c) => c.tag === 'diagram')
      : findDescendants(root, 'diagram');

  if (diagramNodes.length === 0) {
    const fallbackModel = findDescendants(root, 'mxGraphModel')[0];
    if (fallbackModel) {
      return [extractCellsFromModel(fallbackModel, 'page-1', 'Page-1')];
    }
    throw new Error(
      'No <diagram> or <mxGraphModel> found. Ensure the file is a valid .drawio XML export.',
    );
  }

  const pages: DrawioDiagramPage[] = [];
  for (let idx = 0; idx < diagramNodes.length; idx++) {
    const dNode = diagramNodes[idx];
    const pageId = dNode.attrs.id || `page-${idx + 1}`;
    const pageName = dNode.attrs.name || `Page-${idx + 1}`;

    let modelNode = dNode.children.find((c) => c.tag === 'mxGraphModel');
    if (!modelNode && dNode.text.trim()) {
      const inflatedXml = await inflateDrawioDiagramText(dNode.text);
      const parsedModel = parseXmlString(inflatedXml);
      if (parsedModel?.tag === 'mxGraphModel') {
        modelNode = parsedModel;
      } else if (parsedModel) {
        modelNode = findDescendants(parsedModel, 'mxGraphModel')[0];
      }
    }

    if (!modelNode) {
      throw new Error(`Could not extract mxGraphModel from diagram page "${pageName}".`);
    }

    pages.push(extractCellsFromModel(modelNode, pageId, pageName));
  }

  return pages;
}

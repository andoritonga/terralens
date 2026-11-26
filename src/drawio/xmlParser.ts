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

function extractCellsFromModel(
  modelNode: XmlNode,
  pageId: string,
  pageName: string,
): DrawioDiagramPage {
  const rootNode =
    modelNode.children.find((c) => c.tag === 'root') ?? modelNode;

  const rawVertices: DrawioVertex[] = [];
  const edges: DrawioEdge[] = [];

  const handleCellNode = (cellNode: XmlNode, wrapperAttrs?: Record<string, string>) => {
    const mergedAttrs = wrapperAttrs
      ? { ...wrapperAttrs, ...cellNode.attrs }
      : cellNode.attrs;

    const id = wrapperAttrs?.id ?? cellNode.attrs.id ?? '';
    if (!id || id === '0' || id === '1') return;

    const rawValue = wrapperAttrs?.label ?? cellNode.attrs.value ?? '';
    const style = cellNode.attrs.style ?? '';
    const parentCellId = cellNode.attrs.parent ?? '1';

    const geom = cellNode.children.find((c) => c.tag === 'mxGeometry');
    const x = Number(geom?.attrs.x ?? 0) || 0;
    const y = Number(geom?.attrs.y ?? 0) || 0;
    const width = Number(geom?.attrs.width ?? 0) || 0;
    const height = Number(geom?.attrs.height ?? 0) || 0;

    if (cellNode.attrs.edge === '1' || (cellNode.attrs.source && cellNode.attrs.target)) {
      if (cellNode.attrs.source && cellNode.attrs.target) {
        edges.push({
          id,
          sourceId: cellNode.attrs.source,
          targetId: cellNode.attrs.target,
          label: cleanDrawioLabel(rawValue),
          style,
        });
      }
      return;
    }

    const isExplicitVertex =
      cellNode.attrs.vertex === '1' ||
      Boolean(style) ||
      Boolean(rawValue) ||
      Boolean(wrapperAttrs?.terralensType);

    if (!isExplicitVertex) return;

    const metadata: Record<string, string> = {};
    for (const [k, v] of Object.entries(mergedAttrs)) {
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

    rawVertices.push({
      id,
      label: cleanDrawioLabel(rawValue),
      rawValue,
      style,
      parentCellId,
      x,
      y,
      width,
      height,
      absX: x,
      absY: y,
      metadata,
    });
  };

  for (const child of rootNode.children) {
    if (child.tag === 'mxCell') {
      handleCellNode(child);
    } else if (child.tag === 'object' || child.tag === 'UserObject') {
      const innerCell = child.children.find((c) => c.tag === 'mxCell');
      if (innerCell) {
        handleCellNode(innerCell, child.attrs);
      }
    }
  }

  // Resolve absolute diagram coordinates up parentCellId chain
  const byId = new Map(rawVertices.map((v) => [v.id, v]));
  const absCache = new Map<string, { x: number; y: number }>();

  const computeAbs = (
    v: DrawioVertex,
    visiting = new Set<string>(),
  ): { x: number; y: number } => {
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

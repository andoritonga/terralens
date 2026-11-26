import { tokenizeHcl } from './lexer';
import {
  HclAttribute,
  HclBlock,
  HclToken,
  HclValue,
  ParsedFileResult,
  ParsedTfvarEntry,
  ParseWarning,
} from './types';

const TOP_LEVEL_KEYWORDS = new Set([
  'resource',
  'data',
  'module',
  'variable',
  'output',
  'locals',
  'provider',
  'terraform',
]);

const KNOWN_REF_PREFIXES = new Set([
  'var',
  'local',
  'module',
  'data',
  'each',
  'count',
  'self',
  'path',
]);

const CLOUD_RESOURCE_PREFIX_REGEX =
  /^(google|alicloud|aws|azurerm|azuread|kubernetes|helm|random|tls|null|time|archive|cloudflare)_/;

export function extractReferencesFromExpr(expr: string): string[] {
  const refs = new Set<string>();
  // Extract dotted identifier chains such as google_compute_network.main.id, var.vpc_cidr, module.vpc.vpc_id
  const chainRegex =
    /\b([a-zA-Z_][a-zA-Z0-9_-]*(?:\s*\.\s*[a-zA-Z0-9_*-]+)+(?:\s*\[[^\]]+\])?)/g;
  let match: RegExpExecArray | null;
  while ((match = chainRegex.exec(expr)) !== null) {
    const cleaned = match[1].replace(/\s+/g, '');
    const firstSegment = cleaned.split('.')[0];
    if (
      KNOWN_REF_PREFIXES.has(firstSegment) ||
      CLOUD_RESOURCE_PREFIX_REGEX.test(firstSegment)
    ) {
      refs.add(cleaned);
    }
  }
  return Array.from(refs);
}

class HclParser {
  private tokens: HclToken[];
  private source: string;
  private file: string;
  private pos = 0;
  public warnings: ParseWarning[] = [];

  constructor(file: string, source: string) {
    this.file = file;
    this.source = source;
    this.tokens = tokenizeHcl(source);
  }

  private peek(offset = 0): HclToken {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  private next(): HclToken {
    const tok = this.peek();
    if (this.pos < this.tokens.length - 1) this.pos++;
    return tok;
  }

  private skipNewlines() {
    while (this.peek().type === 'NEWLINE') {
      this.next();
    }
  }

  private skipStmtSeparator() {
    while (this.peek().type === 'NEWLINE' || this.peek().type === 'COMMA') {
      this.next();
    }
  }

  private peekSkippingNewlines(offset = 0): HclToken {
    let idx = this.pos;
    let seen = 0;
    while (idx < this.tokens.length - 1) {
      const tok = this.tokens[idx];
      if (tok.type !== 'NEWLINE') {
        if (seen === offset) return tok;
        seen++;
      }
      idx++;
    }
    return this.tokens[this.tokens.length - 1];
  }

  public parseTopLevel(): HclBlock[] {
    const blocks: HclBlock[] = [];
    this.skipNewlines();

    while (this.peek().type !== 'EOF') {
      const tok = this.peek();
      if (tok.type === 'IDENT') {
        try {
          const block = this.parseBlock();
          blocks.push(block);
        } catch (err) {
          this.warnings.push({
            file: this.file,
            line: tok.line,
            message: err instanceof Error ? err.message : 'Syntax error while parsing block',
          });
          this.recoverToNextTopLevelBlock();
        }
      } else {
        this.warnings.push({
          file: this.file,
          line: tok.line,
          message: `Unexpected token "${tok.value}" at top level`,
        });
        this.recoverToNextTopLevelBlock();
      }
      this.skipNewlines();
    }

    return blocks;
  }

  public parseRootAttributesOnly(): Record<string, HclAttribute> {
    const attrs: Record<string, HclAttribute> = {};
    this.skipNewlines();
    while (this.peek().type !== 'EOF') {
      const tok = this.peek();
      if (
        (tok.type === 'IDENT' || tok.type === 'STRING') &&
        this.peekSkippingNewlines(1).type === 'EQUALS'
      ) {
        try {
          const attr = this.parseAttribute();
          attrs[attr.name] = attr;
        } catch (err) {
          this.warnings.push({
            file: this.file,
            line: tok.line,
            message: err instanceof Error ? err.message : 'Invalid tfvars assignment',
          });
          while (this.peek().type !== 'NEWLINE' && this.peek().type !== 'EOF') {
            this.next();
          }
        }
      } else {
        this.next();
      }
      this.skipNewlines();
    }
    return attrs;
  }

  private recoverToNextTopLevelBlock() {
    let braceDepth = 0;
    while (this.peek().type !== 'EOF') {
      const t = this.peek();
      if (t.type === 'LBRACE') {
        braceDepth++;
        this.next();
        continue;
      }
      if (t.type === 'RBRACE') {
        if (braceDepth > 0) braceDepth--;
        this.next();
        if (braceDepth === 0) break;
        continue;
      }
      if (
        braceDepth === 0 &&
        t.type === 'IDENT' &&
        TOP_LEVEL_KEYWORDS.has(t.value) &&
        (this.pos === 0 || this.tokens[this.pos - 1]?.type === 'NEWLINE')
      ) {
        break;
      }
      this.next();
    }
  }

  private parseBlock(): HclBlock {
    const typeTok = this.next();
    if (typeTok.type !== 'IDENT') {
      throw new Error(`Expected block type, got "${typeTok.value}"`);
    }

    const labels: string[] = [];
    while (this.peek().type === 'STRING' || this.peek().type === 'IDENT') {
      labels.push(this.next().value);
    }

    this.skipNewlines();
    if (this.peek().type !== 'LBRACE') {
      throw new Error(`Expected "{" after block header "${typeTok.value}"`);
    }
    this.next(); // consume '{'

    const attributes: Record<string, HclAttribute> = {};
    const blocks: HclBlock[] = [];
    const blockRefs = new Set<string>();

    this.skipNewlines();
    while (this.peek().type !== 'RBRACE' && this.peek().type !== 'EOF') {
      const cur = this.peek();

      // Determine if this item is an attribute (`name = ...`) or a nested block (`name ... {`)
      const nextNonNl = this.peekSkippingNewlines(1);
      if (
        (cur.type === 'IDENT' || cur.type === 'STRING') &&
        nextNonNl.type === 'EQUALS'
      ) {
        try {
          const attr = this.parseAttribute();
          attributes[attr.name] = attr;
          for (const ref of attr.references) blockRefs.add(ref);
        } catch (err) {
          this.warnings.push({
            file: this.file,
            line: cur.line,
            message: err instanceof Error ? err.message : 'Failed to parse attribute',
          });
          this.recoverInsideBlock();
        }
      } else if (cur.type === 'IDENT') {
        try {
          const nested = this.parseBlock();
          blocks.push(nested);
          for (const ref of nested.references) blockRefs.add(ref);
        } catch (err) {
          this.warnings.push({
            file: this.file,
            line: cur.line,
            message: err instanceof Error ? err.message : 'Failed to parse nested block',
          });
          this.recoverInsideBlock();
        }
      } else {
        throw new Error(`Unexpected token "${cur.value}" inside block "${typeTok.value}"`);
      }

      this.skipNewlines();
    }

    if (this.peek().type !== 'RBRACE') {
      throw new Error(`Unclosed block "${typeTok.value}" starting at line ${typeTok.line}`);
    }
    const endTok = this.next(); // consume '}'

    const snippet = this.source.slice(typeTok.offset, endTok.endOffset);
    return {
      type: typeTok.value,
      labels,
      attributes,
      blocks,
      file: this.file,
      startLine: typeTok.line,
      endLine: endTok.line,
      sourceSnippet: snippet,
      references: Array.from(blockRefs),
    };
  }

  private recoverInsideBlock() {
    let depth = 0;
    while (this.peek().type !== 'EOF') {
      const t = this.peek();
      if (t.type === 'LBRACE' || t.type === 'LBRACK' || t.type === 'LPAREN') {
        depth++;
        this.next();
        continue;
      }
      if (t.type === 'RBRACE') {
        if (depth === 0) break; // Let outer parseBlock consume closing '}'
        depth--;
        this.next();
        continue;
      }
      if (t.type === 'RBRACK' || t.type === 'RPAREN') {
        if (depth > 0) depth--;
        this.next();
        continue;
      }
      if (depth === 0 && t.type === 'NEWLINE') {
        this.next();
        break;
      }
      this.next();
    }
  }

  private parseAttribute(): HclAttribute {
    const keyTok = this.next();
    this.skipNewlines();
    const eqTok = this.next();
    if (eqTok.type !== 'EQUALS') {
      throw new Error(`Expected "=" after attribute "${keyTok.value}"`);
    }
    this.skipNewlines();

    const exprStartOffset = this.peek().offset;
    const value = this.parseExpression();
    const lastConsumed = this.tokens[Math.max(0, this.pos - 1)];
    const rawExpr = this.source
      .slice(exprStartOffset, lastConsumed.endOffset)
      .trim();

    const refs = extractReferencesFromExpr(rawExpr);

    return {
      name: keyTok.value,
      value,
      rawExpr,
      references: refs,
      line: keyTok.line,
    };
  }

  private parseExpression(): HclValue {
    const startTok = this.peek();
    const first = this.parsePrimaryExpression();

    // Handle trailing binary operators, ternary, splats, indexers on the same logical expression
    let hasSuffix = false;
    let braceBalance = 0;
    let parenBalance = 0;
    let brackBalance = 0;

    while (this.peek().type !== 'EOF') {
      const t = this.peek();
      if (
        braceBalance === 0 &&
        parenBalance === 0 &&
        brackBalance === 0 &&
        (t.type === 'NEWLINE' || t.type === 'COMMA' || t.type === 'RBRACE' || t.type === 'RBRACK' || t.type === 'RPAREN')
      ) {
        break;
      }

      // If next token starts a new attribute (`ident =`) or block (`ident {` / `ident "label"`) at depth 0, stop
      if (
        braceBalance === 0 &&
        parenBalance === 0 &&
        brackBalance === 0 &&
        t.type === 'IDENT' &&
        (this.peekSkippingNewlines(1).type === 'EQUALS' ||
          this.peekSkippingNewlines(1).type === 'LBRACE' ||
          this.peekSkippingNewlines(1).type === 'STRING')
      ) {
        break;
      }

      hasSuffix = true;
      if (t.type === 'LBRACE') braceBalance++;
      else if (t.type === 'RBRACE') braceBalance = Math.max(0, braceBalance - 1);
      else if (t.type === 'LPAREN') parenBalance++;
      else if (t.type === 'RPAREN') parenBalance = Math.max(0, parenBalance - 1);
      else if (t.type === 'LBRACK') brackBalance++;
      else if (t.type === 'RBRACK') brackBalance = Math.max(0, brackBalance - 1);
      this.next();
    }

    if (!hasSuffix) {
      return first;
    }

    const endTok = this.tokens[Math.max(0, this.pos - 1)];
    return this.source.slice(startTok.offset, endTok.endOffset).trim();
  }

  private parsePrimaryExpression(): HclValue {
    const tok = this.peek();

    if (tok.type === 'STRING' || tok.type === 'HEREDOC') {
      this.next();
      return tok.value;
    }

    if (tok.type === 'NUMBER') {
      this.next();
      return Number(tok.value);
    }

    if (tok.type === 'BOOL') {
      this.next();
      return tok.value === 'true';
    }

    if (tok.type === 'LBRACK') {
      return this.parseArray();
    }

    if (tok.type === 'LBRACE') {
      return this.parseMapObject();
    }

    if (tok.type === 'LPAREN') {
      const start = this.next().offset;
      let depth = 1;
      while (this.peek().type !== 'EOF' && depth > 0) {
        const t = this.next();
        if (t.type === 'LPAREN') depth++;
        else if (t.type === 'RPAREN') depth--;
      }
      const end = this.tokens[Math.max(0, this.pos - 1)].endOffset;
      return this.source.slice(start, end).trim();
    }

    if (tok.type === 'IDENT') {
      if (tok.value === 'null') {
        this.next();
        return null;
      }
      const startOffset = this.next().offset;
      // Consume chained `.attr`, `[idx]`, or function call `(...)`
      while (this.peek().type !== 'EOF') {
        const nxt = this.peek();
        if (nxt.type === 'DOT') {
          this.next();
          if (
            this.peek().type === 'IDENT' ||
            this.peek().type === 'NUMBER' ||
            this.peek().value === '*'
          ) {
            this.next();
          }
        } else if (nxt.type === 'LBRACK') {
          this.consumeBalanced('LBRACK', 'RBRACK');
        } else if (nxt.type === 'LPAREN') {
          this.consumeBalanced('LPAREN', 'RPAREN');
        } else {
          break;
        }
      }
      const endOffset = this.tokens[Math.max(0, this.pos - 1)].endOffset;
      return this.source.slice(startOffset, endOffset).trim();
    }

    // Fallback: consume single token
    this.next();
    return tok.value;
  }

  private consumeBalanced(openType: HclToken['type'], closeType: HclToken['type']) {
    if (this.peek().type !== openType) return;
    this.next();
    let depth = 1;
    while (this.peek().type !== 'EOF' && depth > 0) {
      const t = this.next();
      if (t.type === openType) depth++;
      else if (t.type === closeType) depth--;
    }
  }

  private parseArray(): HclValue[] {
    this.next(); // '['
    const items: HclValue[] = [];
    this.skipStmtSeparator();

    // Handle `for` list comprehension gracefully by consuming until matching `]`
    if (this.peek().type === 'IDENT' && this.peek().value === 'for') {
      let depth = 1;
      const start = this.peek().offset;
      while (this.peek().type !== 'EOF' && depth > 0) {
        const t = this.next();
        if (t.type === 'LBRACK') depth++;
        else if (t.type === 'RBRACK') depth--;
      }
      const end = this.tokens[Math.max(0, this.pos - 1)].offset;
      return [`[for ${this.source.slice(start, end).trim()}]`];
    }

    while (this.peek().type !== 'RBRACK' && this.peek().type !== 'EOF') {
      items.push(this.parseExpression());
      this.skipStmtSeparator();
    }
    if (this.peek().type === 'RBRACK') this.next();
    return items;
  }

  private parseMapObject(): { [key: string]: HclValue } {
    this.next(); // '{'
    const obj: { [key: string]: HclValue } = {};
    this.skipStmtSeparator();

    // Handle `{ for k, v in ... }` comprehension gracefully
    if (this.peek().type === 'IDENT' && this.peek().value === 'for') {
      let depth = 1;
      const start = this.peek().offset;
      while (this.peek().type !== 'EOF' && depth > 0) {
        const t = this.next();
        if (t.type === 'LBRACE') depth++;
        else if (t.type === 'RBRACE') depth--;
      }
      const end = this.tokens[Math.max(0, this.pos - 1)].offset;
      return { __forExpr: `{${this.source.slice(start, end).trim()}}` };
    }

    while (this.peek().type !== 'RBRACE' && this.peek().type !== 'EOF') {
      const keyTok = this.peek();
      if (keyTok.type !== 'IDENT' && keyTok.type !== 'STRING') {
        this.next();
        this.skipStmtSeparator();
        continue;
      }
      const key = this.next().value;
      this.skipNewlines();
      if (
        this.peek().type === 'EQUALS' ||
        this.peek().type === 'COLON' ||
        this.peek().type === 'ARROW'
      ) {
        this.next();
        this.skipNewlines();
        obj[key] = this.parseExpression();
      }
      this.skipStmtSeparator();
    }
    if (this.peek().type === 'RBRACE') this.next();
    return obj;
  }
}

export function parseHclFile(filePath: string, content: string): ParsedFileResult {
  const parser = new HclParser(filePath, content);
  const blocks = parser.parseTopLevel();
  return {
    file: filePath,
    blocks,
    warnings: parser.warnings,
  };
}

export function parseTfvarsFile(
  filePath: string,
  content: string,
): { entries: ParsedTfvarEntry[]; warnings: ParseWarning[] } {
  if (filePath.endsWith('.tfvars.json')) {
    try {
      const parsed = JSON.parse(content) as Record<string, HclValue>;
      const entries: ParsedTfvarEntry[] = Object.entries(parsed).map(
        ([name, value]) => ({
          name,
          value,
          rawExpr: JSON.stringify(value),
          file: filePath,
          line: 1,
        }),
      );
      return { entries, warnings: [] };
    } catch (err) {
      return {
        entries: [],
        warnings: [
          {
            file: filePath,
            line: 1,
            message: err instanceof Error ? err.message : 'Invalid JSON in tfvars.json',
          },
        ],
      };
    }
  }

  const parser = new HclParser(filePath, content);
  const attrs = parser.parseRootAttributesOnly();
  const entries: ParsedTfvarEntry[] = Object.values(attrs).map((attr) => ({
    name: attr.name,
    value: attr.value,
    rawExpr: attr.rawExpr,
    file: filePath,
    line: attr.line,
  }));
  return { entries, warnings: parser.warnings };
}

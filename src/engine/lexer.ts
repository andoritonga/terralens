import { HclToken } from './types';

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isIdentStart(ch: string): boolean {
  return (
    (ch >= 'a' && ch <= 'z') ||
    (ch >= 'A' && ch <= 'Z') ||
    ch === '_'
  );
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || isDigit(ch) || ch === '-';
}

export function tokenizeHcl(source: string): HclToken[] {
  const tokens: HclToken[] = [];
  const len = source.length;
  let i = 0;
  let line = 1;
  let col = 1;

  const advance = (count = 1) => {
    for (let k = 0; k < count && i < len; k++) {
      if (source[i] === '\n') {
        line++;
        col = 1;
      } else {
        col++;
      }
      i++;
    }
  };

  while (i < len) {
    const ch = source[i];

    // Whitespace (non-newline)
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      advance(1);
      continue;
    }

    // Newline
    if (ch === '\n') {
      tokens.push({
        type: 'NEWLINE',
        value: '\n',
        line,
        col,
        offset: i,
        endOffset: i + 1,
      });
      advance(1);
      continue;
    }

    // Line comments (# or //)
    if (ch === '#' || (ch === '/' && source[i + 1] === '/')) {
      while (i < len && source[i] !== '\n') {
        advance(1);
      }
      continue;
    }

    // Block comment (/* ... */)
    if (ch === '/' && source[i + 1] === '*') {
      advance(2);
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) {
        advance(1);
      }
      if (i < len) advance(2);
      continue;
    }

    // Heredoc: <<EOF or <<-EOF
    if (ch === '<' && source[i + 1] === '<') {
      const startLine = line;
      const startCol = col;
      const startOffset = i;
      let j = i + 2;
      if (source[j] === '-') j++;
      while (j < len && (source[j] === ' ' || source[j] === '\t')) j++;
      let markerStart = j;
      while (j < len && isIdentPart(source[j])) j++;
      const marker = source.slice(markerStart, j);
      if (marker.length > 0) {
        // Advance to end of header line
        while (i < j) advance(1);
        while (i < len && source[i] !== '\n') advance(1);
        if (i < len && source[i] === '\n') advance(1);

        const contentStart = i;
        let contentEnd = i;
        while (i < len) {
          const lineStartIdx = i;
          while (i < len && source[i] !== '\n') advance(1);
          const currentLineText = source.slice(lineStartIdx, i).replace(/\r$/, '');
          const trimmed = currentLineText.trim();
          if (trimmed === marker) {
            contentEnd = lineStartIdx;
            if (i < len && source[i] === '\n') advance(1);
            break;
          }
          if (i < len && source[i] === '\n') advance(1);
          contentEnd = i;
        }
        tokens.push({
          type: 'HEREDOC',
          value: source.slice(contentStart, contentEnd),
          line: startLine,
          col: startCol,
          offset: startOffset,
          endOffset: i,
        });
        continue;
      }
    }

    // Double-quoted string with ${...} interpolation brace-depth awareness
    if (ch === '"') {
      const startLine = line;
      const startCol = col;
      const startOffset = i;
      advance(1);
      let out = '';
      let interpDepth = 0;

      while (i < len) {
        const cur = source[i];
        if (cur === '\\' && i + 1 < len) {
          const next = source[i + 1];
          out += cur + next;
          advance(2);
          continue;
        }
        if (cur === '$' && source[i + 1] === '{') {
          interpDepth++;
          out += '${';
          advance(2);
          continue;
        }
        if (interpDepth > 0) {
          if (cur === '{') {
            interpDepth++;
          } else if (cur === '}') {
            interpDepth--;
          } else if (cur === '"') {
            // Nested string inside ${...}
            out += '"';
            advance(1);
            while (i < len && source[i] !== '"') {
              if (source[i] === '\\' && i + 1 < len) {
                out += source[i] + source[i + 1];
                advance(2);
              } else {
                out += source[i];
                advance(1);
              }
            }
            if (i < len && source[i] === '"') {
              out += '"';
              advance(1);
            }
            continue;
          }
          out += cur;
          advance(1);
          continue;
        }
        if (cur === '"') {
          advance(1);
          break;
        }
        out += cur;
        advance(1);
      }

      tokens.push({
        type: 'STRING',
        value: unescapeBasicString(out),
        line: startLine,
        col: startCol,
        offset: startOffset,
        endOffset: i,
      });
      continue;
    }

    // Arrow =>
    if (ch === '=' && source[i + 1] === '>') {
      tokens.push({
        type: 'ARROW',
        value: '=>',
        line,
        col,
        offset: i,
        endOffset: i + 2,
      });
      advance(2);
      continue;
    }

    // Single-char punctuation
    const punctMap: Record<string, HclToken['type']> = {
      '{': 'LBRACE',
      '}': 'RBRACE',
      '[': 'LBRACK',
      ']': 'RBRACK',
      '(': 'LPAREN',
      ')': 'RPAREN',
      '=': 'EQUALS',
      ',': 'COMMA',
      '.': 'DOT',
      ':': 'COLON',
    };
    if (ch in punctMap) {
      tokens.push({
        type: punctMap[ch],
        value: ch,
        line,
        col,
        offset: i,
        endOffset: i + 1,
      });
      advance(1);
      continue;
    }

    // Numbers
    if (isDigit(ch) || (ch === '-' && isDigit(source[i + 1] || ''))) {
      const startLine = line;
      const startCol = col;
      const startOffset = i;
      if (ch === '-') advance(1);
      while (i < len && isDigit(source[i])) advance(1);
      if (source[i] === '.' && isDigit(source[i + 1] || '')) {
        advance(1);
        while (i < len && isDigit(source[i])) advance(1);
      }
      tokens.push({
        type: 'NUMBER',
        value: source.slice(startOffset, i),
        line: startLine,
        col: startCol,
        offset: startOffset,
        endOffset: i,
      });
      continue;
    }

    // Identifiers and booleans
    if (isIdentStart(ch)) {
      const startLine = line;
      const startCol = col;
      const startOffset = i;
      while (i < len && isIdentPart(source[i])) advance(1);
      const word = source.slice(startOffset, i);
      tokens.push({
        type: word === 'true' || word === 'false' ? 'BOOL' : 'IDENT',
        value: word,
        line: startLine,
        col: startCol,
        offset: startOffset,
        endOffset: i,
      });
      continue;
    }

    // Fallback symbols (==, !=, ?, +, *, /, !, <, >, etc.)
    const startLine = line;
    const startCol = col;
    const startOffset = i;
    advance(1);
    tokens.push({
      type: 'SYMBOL',
      value: ch,
      line: startLine,
      col: startCol,
      offset: startOffset,
      endOffset: i,
    });
  }

  tokens.push({
    type: 'EOF',
    value: '',
    line,
    col,
    offset: i,
    endOffset: i,
  });

  return tokens;
}

function unescapeBasicString(raw: string): string {
  // Preserve interpolation sequences while unescaping standard quotes/newlines
  return raw
    .replace(/\\"/g, '"')
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\\\/g, '\\');
}

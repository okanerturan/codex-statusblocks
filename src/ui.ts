import type {
  BorderStyle,
  CardData,
  StyledLine,
  StyledSpan,
  TextProps,
  UiColor,
  UiElement,
  UiTree,
} from './types.js';

export const COLORS = {
  brand: '#10a37f' as UiColor,   // OpenAI emerald
  orange: '#d97757' as UiColor,  // High-effort / xhigh accent
  muted: 'status-metadata' as UiColor,
  green: 'green' as UiColor,
  yellow: 'yellow' as UiColor,
  red: 'red' as UiColor,
  cyan: 'cyan' as UiColor,
  magenta: 'magenta' as UiColor,
  primary: 'primary' as UiColor,
  surface: 'surface' as UiColor,
};

export function pctColor(pct: number): UiColor {
  return pct >= 90 ? COLORS.red : pct >= 70 ? COLORS.yellow : COLORS.green;
}

export function span(
  text: string,
  color?: UiColor,
  opts?: { bold?: boolean; italic?: boolean },
): StyledSpan {
  const s: StyledSpan = { text };
  if (color) s.color = color;
  if (opts?.bold) s.bold = true;
  if (opts?.italic) s.italic = true;
  return s;
}

export function muted(text: string): StyledSpan {
  return { text };
}

export function barSpans(pct: number, width: number, fillChar = '█', emptyChar = '▒'): StyledSpan[] {
  const clamped = Math.min(100, Math.max(0, pct));
  const filled = Math.min(width, Math.max(0, Math.round((clamped * width) / 100)));
  const empty = width - filled;
  const out: StyledSpan[] = [];
  if (filled > 0) out.push(span(fillChar.repeat(filled), pctColor(clamped)));
  if (empty > 0) out.push(muted(emptyChar.repeat(empty)));
  return out;
}

export function meterSpans(pct: number, width: number): StyledSpan[] {
  const clamped = Math.min(100, Math.max(0, pct));
  const filled = clamped > 0 ? Math.min(width, Math.max(1, Math.round((clamped * width) / 100))) : 0;
  const empty = width - filled;
  const out: StyledSpan[] = [];
  if (filled > 0) out.push(span('━'.repeat(filled), pctColor(clamped)));
  if (empty > 0) out.push(muted('─'.repeat(empty)));
  return out;
}

/** Terminal display width of a plain string (counts wide CJK/emoji as 2, combining marks as 0). */
export function visibleWidth(str: string): number {
  let width = 0;
  for (const ch of str) {
    const cp = ch.codePointAt(0)!;
    if (cp <= 0x1f || (cp >= 0x7f && cp <= 0x9f)) continue;
    // Combining marks / variation selectors / ZWJ
    if (
      (cp >= 0x0300 && cp <= 0x036f) ||
      (cp >= 0x1ab0 && cp <= 0x1aff) ||
      (cp >= 0x1dc0 && cp <= 0x1dff) ||
      (cp >= 0x20d0 && cp <= 0x20ff) ||
      (cp >= 0xfe00 && cp <= 0xfe0f) ||
      cp === 0x200d
    ) {
      continue;
    }
    // Wide East Asian & emoji ranges
    if (
      cp >= 0x1100 &&
      (cp <= 0x115f ||
        cp === 0x2329 ||
        cp === 0x232a ||
        (cp >= 0x2e80 && cp <= 0xa4cf && cp !== 0x303f) ||
        (cp >= 0xac00 && cp <= 0xd7a3) ||
        (cp >= 0xf900 && cp <= 0xfaff) ||
        (cp >= 0xfe10 && cp <= 0xfe19) ||
        (cp >= 0xfe30 && cp <= 0xfe6f) ||
        (cp >= 0xff00 && cp <= 0xff60) ||
        (cp >= 0xffe0 && cp <= 0xffe6) ||
        (cp >= 0x1f300 && cp <= 0x1f9ff) ||
        (cp >= 0x20000 && cp <= 0x3fffd))
    ) {
      width += 2;
    } else {
      width += 1;
    }
  }
  return width;
}

export function lineWidth(line: StyledLine): number {
  let w = 0;
  for (const s of line) w += visibleWidth(s.text);
  return w;
}

export function padLine(line: StyledLine, targetWidth: number): StyledLine {
  const pad = targetWidth - lineWidth(line);
  if (pad <= 0) return line;
  return [...line, muted(' '.repeat(pad))];
}

/** Merge adjacent plain/identical spans to minimize UiTree node count. */
function spansToChildren(spans: StyledSpan[], baseColor: UiColor): UiElement[] {
  const children: UiElement[] = [];

  const pushRaw = (str: string) => {
    if (!str) return;
    const prev = children[children.length - 1];
    if (typeof prev === 'string') {
      children[children.length - 1] = prev + str;
    } else {
      children.push(str);
    }
  };

  for (const s of spans) {
    if (!s.text) continue;
    const sameColor = !s.color || s.color === baseColor;
    if (sameColor && !s.bold && !s.italic) {
      pushRaw(s.text);
      continue;
    }
    const props: TextProps = {};
    if (s.color && s.color !== baseColor) props.color = s.color;
    if (s.bold) props.weight = 'bold';
    if (s.italic) props.italic = true;
    children.push({ type: 'text', props, children: [s.text] });
  }

  return children.length > 0 ? children : [''];
}

function makeTextLine(spans: StyledSpan[], baseColor: UiColor = COLORS.muted): UiElement {
  return {
    type: 'text',
    props: { color: baseColor, preserveWhitespace: true },
    children: spansToChildren(spans, baseColor),
  };
}

interface BoxChars {
  tl: string;
  tr: string;
  bl: string;
  br: string;
  h: string;
  v: string;
}

const BOX_CHARS: Record<Exclude<BorderStyle, 'open' | 'surface' | 'none'>, BoxChars> = {
  rounded: { tl: '╭', tr: '╮', bl: '╰', br: '╯', h: '─', v: '│' },
  square: { tl: '┌', tr: '┐', bl: '└', br: '┘', h: '─', v: '│' },
  double: { tl: '╔', tr: '╗', bl: '╚', br: '╝', h: '═', v: '║' },
  thick: { tl: '┏', tr: '┓', bl: '┗', br: '┛', h: '━', v: '┃' },
  ascii: { tl: '+', tr: '+', bl: '+', br: '+', h: '-', v: '|' },
};

/** Wrap a CardData into a Codex UiTree element matching the chosen border style. */
export function buildCard(card: CardData, style: BorderStyle): UiElement {
  if (style === 'none') {
    const innerWidth = Math.max(...card.lines.map(lineWidth), visibleWidth(card.id));
    return {
      type: 'col',
      props: { gap: 0 },
      children: card.lines.map(line => makeTextLine(padLine(line, innerWidth))),
    };
  }

  if (style === 'surface') {
    const innerWidth = Math.max(...card.lines.map(lineWidth), visibleWidth(card.id));
    return {
      type: 'col',
      props: { gap: 0 },
      children: card.lines.map(line => ({
        type: 'row',
        props: { gap: 0, background: COLORS.surface },
        children: [makeTextLine([muted(' '), ...padLine(line, innerWidth), muted(' ')])],
      })),
    };
  }

  if (style === 'open') {
    const ch = BOX_CHARS.rounded;
    const innerWidth = Math.max(
      ...card.lines.map(lineWidth),
      visibleWidth(card.id) + 2,
    );
    const titleFill = Math.max(1, innerWidth - visibleWidth(card.id) - 1);
    const topStr = `${ch.tl}${ch.h} ${card.id} ${ch.h.repeat(titleFill)}${ch.tr}`;
    const body = card.lines.slice(0, 2).map(line =>
      makeTextLine([muted(`${ch.v} `), ...padLine(line, innerWidth), muted(` ${ch.v}`)]),
    );
    return {
      type: 'col',
      props: { gap: 0 },
      children: [makeTextLine([muted(topStr)]), ...body],
    };
  }

  // Full 3-row bordered card (rounded | square | double | thick | ascii)
  const ch = BOX_CHARS[style];
  const innerWidth = Math.max(lineWidth(card.compact), visibleWidth(card.id) + 2);
  const titleFill = Math.max(1, innerWidth - visibleWidth(card.id) - 1);
  const topStr = `${ch.tl}${ch.h} ${card.id} ${ch.h.repeat(titleFill)}${ch.tr}`;
  const bottomStr = `${ch.bl}${ch.h.repeat(innerWidth + 2)}${ch.br}`;
  const mid = makeTextLine([
    muted(`${ch.v} `),
    ...padLine(card.compact, innerWidth),
    muted(` ${ch.v}`),
  ]);

  return {
    type: 'col',
    props: { gap: 0 },
    children: [makeTextLine([muted(topStr)]), mid, makeTextLine([muted(bottomStr)])],
  };
}

// Strict validator mirroring openai/codex's codex-rs/tui/src/ui_tree/decode.rs

const MAX_JSON_BYTES = 64 * 1024;
const MAX_NODES = 256;
const MAX_DEPTH = 16;
const MAX_TEXT_BYTES = 16 * 1024;
const HEX_RGB_RE = /^#[0-9a-fA-F]{6}$/;

const VALID_COLORS = new Set<string>([
  'primary',
  'surface',
  'accent',
  'black',
  'red',
  'green',
  'yellow',
  'blue',
  'magenta',
  'cyan',
  'white',
  'status-model',
  'status-path',
  'status-branch',
  'status-state',
  'status-usage',
  'status-limit',
  'status-metadata',
  'status-mode',
  'status-thread',
  'status-progress',
]);

export interface UiTreeStats {
  valid: boolean;
  error?: string;
  nodes: number;
  maxDepth: number;
  textBytes: number;
  jsonBytes: number;
}

function isValidColor(color: unknown): boolean {
  return typeof color === 'string' && (VALID_COLORS.has(color) || HEX_RGB_RE.test(color));
}

export function validateUiTree(tree: UiTree): UiTreeStats {
  const json = JSON.stringify(tree);
  const jsonBytes = Buffer.byteLength(json, 'utf8');
  if (jsonBytes > MAX_JSON_BYTES) {
    return { valid: false, error: 'UI tree JSON exceeds 64 KiB', nodes: 0, maxDepth: 0, textBytes: 0, jsonBytes };
  }
  if (tree === null) {
    return { valid: true, nodes: 0, maxDepth: 0, textBytes: 0, jsonBytes };
  }

  let nodes = 0;
  let maxDepth = 0;
  let textBytes = 0;
  const stack: Array<{ node: UiElement; depth: number }> = [{ node: tree, depth: 0 }];

  while (stack.length > 0) {
    const { node, depth } = stack.pop()!;
    if (depth > maxDepth) maxDepth = depth;
    if (depth > MAX_DEPTH) {
      return { valid: false, error: `UI tree exceeds maximum depth ${MAX_DEPTH}`, nodes, maxDepth, textBytes, jsonBytes };
    }
    nodes += 1;
    if (nodes > MAX_NODES) {
      return { valid: false, error: `UI tree exceeds ${MAX_NODES} non-null nodes`, nodes, maxDepth, textBytes, jsonBytes };
    }

    if (typeof node === 'string') {
      textBytes += Buffer.byteLength(node, 'utf8');
      continue;
    }

    if (node.type === 'text') {
      if (node.props?.color !== undefined && !isValidColor(node.props.color)) {
        return { valid: false, error: `Invalid text color: ${String(node.props.color)}`, nodes, maxDepth, textBytes, jsonBytes };
      }
      for (const child of node.children) {
        if (child !== null) stack.push({ node: child, depth: depth + 1 });
      }
    } else if (node.type === 'row') {
      if (!Number.isSafeInteger(node.props.gap) || node.props.gap < 0) {
        return { valid: false, error: 'row.gap must be a non-negative safe integer', nodes, maxDepth, textBytes, jsonBytes };
      }
      if (node.props.background !== undefined && !isValidColor(node.props.background)) {
        return { valid: false, error: `Invalid row background: ${String(node.props.background)}`, nodes, maxDepth, textBytes, jsonBytes };
      }
      for (const child of node.children) {
        if (child !== null) stack.push({ node: child, depth: depth + 1 });
      }
    } else if (node.type === 'col') {
      if (!Number.isSafeInteger(node.props.gap) || node.props.gap < 0) {
        return { valid: false, error: 'col.gap must be a non-negative safe integer', nodes, maxDepth, textBytes, jsonBytes };
      }
      for (const child of node.children) {
        if (child !== null) stack.push({ node: child, depth: depth + 1 });
      }
    } else if (node.type === 'bold' || node.type === 'italic' || node.type === 'underline' || node.type === 'code') {
      for (const child of node.children) {
        if (child !== null) stack.push({ node: child, depth: depth + 1 });
      }
    }
  }

  if (textBytes > MAX_TEXT_BYTES) {
    return { valid: false, error: 'UI tree exceeds 16 KiB of text', nodes, maxDepth, textBytes, jsonBytes };
  }

  return { valid: true, nodes, maxDepth, textBytes, jsonBytes };
}

// Local ANSI preview renderer (mirrors Codex TUI's UiTree layout for `codex-statusblocks preview`)

const ESC = '\x1b[';
const ANSI_RESET = `${ESC}0m`;

function ansiFg(color?: UiColor): string {
  if (!color) return '';
  if (HEX_RGB_RE.test(color)) {
    const r = parseInt(color.slice(1, 3), 16);
    const g = parseInt(color.slice(3, 5), 16);
    const b = parseInt(color.slice(5, 7), 16);
    return `${ESC}38;2;${r};${g};${b}m`;
  }
  switch (color) {
    case 'red': return `${ESC}31m`;
    case 'green': return `${ESC}32m`;
    case 'yellow': return `${ESC}33m`;
    case 'blue': return `${ESC}34m`;
    case 'magenta': return `${ESC}35m`;
    case 'cyan': return `${ESC}36m`;
    case 'white':
    case 'primary': return `${ESC}37m`;
    case 'black': return `${ESC}30m`;
    case 'status-metadata': return `${ESC}90m`;
    case 'status-model': return `${ESC}38;2;16;163;127m`;
    case 'status-branch': return `${ESC}36m`;
    default: return '';
  }
}

function ansiBg(color?: UiColor): string {
  if (!color) return '';
  if (color === 'surface') return `${ESC}48;5;236m`;
  if (HEX_RGB_RE.test(color)) {
    const r = parseInt(color.slice(1, 3), 16);
    const g = parseInt(color.slice(3, 5), 16);
    const b = parseInt(color.slice(5, 7), 16);
    return `${ESC}48;2;${r};${g};${b}m`;
  }
  return '';
}

function renderInlineAnsi(
  node: UiElement,
  inherited: { fg?: UiColor; bg?: UiColor; bold?: boolean; italic?: boolean },
): { ansi: string; width: number } {
  if (typeof node === 'string') {
    const codes = [
      ansiBg(inherited.bg),
      ansiFg(inherited.fg),
      inherited.bold ? `${ESC}1m` : '',
      inherited.italic ? `${ESC}3m` : '',
    ].join('');
    return {
      ansi: codes ? `${codes}${node}${ANSI_RESET}` : node,
      width: visibleWidth(node),
    };
  }

  if (node.type === 'text') {
    const next = {
      fg: node.props?.color ?? inherited.fg,
      bg: inherited.bg,
      bold: node.props?.weight === 'bold' ? true : node.props?.weight === 'normal' ? false : inherited.bold,
      italic: node.props?.italic ?? inherited.italic,
    };
    let ansi = '';
    let width = 0;
    for (const child of node.children) {
      if (child === null) continue;
      const rendered = renderInlineAnsi(child, next);
      ansi += rendered.ansi;
      width += rendered.width;
    }
    return { ansi, width };
  }

  if (node.type === 'row') {
    const next = { ...inherited, bg: node.props.background ?? inherited.bg };
    const parts: string[] = [];
    let width = 0;
    const gapStr = node.props.gap > 0 ? ' '.repeat(node.props.gap) : '';
    for (const child of node.children) {
      if (child === null) continue;
      if (parts.length > 0 && gapStr) {
        parts.push(gapStr);
        width += node.props.gap;
      }
      const rendered = renderInlineAnsi(child, next);
      parts.push(rendered.ansi);
      width += rendered.width;
    }
    return { ansi: parts.join(''), width };
  }

  return { ansi: '', width: 0 };
}

function renderCardLines(node: UiElement): { lines: string[]; width: number } {
  if (typeof node !== 'string' && node.type === 'col') {
    const lines: string[] = [];
    let maxW = 0;
    for (const child of node.children) {
      if (child === null) continue;
      const r = renderInlineAnsi(child, {});
      lines.push(r.ansi);
      if (r.width > maxW) maxW = r.width;
    }
    return { lines, width: maxW };
  }
  const r = renderInlineAnsi(node, {});
  return { lines: [r.ansi], width: r.width };
}

/** Render a root `row` UiTree to ANSI lines respecting maxWidth and Codex's 3-row footer cap. */
export function renderUiTreeToAnsi(tree: UiTree, maxWidth = 120, maxRows = 3): string {
  if (!tree) return '';
  if (typeof tree === 'string' || tree.type !== 'row') {
    return renderCardLines(tree).lines.slice(0, maxRows).join('\n');
  }

  const gap = tree.props.gap;
  const wrap = tree.props.wrap === 'wrap';
  const cards = tree.children
    .filter((c): c is UiElement => c !== null)
    .map(renderCardLines);

  const bands: Array<Array<{ lines: string[]; width: number }>> = [];
  let current: Array<{ lines: string[]; width: number }> = [];
  let usedWidth = 0;

  for (const card of cards) {
    const nextWidth = usedWidth + (current.length > 0 ? gap : 0) + card.width;
    if (wrap && current.length > 0 && nextWidth > maxWidth) {
      bands.push(current);
      current = [card];
      usedWidth = card.width;
    } else {
      current.push(card);
      usedWidth = nextWidth;
    }
  }
  if (current.length > 0) bands.push(current);

  const outLines: string[] = [];
  const gapStr = ' '.repeat(gap);
  for (const band of bands) {
    const bandHeight = Math.max(...band.map(c => c.lines.length));
    for (let r = 0; r < bandHeight; r++) {
      outLines.push(
        band.map(c => c.lines[r] ?? ' '.repeat(c.width)).join(gapStr),
      );
    }
  }

  return outLines.slice(0, maxRows).join('\n');
}

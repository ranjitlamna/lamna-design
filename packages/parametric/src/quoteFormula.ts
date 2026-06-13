import type { CutlistRow } from '@lamna/types';
import { rowContourLengthM, rowTrueAreaMm2, type ShapedCutlistRow } from './panelShape.js';

/**
 * Quote DSL v3 — tiny formula evaluator for `QuoteRule.formula` strings.
 *
 * Lets pricing rules carry `formula: '0.05 * metric.subtotal + 1500'`
 * style expressions instead of being limited to `amount` / `perSqm` /
 * `pctOfSubtotal`. Designed to be eval-safe (no `Function` constructor,
 * no DOM access, no prototype pollution): the parser only recognises
 * numeric literals, `+ - * / ( )`, and a fixed set of `metric.*` paths.
 */
export interface QuoteFormulaMetrics {
  /** Total panel area across the cutlist. */
  totalAreaSqm: number;
  /** Per-material panel area. Keys are lower-cased material names. */
  materialAreaSqm: Record<string, number>;
  /** Total panel count (sum of `copies`). */
  panelCount: number;
  /** Number of distinct rows (pre-aggregation). */
  rowCount: number;
  /** Materials price subtotal (no addons / margin / tax). */
  subtotal: number;
  /** Total contoured edge length (m) for shaped-part machining. */
  contourLengthM: number;
}

export function deriveFormulaMetrics(rows: CutlistRow[], subtotal = 0): QuoteFormulaMetrics {
  let totalAreaSqm = 0;
  let panelCount = 0;
  let contourLengthM = 0;
  const materialAreaSqm: Record<string, number> = {};
  for (const r of rows) {
    const shaped = r as ShapedCutlistRow;
    const a = rowTrueAreaMm2(shaped) / 1_000_000;
    totalAreaSqm += a;
    panelCount += r.copies;
    contourLengthM += rowContourLengthM(shaped);
    const key = r.material.toLowerCase();
    materialAreaSqm[key] = (materialAreaSqm[key] ?? 0) + a;
  }
  return {
    totalAreaSqm,
    materialAreaSqm,
    panelCount,
    rowCount: rows.length,
    subtotal,
    contourLengthM,
  };
}

/**
 * Evaluate a formula string against the given metrics. Throws a
 * `QuoteFormulaError` with a stable message for invalid inputs so the UI
 * can surface them in-place without crashing the pricing pipeline.
 */
export class QuoteFormulaError extends Error {}

export function evaluateQuoteFormula(formula: string, metrics: QuoteFormulaMetrics): number {
  const tokens = tokenize(formula);
  const parser = new Parser(tokens);
  const node = parser.parseExpression();
  if (!parser.atEnd()) throw new QuoteFormulaError(`Unexpected input after formula end`);
  return evalNode(node, metrics);
}

// ---------- Lexer / parser / evaluator ----------------------------------

type Token =
  | { kind: 'num'; value: number }
  | { kind: 'op'; op: '+' | '-' | '*' | '/' }
  | { kind: 'lparen' }
  | { kind: 'rparen' }
  | { kind: 'ident'; name: string }
  | { kind: 'dot' }
  | { kind: 'lbracket' }
  | { kind: 'rbracket' }
  | { kind: 'str'; value: string };

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
      i += 1;
      continue;
    }
    if (c === '+' || c === '-' || c === '*' || c === '/') {
      out.push({ kind: 'op', op: c });
      i += 1;
      continue;
    }
    if (c === '(') { out.push({ kind: 'lparen' }); i += 1; continue; }
    if (c === ')') { out.push({ kind: 'rparen' }); i += 1; continue; }
    if (c === '.') { out.push({ kind: 'dot' }); i += 1; continue; }
    if (c === '[') { out.push({ kind: 'lbracket' }); i += 1; continue; }
    if (c === ']') { out.push({ kind: 'rbracket' }); i += 1; continue; }
    if (c === "'" || c === '"') {
      const quote = c;
      let j = i + 1;
      while (j < src.length && src[j] !== quote) j += 1;
      if (j >= src.length) throw new QuoteFormulaError('Unterminated string literal');
      out.push({ kind: 'str', value: src.slice(i + 1, j) });
      i = j + 1;
      continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j]!)) j += 1;
      const value = Number(src.slice(i, j));
      if (!Number.isFinite(value)) throw new QuoteFormulaError(`Bad number at ${i}`);
      out.push({ kind: 'num', value });
      i = j;
      continue;
    }
    if (/[a-zA-Z_]/.test(c)) {
      let j = i;
      while (j < src.length && /[a-zA-Z0-9_]/.test(src[j]!)) j += 1;
      out.push({ kind: 'ident', name: src.slice(i, j) });
      i = j;
      continue;
    }
    throw new QuoteFormulaError(`Unexpected character '${c}' at position ${i}`);
  }
  return out;
}

type Node =
  | { type: 'num'; value: number }
  | { type: 'binary'; op: '+' | '-' | '*' | '/'; left: Node; right: Node }
  | { type: 'neg'; arg: Node }
  | { type: 'path'; segments: Array<{ kind: 'name'; name: string } | { kind: 'index'; key: string }> };

class Parser {
  private pos = 0;
  constructor(private tokens: Token[]) {}

  atEnd(): boolean {
    return this.pos >= this.tokens.length;
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private take(): Token {
    const t = this.tokens[this.pos];
    if (!t) throw new QuoteFormulaError('Unexpected end of formula');
    this.pos += 1;
    return t;
  }

  parseExpression(): Node {
    let left = this.parseTerm();
    while (true) {
      const t = this.peek();
      if (t && t.kind === 'op' && (t.op === '+' || t.op === '-')) {
        this.take();
        const right = this.parseTerm();
        left = { type: 'binary', op: t.op, left, right };
      } else break;
    }
    return left;
  }

  private parseTerm(): Node {
    let left = this.parseFactor();
    while (true) {
      const t = this.peek();
      if (t && t.kind === 'op' && (t.op === '*' || t.op === '/')) {
        this.take();
        const right = this.parseFactor();
        left = { type: 'binary', op: t.op, left, right };
      } else break;
    }
    return left;
  }

  private parseFactor(): Node {
    const t = this.peek();
    if (!t) throw new QuoteFormulaError('Unexpected end of formula');
    if (t.kind === 'op' && t.op === '-') {
      this.take();
      return { type: 'neg', arg: this.parseFactor() };
    }
    if (t.kind === 'num') {
      this.take();
      return { type: 'num', value: t.value };
    }
    if (t.kind === 'lparen') {
      this.take();
      const inner = this.parseExpression();
      const close = this.take();
      if (close.kind !== 'rparen') throw new QuoteFormulaError('Expected )');
      return inner;
    }
    if (t.kind === 'ident') {
      return this.parsePath();
    }
    throw new QuoteFormulaError(`Unexpected token ${t.kind}`);
  }

  private parsePath(): Node {
    const head = this.take();
    if (head.kind !== 'ident') throw new QuoteFormulaError('Expected identifier');
    const segments: Array<{ kind: 'name'; name: string } | { kind: 'index'; key: string }> = [
      { kind: 'name', name: head.name },
    ];
    while (true) {
      const t = this.peek();
      if (!t) break;
      if (t.kind === 'dot') {
        this.take();
        const name = this.take();
        if (name.kind !== 'ident') throw new QuoteFormulaError('Expected name after .');
        segments.push({ kind: 'name', name: name.name });
      } else if (t.kind === 'lbracket') {
        this.take();
        const key = this.take();
        if (key.kind !== 'str') throw new QuoteFormulaError('Expected string key in []');
        const close = this.take();
        if (close.kind !== 'rbracket') throw new QuoteFormulaError('Expected ]');
        segments.push({ kind: 'index', key: key.value.toLowerCase() });
      } else break;
    }
    return { type: 'path', segments };
  }
}

function evalNode(node: Node, metrics: QuoteFormulaMetrics): number {
  switch (node.type) {
    case 'num':
      return node.value;
    case 'neg':
      return -evalNode(node.arg, metrics);
    case 'binary': {
      const a = evalNode(node.left, metrics);
      const b = evalNode(node.right, metrics);
      switch (node.op) {
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/': return b === 0 ? 0 : a / b;
      }
      return 0;
    }
    case 'path': {
      const head = node.segments[0];
      if (!head || head.kind !== 'name' || head.name !== 'metric') {
        throw new QuoteFormulaError(`Unknown identifier ${head && 'name' in head ? head.name : '?'}`);
      }
      let value: unknown = metrics;
      for (let i = 1; i < node.segments.length; i += 1) {
        const seg = node.segments[i]!;
        if (typeof value !== 'object' || value === null) {
          throw new QuoteFormulaError('Cannot traverse non-object');
        }
        const obj = value as Record<string, unknown>;
        const key = seg.kind === 'name' ? seg.name : seg.key;
        value = obj[key];
      }
      if (typeof value === 'number') return value;
      if (typeof value === 'undefined') return 0;
      throw new QuoteFormulaError(`Path resolved to non-number: ${typeof value}`);
    }
  }
}

import type { CustomModuleParameter, PanelDefinition } from '@lamna/types';

function isIdentStart(c: string): boolean {
  return /[a-zA-Z_]/.test(c);
}
function isIdentPart(c: string): boolean {
  return /[a-zA-Z0-9_]/.test(c);
}

/**
 * Tokenize simple arithmetic: numbers, identifiers, + - * / ( ).
 */
function tokenize(input: string): string[] {
  const s = input.replace(/\s+/g, '');
  const out: string[] = [];
  for (let i = 0; i < s.length; ) {
    const c = s[i]!;
    if ('+-*/()'.includes(c)) {
      out.push(c);
      i += 1;
      continue;
    }
    if (c >= '0' && c <= '9') {
      let j = i + 1;
      while (j < s.length && (s[j]! >= '0' && s[j]! <= '9' || s[j] === '.')) j += 1;
      out.push(s.slice(i, j));
      i = j;
      continue;
    }
    if (isIdentStart(c)) {
      let j = i + 1;
      while (j < s.length && isIdentPart(s[j]!)) j += 1;
      out.push(s.slice(i, j));
      i = j;
      continue;
    }
    throw new Error(`Unexpected character in expression: ${c}`);
  }
  return out;
}

function toRpn(tokens: string[]): string[] {
  const prec: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2 };
  const out: string[] = [];
  const stack: string[] = [];
  for (const t of tokens) {
    if (!Number.isNaN(Number(t))) {
      out.push(t);
      continue;
    }
    if (isIdentStart(t[0]!)) {
      out.push(t);
      continue;
    }
    if (t === '(') {
      stack.push(t);
      continue;
    }
    if (t === ')') {
      while (stack.length && stack[stack.length - 1] !== '(') out.push(stack.pop()!);
      if (!stack.length || stack[stack.length - 1] !== '(') throw new Error('Mismatched parentheses');
      stack.pop();
      continue;
    }
    if ('+-*/'.includes(t)) {
      while (
        stack.length &&
        stack[stack.length - 1] !== '(' &&
        prec[stack[stack.length - 1]!]! >= prec[t]!
      ) {
        out.push(stack.pop()!);
      }
      stack.push(t);
      continue;
    }
  }
  while (stack.length) {
    const x = stack.pop()!;
    if (x === '(' || x === ')') throw new Error('Mismatched parentheses');
    out.push(x);
  }
  return out;
}

function evalRpn(rpn: string[], env: Record<string, number>): number {
  const st: number[] = [];
  for (const t of rpn) {
    if (!Number.isNaN(Number(t))) {
      st.push(Number(t));
      continue;
    }
    if (isIdentStart(t[0]!)) {
      if (!(t in env)) throw new Error(`Unknown identifier: ${t}`);
      st.push(env[t]!);
      continue;
    }
    const b = st.pop();
    const a = st.pop();
    if (a === undefined || b === undefined) throw new Error('Invalid expression');
    switch (t) {
      case '+':
        st.push(a + b);
        break;
      case '-':
        st.push(a - b);
        break;
      case '*':
        st.push(a * b);
        break;
      case '/':
        st.push(b === 0 ? a : a / b);
        break;
      default:
        throw new Error(`Unknown operator ${t}`);
    }
  }
  if (st.length !== 1) throw new Error('Invalid expression');
  return st[0]!;
}

/** Evaluate a numeric expression against `env` (mm). */
export function evaluateExpr(expr: string, env: Record<string, number>): number {
  const trimmed = expr.trim();
  if (!trimmed) throw new Error('Empty expression');
  const toks = tokenize(trimmed);
  const rpn = toRpn(toks);
  return evalRpn(rpn, env);
}

export function buildCarcassParamEnv(input: {
  width: number;
  height: number;
  depth: number;
  thick: number;
  shelves: number;
  drawers: number;
  drawerHeight: number;
  parameterOverrides?: Record<string, number>;
  parameters?: CustomModuleParameter[];
}): Record<string, number> {
  const env: Record<string, number> = {
    width: input.width,
    height: input.height,
    depth: input.depth,
    thick: input.thick,
    shelves: input.shelves,
    drawers: input.drawers,
    drawerHeight: input.drawerHeight,
  };
  for (const p of input.parameters ?? []) {
    const v = input.parameterOverrides?.[p.name];
    const raw = v !== undefined ? v : p.default;
    env[p.name] = Math.min(p.max, Math.max(p.min, raw));
  }
  return env;
}

export function resolvePanelDimensions(
  p: PanelDefinition,
  env: Record<string, number>
): { width: number; length: number; thick: number } {
  const width = p.widthExpr?.trim()
    ? Math.max(1, Math.round(evaluateExpr(p.widthExpr, env)))
    : p.width;
  const length = p.lengthExpr?.trim()
    ? Math.max(1, Math.round(evaluateExpr(p.lengthExpr, env)))
    : p.length;
  const thick = p.thickExpr?.trim()
    ? Math.max(1, Math.round(evaluateExpr(p.thickExpr, env)))
    : p.thick;
  return { width, length, thick };
}

export function resolveAllPanels(
  panels: PanelDefinition[],
  env: Record<string, number>
): PanelDefinition[] {
  return panels.map((p) => {
    const d = resolvePanelDimensions(p, env);
    return { ...p, width: d.width, length: d.length, thick: d.thick };
  });
}

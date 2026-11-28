import type { CustomModuleParameter, Module, PanelDefinition } from '@lamna/types';

/**
 * Cabinet formula grammar. Values are millimetres and functions use ordinary arithmetic precedence.
 * The interactive author and issue checks opt into strict dimensions for legacy division-by-zero rows.
 */
export function evaluateExpr(expr: string, env: Record<string, number>, strict = false): number {
  const tokens = expr.match(/[A-Za-z_][A-Za-z_0-9]*|(?:\d+(?:\.\d*)?|\.\d+)|[^\s]/g) ?? [];
  let index = 0;
  function expectToken(token: string) {
    if (tokens[index++] !== token) throw Error('Expected ' + token);
  }
  function atom(): number {
    const token = tokens[index++];
    if (!token) throw Error('Expected a dimension or parameter');
    if (token === '-') return -atom();
    if (token === '+') return atom();
    if (token === '(') { const value = sum(); expectToken(')'); return value; }
    if (/^(?:\d|\.)/.test(token) && Number.isFinite(Number(token))) return Number(token);
    if (tokens[index] === '(' && /^(min|max|round|floor|ceil)$/i.test(token)) {
      index++;
      const args = [sum()];
      while (tokens[index] === ',') { index++; args.push(sum()); }
      expectToken(')');
      switch (token.toLowerCase()) {
        case 'min': return Math.min(...args);
        case 'max': return Math.max(...args);
        default:
          if (args.length !== 1) throw Error(token + ' requires one dimension');
          return token.toLowerCase() === 'round' ? Math.round(args[0]!) :
            token.toLowerCase() === 'ceil' ? Math.ceil(args[0]!) : Math.floor(args[0]!);
      }
    }
    if (!Object.hasOwn(env, token) || !Number.isFinite(env[token])) throw Error('Unknown parameter: ' + token);
    return env[token]!;
  }
  function product(): number {
    let value = atom();
    while (tokens[index] === '*' || tokens[index] === '/') {
      const op = tokens[index++], rhs = atom();
      if (op === '/' && rhs === 0 && strict) throw Error('Cannot divide by zero');
      value = op === '*' ? value * rhs : rhs === 0 ? value : value / rhs;
    }
    return value;
  }
  function sum(): number {
    let value = product();
    while (tokens[index] === '+' || tokens[index] === '-') {
      const op = tokens[index++], rhs = product();
      value = op === '+' ? value + rhs : value - rhs;
    }
    return value;
  }
  const result = sum();
  if (index !== tokens.length) throw Error('Unexpected token: ' + tokens[index]);
  if (!Number.isFinite(result)) throw Error('The formula must produce a finite dimension');
  return result;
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

export function placedPanelEnvironment(mod: Module): Record<string, number> {
  return { ...buildCarcassParamEnv({ width: mod.width, height: mod.height, depth: mod.depth, thick: mod.thick,
    shelves: mod.shelves, drawers: mod.drawers, drawerHeight: 150 }), ...mod.customParameterValues };
}

export function resolvePanelDimensions(
  p: PanelDefinition,
  env: Record<string, number>, strict = false
): { width: number; length: number; thick: number } {
  function dimension(name: 'width' | 'length' | 'thick', expr: string | undefined) {
    if (!expr?.trim()) return p[name];
    try {
      const value = Math.round(evaluateExpr(expr, env, strict));
      if (strict && (value < 1 || value > 100000)) throw Error('Dimension must be between 1 and 100000 mm');
      return Math.max(1, value);
    } catch (error) {
      throw Error(p.name + ' ' + name + ': ' + (error instanceof Error ? error.message : 'Invalid formula'));
    }
  }
  return { width: dimension('width', p.widthExpr), length: dimension('length', p.lengthExpr), thick: dimension('thick', p.thickExpr) };
}

export function resolveAllPanels(
  panels: PanelDefinition[],
  env: Record<string, number>, strict = false
): PanelDefinition[] {
  return panels.map((p) => {
    const d = resolvePanelDimensions(p, env, strict);
    return { ...p, width: d.width, length: d.length, thick: d.thick };
  });
}

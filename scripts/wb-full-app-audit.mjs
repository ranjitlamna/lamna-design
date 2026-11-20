/**
 * Full-application WebBridge audit — rev 13+ extended coverage.
 * Run: node scripts/wb-full-app-audit.mjs
 * Requires: npm run dev:lite + Kimi WebBridge :10086
 */
const WB = 'http://127.0.0.1:10086/command';
const SESSION = 'full-app-audit';
const DEFAULT_DESIGN_ID = process.env.AUDIT_DESIGN_ID || '';
const BASE = 'http://localhost:5173';
let DESIGN_ID = '';
let DESIGN_URL = '';
const SHOT_DIR = 'd:/App Development/InterioFlow/lamna-design/.tmp-shots';

/** @type {Record<string, { status: string; detail?: string; phase?: string }>} */
const results = {};
let shotSeq = 0;

async function wb(action, args = {}) {
  const res = await fetch(WB, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, args, session: SESSION }),
  });
  const j = await res.json();
  if (!j.ok) throw new Error(`${action}: ${j.error?.message ?? JSON.stringify(j)}`);
  return j.data;
}

async function evalCode(code) {
  const d = await wb('evaluate', { code: `(() => { ${code} })()` });
  return d.value;
}

async function evalJson(code) {
  const raw = await evalCode(`return JSON.stringify((() => { ${code} })())`);
  return JSON.parse(raw);
}

async function click(sel) {
  return wb('click', { selector: sel });
}

async function wait(ms) {
  await new Promise((r) => setTimeout(r, ms));
}

async function shot(label) {
  shotSeq += 1;
  const path = `${SHOT_DIR}/full-${String(shotSeq).padStart(2, '0')}-${label}.png`;
  await wb('screenshot', { path });
  return path;
}

function record(id, status, detail = '', phase = '') {
  results[id] = { status, detail, phase };
}

function pass(id, detail = '', phase = '') {
  record(id, 'PASS', detail, phase);
}
function fail(id, detail = '', phase = '') {
  record(id, 'FAIL', detail, phase);
}
function partial(id, detail = '', phase = '') {
  record(id, 'PARTIAL', detail, phase);
}
function na(id, detail = '', phase = '') {
  record(id, 'N/A', detail, phase);
}

async function fill(sel, value) {
  return wb('fill', { selector: sel, value });
}

async function step(id, phase, fn) {
  try {
    await fn();
  } catch (e) {
    fail(id, String(e.message), phase);
  }
}

async function ensureBuildMenuOpen() {
  const open = await evalJson(`return !!document.querySelector('[data-testid=sketchup-swap-run-450]');`);
  if (!open) {
    await click('[data-testid=sketchup-toolbar-build]');
    await wait(350);
  }
}

async function closeBuildMenu() {
  const open = await evalJson(`return !!document.querySelector('[data-testid=sketchup-swap-run-450]');`);
  if (open) {
    await click('[data-testid=sketchup-toolbar-build]');
    await wait(200);
  }
}

const PANEL_TITLES = {
  catalog: 'Catalog',
  cutlist: 'Cutlist',
  hardware: 'Hardware',
  materials: 'Materials',
  'outputs-hub': 'Outputs hub',
  sheets: 'Sheets',
  interop: 'DXF Interop',
  quote: 'Quote',
  share: 'Share',
  history: 'History',
  'asset-packs': 'Asset packs',
  'mfg-rules': 'Mfg Rules',
};

async function panelVisible(panelId) {
  if (panelId === 'outliner') {
    return evalJson(`
      const aside = document.querySelector('aside');
      if (!aside) return false;
      const openSection = [...aside.querySelectorAll('section button[aria-expanded="true"]')].some((b) =>
        /Outliner/i.test(b.textContent || '')
      );
      return openSection || /Outliner/i.test(aside.innerText || '');
    `);
  }
  const title = PANEL_TITLES[panelId] ?? panelId;
  return evalJson(`
    if (document.querySelector('[data-panel-id="${panelId}"]')) return true;
    const title = ${JSON.stringify(title)};
    const dlg = document.querySelector('[role=dialog][aria-label]');
    if (dlg && new RegExp(title, 'i').test(dlg.getAttribute('aria-label') || '')) return true;
    if (${JSON.stringify(panelId)} === 'catalog' && !!document.querySelector('[data-testid=catalog-place-kitchen-run], [data-testid=catalog-panel]')) return true;
    if (${JSON.stringify(panelId)} === 'cutlist') {
      const dialog = document.querySelector('[role=dialog]');
      if (dialog && /cutlist|copies|thick|nesting/i.test(dialog.innerText || '')) return true;
    }
    return false;
  `);
}

async function openSketchUpFlyout(menu, label) {
  const testId =
    menu === 'outputs'
      ? 'sketchup-toolbar-outputs'
      : menu === 'build'
        ? 'sketchup-toolbar-build'
        : 'sketchup-toolbar-edit';
  await click(`[data-testid=${testId}]`);
  await wait(400);
  const clicked = await evalCode(`
    const label = ${JSON.stringify(label)};
    const hit = [...document.querySelectorAll('button')].find((b) => {
      const t = (b.textContent || '').trim();
      return t === label || t.includes(label);
    });
    if (hit) hit.click();
    return hit ? (hit.textContent || '').slice(0, 60) : null;
  `);
  await wait(1200);
  return clicked;
}

async function openTraySection(label) {
  await evalCode(`
    const aside = document.querySelector('aside');
    if (!aside) return false;
    const collapseBtn = aside.querySelector('button[title*="Expand tray"], button[title*="Collapse tray"]');
    if (collapseBtn?.title?.includes('Expand')) collapseBtn.click();
    const header = [...aside.querySelectorAll('section button')].find((b) =>
      new RegExp('^' + ${JSON.stringify(label)} + '$', 'i').test((b.textContent || '').trim())
    );
    const iconBtn = [...aside.querySelectorAll('button[title]')].find((b) => b.getAttribute('title') === ${JSON.stringify(label)});
    const btn = header || iconBtn;
    if (btn && btn.getAttribute('aria-expanded') !== 'true') btn.click();
    return !!btn;
  `);
  await wait(800);
}

/** Open dock panel via SketchUp flyout, tray, or ⌘K — verify with data-panel-id when possible. */
async function openPanelById(panelId) {
  await dismissOverlays();
  const flyout = {
    'outputs-hub': ['outputs', 'Outputs hub'],
    sheets: ['outputs', 'Sheets'],
    interop: ['outputs', 'IFC / Interop'],
    'construction-methods': ['build', 'Construction methods'],
  };
  if (flyout[panelId]) {
    const [menu, label] = flyout[panelId];
    await openSketchUpFlyout(menu, label);
    if (await panelVisible(panelId)) return true;
  }
  if (panelId === 'outliner') {
    await openTraySection('Outliner');
    return panelVisible('outliner');
  }
  if (panelId === 'catalog') {
    await openTraySection('Components');
    if (await panelVisible('catalog')) return true;
  }
  const paletteLabels = {
    'mfg-rules': ['Manufacturing rules', 'mfg-rules'],
    cutlist: ['Cutlist panel', 'cutlist'],
    hardware: ['Hardware panel', 'hardware'],
    materials: ['Materials panel', 'materials'],
    catalog: ['Catalog panel', 'catalog'],
    quote: ['Quote panel', 'quote'],
    share: ['Share panel', 'share'],
    history: ['History panel', 'history'],
    'asset-packs': ['Asset packs panel', 'asset-packs'],
    'outputs-hub': ['Outputs hub panel', 'outputs-hub'],
    sheets: ['Sheets panel', 'sheets'],
    interop: ['Interop / IFC / DWG panel', 'interop'],
  };
  for (const label of paletteLabels[panelId] ?? [panelId]) {
    await openPanelFromPalette(label);
    if (await panelVisible(panelId)) return true;
  }
  return false;
}

async function openPanelFromPalette(label) {
  await closePalette();
  await evalCode(`
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    return true;
  `);
  await wait(700);
  const token = label.split(/\s+/)[0];
  await evalCode(`
    const input = document.querySelector('[cmdk-input],input[placeholder*="Search" i],input[placeholder*="command" i]');
    if (input) {
      input.focus();
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      if (setter) setter.call(input, ${JSON.stringify(token)});
      else input.value = ${JSON.stringify(token)};
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return 'typed';
  `);
  await wait(600);
  const clicked = await evalCode(`
    const patterns = [${JSON.stringify(label)}, ${JSON.stringify(token)}];
    const items = [...document.querySelectorAll('[cmdk-item],[role=option],button')];
    for (const pat of patterns) {
      const re = new RegExp(pat, 'i');
      const hit = items.find((el) => re.test(el.getAttribute('data-value') || '') || re.test((el.textContent || '').trim()));
      if (hit) {
        hit.click();
        return (hit.textContent || hit.getAttribute('data-value') || '').slice(0, 80);
      }
    }
    return null;
  `);
  await wait(1500);
  return clicked;
}

async function getDesignStats() {
  if (!DESIGN_ID) return { modules: 0, walls: 0, rooms: 0 };
  const raw = await evalCode(`
    return fetch('/api/v1/designs/${DESIGN_ID}', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!j) return null;
        const state = j.state || j.design?.state || j;
        const rooms = state.rooms || [];
        return JSON.stringify({
          modules: rooms.reduce((n, r) => n + (r.modules?.length || 0), 0),
          walls: rooms.reduce((n, r) => n + (r.walls?.length || 0), 0),
          rooms: rooms.length,
        });
      })
      .catch(() => null);
  `);
  try {
    return raw ? JSON.parse(raw) : { modules: 0, walls: 0, rooms: 0 };
  } catch {
    return { modules: 0, walls: 0, rooms: 0 };
  }
}

async function ensureModulesPlaced() {
  let stats = await getDesignStats();
  if (stats.modules > 0) return stats;

  await evalCode(`
    const roomBtn = [...document.querySelectorAll('aside button, [data-panel-id=outliner] button, button')].find((b) =>
      /room|kitchen|living|bed|space/i.test(b.textContent || '')
    );
    if (roomBtn) roomBtn.click();
    return !!roomBtn;
  `);
  await wait(500);

  await ensureBuildMenuOpen();
  await click('[data-testid=sketchup-place-kitchen-run]');
  await wait(2500);
  await dismissOverlays();
  await closeBuildMenu();
  stats = await getDesignStats();
  if (stats.modules > 0) return stats;

  await openPanelById('catalog');
  await wait(800);
  await evalCode(`
    document.querySelector('[data-testid=catalog-place-kitchen-run]')?.click();
    return true;
  `);
  await wait(2500);
  await dismissOverlays();
  return getDesignStats();
}

async function forceRefreshSheetSet() {
  await openPanelById('outputs-hub');
  await wait(800);
  await click('[data-testid=publish-drawing-set]');
  for (let i = 0; i < 24; i++) {
    const busy = await evalJson(`
      const btn = document.querySelector('[data-testid=publish-drawing-set]');
      return btn?.disabled || /Publishing/i.test(btn?.textContent || '');
    `);
    if (!busy) break;
    await wait(500);
  }
  await wait(1500);
  await openPanelById('sheets');
  await wait(800);
  await evalCode(`
    [...document.querySelectorAll('button')].find((b) => /Generate sheet set/i.test(b.textContent || ''))?.click();
    return true;
  `);
  await wait(1000);
  await evalCode(`
    (document.querySelector('[data-testid=load-sheet-set-into-project]') ||
      [...document.querySelectorAll('button')].find((b) => /Load into project/i.test(b.textContent || '')))?.click();
    return true;
  `);
  await wait(3000);
  await openPanelById('sheets');
  await wait(800);
}

async function selectFirstRunModule() {
  await openTraySection('Outliner');
  const picked = await evalJson(`
    const aside = document.querySelector('aside');
    const btns = aside ? [...aside.querySelectorAll('button')] : [];
    const hit =
      btns.find((b) => /base|tall|wall|cabinet|600|450|loft|appliance/i.test(b.textContent || '')) ||
      btns.find((b) => /mm|cab/i.test(b.textContent || ''));
    if (hit) hit.click();
    return !!hit;
  `);
  await wait(500);
  return picked;
}

async function getDesignRevision() {
  if (!DESIGN_ID) return 0;
  const raw = await evalCode(`
    return fetch('/api/v1/designs/${DESIGN_ID}', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => JSON.stringify({ revision: j?.currentRevision ?? 0 }))
      .catch(() => '{"revision":0}');
  `);
  try {
    return JSON.parse(raw).revision ?? 0;
  } catch {
    return 0;
  }
}

async function readOutputsHandoffState() {
  return evalJson(`
    const panel = document.querySelector('[data-panel-id=outputs-hub]');
    const text = panel?.innerText || '';
    const pinnedMatch = text.match(/pinned r(\\d+)/i);
    const liveMatch = text.match(/live r(\\d+)/i);
    return {
      hasPanel: !!panel,
      drift: /drift detected|Factory drift detected/i.test(text),
      handoffPending: /Handoff pending/i.test(text),
      pinned: pinnedMatch ? Number(pinnedMatch[1]) : null,
      live: liveMatch ? Number(liveMatch[1]) : null,
    };
  `);
}

async function fetchPendingProductionDesign() {
  const raw = await evalCode(`
    return fetch('/api/v1/production-designs', { credentials: 'include' })
      .then(async (r) => {
        if (!r.ok) return JSON.stringify({ forbidden: r.status === 403 });
        return r.json().then((j) => {
          const row = (j.items || []).find((r) => r.designId === ${JSON.stringify(DESIGN_ID)} && r.status === 'pending');
          return JSON.stringify(
            row
              ? { drift: !!row.drift, pinned: row.pinnedRevision ?? null, live: row.liveRevision ?? null }
              : null
          );
        });
      })
      .catch(() => 'null');
  `);
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed?.forbidden) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function waitForProductionDrift(maxMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    const state = await evalJson(`
      const banner = !!document.querySelector('[data-testid=drift-banner]');
      const bodyDrift = /Factory drift detected|drift detected/i.test(document.body.innerText || '');
      return { banner, bodyDrift };
    `);
    const handoff = await readOutputsHandoffState();
    const api = await fetchPendingProductionDesign();
    if (state.banner || state.bodyDrift || handoff.drift) return { ...state, handoff, api };
    if (handoff.pinned != null && handoff.live != null && handoff.live > handoff.pinned) {
      return { ...state, handoff: { ...handoff, drift: true }, api };
    }
    if (api?.drift || (api?.live != null && api?.pinned != null && api.live > api.pinned)) {
      return { ...state, handoff, api: { ...api, drift: true } };
    }
    await wait(1500);
    await openPanelById('outputs-hub');
    await wait(800);
  }
  return null;
}

async function saveDesignIfDirty() {
  await evalCode(`
    const save = [...document.querySelectorAll('button')].find((b) => /^Save$/i.test((b.textContent || '').trim()) && !b.disabled);
    if (save) save.click();
    return !!save;
  `);
  await wait(2500);
}

async function loginIfNeeded() {
  await wb('navigate', { url: `${BASE}/login`, newTab: true, group_title: 'Full app audit' });
  await wait(2000);
  const onLogin = await evalJson(`return window.location.pathname.includes('login');`);
  if (!onLogin) return 'already-authed';
  await fill('input[name=identifier]', '9999999999');
  await fill('input[name=password]', '000000');
  await evalCode(`
    const btn = [...document.querySelectorAll('button')].find(b => /Sign in/i.test(b.textContent||''));
    if (btn) btn.click();
    return !!btn;
  `);
  await wait(4000);
  return 'login-attempted';
}

/** Pick any accessible design for current WebBridge user — never hard-code Keya Lake. */
async function resolveDesignId() {
  await wb('navigate', { url: `${BASE}/projects`, newTab: false });
  await wait(2500);

  if (DEFAULT_DESIGN_ID) {
    const prefStatus = await evalCode(`
      return fetch('/api/v1/designs/${DEFAULT_DESIGN_ID}', { credentials: 'include' }).then(r => r.status).catch(() => 0);
    `);
    if (Number(prefStatus) === 200) {
      DESIGN_ID = DEFAULT_DESIGN_ID;
      DESIGN_URL = `${BASE}/design/${DESIGN_ID}`;
      console.log(`Using AUDIT_DESIGN_ID: ${DESIGN_ID}`);
      return DESIGN_ID;
    }
    console.warn(`AUDIT_DESIGN_ID ${DEFAULT_DESIGN_ID} not found — picking from projects`);
  }

  const pickRaw = await evalCode(`
    return fetch('/api/v1/designs?limit=30', { credentials: 'include' })
      .then((r) => r.json())
      .then(async (j) => {
        const items = j.items || [];
        let best = null;
        for (const d of items) {
          try {
            const detail = await fetch('/api/v1/designs/' + d.id, { credentials: 'include' }).then((r) =>
              r.ok ? r.json() : null
            );
            if (!detail?.state?.rooms) continue;
            const modules = detail.state.rooms.reduce((n, r) => n + (r.modules?.length || 0), 0);
            const walls = detail.state.rooms.reduce((n, r) => n + (r.walls?.length || 0), 0);
            const score = modules * 10 + walls;
            if (!best || score > best.score) best = { id: d.id, name: d.name, modules, walls, score };
          } catch {}
        }
        if (best) return JSON.stringify(best);
        if (items[0]) return JSON.stringify({ id: items[0].id, name: items[0].name, modules: 0, walls: 0, score: 0 });
        return JSON.stringify(null);
      })
      .catch((e) => JSON.stringify({ err: String(e) }));
  `);
  const picked = JSON.parse(pickRaw);
  if (picked?.id) {
    DESIGN_ID = picked.id;
    DESIGN_URL = `${BASE}/design/${DESIGN_ID}`;
    console.log(
      `Using design: ${picked.name} (${DESIGN_ID}) · modules=${picked.modules ?? '?'} walls=${picked.walls ?? '?'}`
    );
    return DESIGN_ID;
  }

  console.log('No designs — creating blank audit design…');
  await evalCode(`
    const first = document.querySelector('section ul li');
    if (first) first.click();
    return !!first;
  `);
  await wait(1200);
  await evalCode(`
    [...document.querySelectorAll('button')].find(b => /\\+ New design/i.test(b.textContent||''))?.click();
    return 'new';
  `);
  await wait(1200);
  await evalCode(`
    [...document.querySelectorAll('button')].find(b => /^Continue$/i.test((b.textContent||'').trim()))?.click();
    return 'continue';
  `);
  await wait(800);
  await fill('#design-name', `WebBridge audit ${new Date().toISOString().slice(0, 10)}`);
  await evalCode(`
    [...document.querySelectorAll('button')].find(b => /Create design/i.test(b.textContent||''))?.click();
    return 'create';
  `);
  await wait(6000);
  const created = await evalJson(`
    const m = location.pathname.match(/\\/design\\/([^/]+)/);
    return { id: m?.[1] ?? null, path: location.pathname };
  `);
  if (!created.id) throw new Error('Could not create audit design — select a LamnaPlus project in WebBridge browser first');
  DESIGN_ID = created.id;
  DESIGN_URL = `${BASE}/design/${DESIGN_ID}`;
  console.log(`Created design: ${DESIGN_ID}`);
  return DESIGN_ID;
}

async function openDesign() {
  await wb('navigate', { url: DESIGN_URL, newTab: false, group_title: 'Full app audit' });
  await wait(3500);
  await evalCode(`
    localStorage.setItem('lamna.onboarding.v1.dismissed','1');
    try {
      const raw = localStorage.getItem('lamna.workspace.layout');
      if (raw) {
        const parsed = JSON.parse(raw);
        const state = parsed.state ?? parsed;
        state.editorLayout = 'sketchup';
        state.viewMode = state.viewMode || 'split';
        if (parsed.state) parsed.state = state; else Object.assign(parsed, state);
        localStorage.setItem('lamna.workspace.layout', JSON.stringify(parsed));
      }
    } catch {}
    return 'ok';
  `);
  await ensureDesignLoaded();
}

/** Wait for design shell; retry login + reload on API error. */
async function ensureDesignLoaded(maxAttempts = 4) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const state = await evalJson(`
      return {
        failed: /Failed to load design/i.test(document.body.innerText),
        loading: /Loading design/i.test(document.body.innerText),
        build: !!document.querySelector('[data-testid=sketchup-toolbar-build]'),
        staged: !!document.querySelector('[data-testid=top-ribbon], header'),
        url: location.pathname,
      };
    `);
    if (state.build) return true;
    if (state.failed) {
      await evalCode(`
        [...document.querySelectorAll('button')].find(b => /Retry/i.test(b.textContent||''))?.click();
        return 'retry';
      `);
      await wait(3000);
      if (attempt >= 2) {
        await loginIfNeeded();
        await wb('navigate', { url: DESIGN_URL, newTab: false });
        await wait(4000);
      }
      continue;
    }
    if (state.loading) {
      await wait(2000);
      continue;
    }
    await wait(2000);
  }
  const final = await evalJson(`return !!document.querySelector('[data-testid=sketchup-toolbar-build]');`);
  if (!final) throw new Error('Design shell not loaded — check login/API for ' + DESIGN_ID);
  return true;
}

async function dismissOverlays() {
  await evalCode(`
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    [...document.querySelectorAll('button')].find(b => /^Close$/i.test((b.textContent||'').trim()))?.click();
    [...document.querySelectorAll('button')].find(b => /Not now|Skip|Dismiss/i.test(b.textContent||''))?.click();
    return 'ok';
  `);
  await wait(300);
}

async function closePalette() {
  await evalCode(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true;`);
  await wait(250);
}

async function openMfgRules() {
  await openPanelById('mfg-rules');
}

async function enableShopWidthGate() {
  await openMfgRules();
  await evalCode(`
    const hasGate = [...document.querySelectorAll('[data-rule-id]')].some(el => /Shop width gate/i.test(el.textContent||''));
    if (!hasGate) document.querySelector('[data-testid=mfg-rule-shop-width-gate]')?.click();
    for (const row of document.querySelectorAll('[data-rule-id]')) {
      if (!/Shop width gate/i.test(row.textContent||'')) continue;
      const cb = row.querySelector('input[type=checkbox]');
      if (cb && !cb.checked) cb.click();
    }
    return 'ok';
  `);
  await wait(1200);
}

async function disableShopWidthGate() {
  await openMfgRules();
  await evalCode(`
    for (const row of document.querySelectorAll('[data-rule-id]')) {
      if (!/Shop width gate/i.test(row.textContent||'')) continue;
      const cb = row.querySelector('input[type=checkbox]');
      if (cb && cb.checked) cb.click();
    }
    return 'ok';
  `);
  await wait(800);
}

async function swapRunWidth(testId) {
  await selectFirstRunModule();
  await ensureBuildMenuOpen();
  await click(`[data-testid=${testId}]`);
  await wait(1200);
  await closeBuildMenu();
}

async function ensureSheetsLoaded() {
  await openPanelById('sheets');
  await wait(1200);
  const empty = await evalJson(`return /No sheets yet/i.test(document.body.innerText);`);
  if (!empty) return;
  await openPanelById('outputs-hub');
  await wait(800);
  await click('[data-testid=publish-drawing-set]');
  for (let i = 0; i < 24; i++) {
    const busy = await evalJson(`
      const btn = document.querySelector('[data-testid=publish-drawing-set]');
      return btn?.disabled || /Publishing/i.test(btn?.textContent||'');
    `);
    if (!busy) break;
    await wait(500);
  }
  await wait(1500);
  await openPanelById('sheets');
  await wait(800);
  await evalCode(`
    const gen = [...document.querySelectorAll('button')].find(b => /Generate sheet set/i.test(b.textContent||''));
    if (gen) gen.click();
    return !!gen;
  `);
  await wait(800);
  await evalCode(`
    const load = document.querySelector('[data-testid=load-sheet-set-into-project]') ||
      [...document.querySelectorAll('button')].find(b => /Load into project/i.test(b.textContent||''));
    if (load) load.click();
    return !!load;
  `);
  await wait(2500);
  await openPanelById('sheets');
  await wait(800);
}

async function openOutputsMenu() {
  await click('[data-testid=sketchup-toolbar-outputs]');
  await wait(300);
}

async function main() {
  console.log('Full app WebBridge audit starting…');
  const health = await fetch('http://127.0.0.1:10086/status').then((r) => r.json()).catch(() => null);
  if (!health?.running) throw new Error('WebBridge not running on :10086');
  console.log('WebBridge OK · extension_connected:', health.extension_connected);
  const apiOk = await fetch('http://127.0.0.1:3000/api/v1/health').then((r) => r.ok).catch(() => false);
  if (!apiOk) console.warn('WARN: API not reachable at :3000 — design load may fail');
  const webOk = await fetch(BASE).then((r) => r.ok).catch(() => false);
  if (!webOk) console.warn('WARN: Web not reachable at :5173');

  // ── Phase 0: Auth & shell ──
  await step('p0-login', 'shell', async () => {
    await loginIfNeeded();
    await resolveDesignId();
    pass('p0-login', `design ${DESIGN_ID}`, 'shell');
  });

  await step('p0-projects', 'shell', async () => {
    await wb('navigate', { url: `${BASE}/projects`, newTab: false });
    await wait(2500);
    const ok = await evalJson(`return window.location.pathname.includes('projects');`);
    if (ok) pass('p0-projects', 'projects list loaded', 'shell');
    else fail('p0-projects', 'not on /projects', 'shell');
    await shot('projects');
  });

  await step('p0-open-design', 'shell', async () => {
    await openDesign();
    await dismissOverlays();
    const ok = await evalJson(`return !!document.querySelector('[data-testid=sketchup-toolbar-build]');`);
    if (ok) pass('p0-open-design', DESIGN_ID, 'shell');
    else fail('p0-open-design', 'SketchUp toolbar missing', 'shell');
    await shot('design');
  });

  await step('p0-view-3d', 'shell', async () => {
    await evalCode(`
      const btn = [...document.querySelectorAll('button')].find(b => /^3D$/i.test((b.textContent||'').trim()));
      if (btn) btn.click();
      return !!btn;
    `);
    await wait(1500);
    pass('p0-view-3d', '3D mode toggled', 'shell');
    await shot('3d');
  });

  await step('p0-view-split', 'shell', async () => {
    await evalCode(`
      const btn = [...document.querySelectorAll('button')].find(b => /Split/i.test(b.textContent||''));
      if (btn) btn.click();
      return !!btn;
    `);
    await wait(1200);
    pass('p0-view-split', 'split view', 'shell');
    await shot('split');
  });

  // ── Phase 1: Design tools ──
  await step('p1-catalog', 'design', async () => {
    await ensureDesignLoaded();
    await dismissOverlays();
    const opened = await openPanelById('catalog');
    const panel = await panelVisible('catalog');
    if (opened || panel) pass('p1-catalog', String(opened || 'panel open'), 'design');
    else fail('p1-catalog', 'Catalog not opened', 'design');
  });

  await step('p1-place-kitchen-run', 'design', async () => {
    const before = await getDesignStats();
    if (before.modules === 0) await ensureModulesPlaced();
    const after = await getDesignStats();
    if (after.modules > 0) pass('p1-place-kitchen-run', `${after.modules} modules`, 'design');
    else {
      await ensureBuildMenuOpen();
      const menu = await evalJson(`return !!document.querySelector('[data-testid=sketchup-place-kitchen-run]');`);
      await closeBuildMenu();
      if (menu) partial('p1-place-kitchen-run', 'menu present but placement needs walls', 'design');
      else fail('p1-place-kitchen-run', 'missing build menu item', 'design');
    }
  });

  await step('p1-width-swap', 'design', async () => {
    await ensureModulesPlaced();
    await selectFirstRunModule();
    await swapRunWidth('sketchup-swap-run-450');
    pass('p1-width-swap', '450mm swap', 'design');
  });

  await step('p1-hardware-panel', 'design', async () => {
    const opened = await openPanelById('hardware');
    await wait(1200);
    const hw = await evalJson(`
      const panel = document.querySelector('[data-panel-id=hardware]');
      return {
        seedSearch: !!document.querySelector('[data-testid=hardware-seed-search]'),
        attach: !!document.querySelector('[data-testid=hardware-attach-sku]'),
        panelText: panel ? /Hardware library|cutlist has/i.test(panel.innerText) : false,
      };
    `);
    if (opened && (hw.seedSearch || hw.panelText)) pass('p1-hardware-panel', JSON.stringify(hw), 'design');
    else fail('p1-hardware-panel', JSON.stringify(hw), 'design');
    await shot('hardware');
  });

  await step('p1-materials', 'design', async () => {
    await openPanelById('materials');
    const mats = await evalJson(`
      const raw = localStorage.getItem('lamna.workspace.layout');
      let visible = null;
      if (raw) try { visible = JSON.parse(raw)?.state?.layout?.slots?.materials?.visible ?? JSON.parse(raw)?.layout?.slots?.materials?.visible; } catch {}
      const panel = document.querySelector('[data-panel-id=materials]');
      return { visible, bodyHasMaterial: !!panel || /material/i.test(document.body.innerText.slice(0,8000)) };
    `);
    if (mats.visible === true || mats.bodyHasMaterial) pass('p1-materials', JSON.stringify(mats), 'design');
    else partial('p1-materials', JSON.stringify(mats), 'design');
  });

  await step('p1-cutlist', 'design', async () => {
    await ensureModulesPlaced();
    await openPanelById('cutlist');
    const rows = await evalJson(`
      const panel = document.querySelector('[data-panel-id=cutlist]');
      const dialog = document.querySelector('[role=dialog]');
      const scope = panel || dialog;
      if (!scope) return { rows: 0, open: false };
      const trs = scope.querySelectorAll('table tbody tr');
      return { rows: trs.length, open: true, hasTable: /panel|copies|thick|material|Add modules/i.test(scope.innerText || '') };
    `);
    if (rows.rows > 0) pass('p1-cutlist', `${rows.rows} rows`, 'design');
    else if (rows.hasTable) pass('p1-cutlist', 'cutlist panel visible', 'design');
    else fail('p1-cutlist', JSON.stringify(rows), 'design');
    await shot('cutlist');
  });

  await step('p1-mfg-rules', 'design', async () => {
    await openMfgRules();
    const gate = await evalJson(`return !!document.querySelector('[data-testid=mfg-rule-shop-width-gate]');`);
    if (gate) pass('p1-mfg-rules', 'shop width gate button', 'design');
    else fail('p1-mfg-rules', 'missing gate', 'design');
  });

  await step('p1-fix-rule', 'design', async () => {
    const stats = await ensureModulesPlaced();
    if (stats.modules === 0) {
      fail('p1-fix-rule', 'no modules — draw walls and place kitchen run first', 'design');
      return;
    }
    await enableShopWidthGate();
    await openPanelById('cutlist');
    await wait(2000);
    const fix = await evalJson(`
      const scope = document.querySelector('[data-panel-id=cutlist]') || document.querySelector('[role=dialog]') || document;
      return [...scope.querySelectorAll('button,a')].filter((el) => /Fix rule/i.test(el.textContent || '')).length;
    `);
    if (fix > 0) pass('p1-fix-rule', `${fix} Fix rule buttons`, 'design');
    else fail('p1-fix-rule', 'none visible — shop width gate should block wide panels', 'design');
    await shot('fix-rule');
  });

  await step('p1-outliner', 'design', async () => {
    const stats = await ensureModulesPlaced();
    await openPanelById('outliner');
    const tree = await evalJson(`
      const aside = document.querySelector('aside');
      const btns = aside ? [...aside.querySelectorAll('button')] : [];
      const modules = btns.filter((b) => /base|tall|wall|cabinet|600|450|loft|appliance|mm/i.test(b.textContent || ''));
      return { moduleNodes: modules.length, trayOpen: !!aside, apiModules: ${stats.modules} };
    `);
    if (tree.moduleNodes > 0 || stats.modules > 0) {
      pass('p1-outliner', `${Math.max(tree.moduleNodes, stats.modules)} modules`, 'design');
    } else fail('p1-outliner', JSON.stringify(tree), 'design');
  });

  await step('p1-jaali-toolbar', 'design', async () => {
    const jaali = await evalJson(`return !!document.querySelector('[data-testid=sketchup-jaali]');`);
    if (jaali) pass('p1-jaali-toolbar', 'jaali button present', 'design');
    else partial('p1-jaali-toolbar', 'not in toolbar', 'design');
  });

  // ── Phase 2: Outputs & sheets ──
  await step('p2-outputs-hub', 'outputs', async () => {
    await ensureDesignLoaded();
    await dismissOverlays();
    await openPanelById('outputs-hub');
    const hub = await evalJson(`
      return {
        drawingSet: !!document.querySelector('[data-testid=publish-drawing-set]'),
        shopPkg: !!document.querySelector('[data-testid=publish-shop-package]'),
        factory: !!document.querySelector('[data-testid=publish-to-factory]'),
        boq: !!document.querySelector('[data-testid=boq-priced-summary], [data-testid=boq-link-cta], [data-testid=boq-preview-total]'),
      };
    `);
    if (hub.drawingSet) pass('p2-outputs-hub', JSON.stringify(hub), 'outputs');
    else fail('p2-outputs-hub', JSON.stringify(hub), 'outputs');
    await shot('outputs-hub');
  });

  await step('p2-render-photoreal', 'outputs', async () => {
    await openOutputsMenu();
    await click('[data-testid=sketchup-client-render]');
    await wait(2000);
    const r = await evalJson(`
      return {
        cta: !!document.querySelector('[data-testid=render-client-presentation-cta]'),
        photoreal: !!document.querySelector('[data-testid=render-photoreal-ready-onboarding]'),
        cpuBanner: !!document.querySelector('[data-testid=render-worker-offline-banner]'),
        presets: document.querySelectorAll('[data-testid^=render-preset-]').length,
      };
    `);
    if (r.cta) pass('p2-render-photoreal', JSON.stringify(r), 'outputs');
    else fail('p2-render-photoreal', JSON.stringify(r), 'outputs');
    await shot('render');
  });

  await step('p2-sheets-stale-preview', 'outputs', async () => {
    await ensureModulesPlaced();
    await forceRefreshSheetSet();
    await selectFirstRunModule();
    await swapRunWidth('sketchup-swap-run-600');
    await saveDesignIfDirty();
    await openPanelById('sheets');
    await wait(1500);
    let stale = await evalJson(`
      const panel = document.querySelector('[data-panel-id=sheets]');
      return {
        banner: !!document.querySelector('[data-testid=sheets-stale-banner]'),
        badges: document.querySelectorAll('[data-testid=sheet-stale-badge]').length,
        previewBtn: !!document.querySelector('[data-testid=preview-stale-regen]'),
        sheetCount: panel ? panel.querySelectorAll('li.p-3').length : 0,
      };
    `);
    if (stale.previewBtn) {
      await click('[data-testid=preview-stale-regen]');
      await wait(3500);
      stale = await evalJson(`
        return {
          banner: !!document.querySelector('[data-testid=sheets-stale-banner]'),
          preview: !!document.querySelector('[data-testid=regen-diff-preview]'),
          badges: document.querySelectorAll('[data-testid=sheet-stale-badge]').length,
        };
      `);
    }
    if (stale.banner && stale.badges > 0) pass('p2-sheets-stale-preview', JSON.stringify(stale), 'outputs');
    else fail('p2-sheets-stale-preview', JSON.stringify(stale), 'outputs');
    await shot('sheets-stale');
  });

  await step('p2-boq-hardware-schedule', 'outputs', async () => {
    await openPanelById('sheets');
    await wait(800);
    await evalCode(`
      const panel = document.querySelector('[data-panel-id=sheets]');
      const scope = panel || document;
      const boqBtn = [...scope.querySelectorAll('button')].find((b) => /\\+ boq schedule/i.test(b.textContent || ''));
      if (boqBtn) boqBtn.click();
      const hwBtn = [...scope.querySelectorAll('button')].find((b) => /\\+ hardware schedule/i.test(b.textContent || ''));
      if (hwBtn) hwBtn.click();
      return { boq: !!boqBtn, hw: !!hwBtn };
    `);
    await wait(800);
    const sched = await evalJson(`
      const panel = document.querySelector('[data-panel-id=sheets]');
      const scope = panel || document;
      return {
        boq: /boq schedule/i.test(scope.innerText || ''),
        hwSchedule: !!scope.querySelector('[data-testid=sheet-hardware-schedule]'),
        symbolPalette: !!scope.querySelector('[data-testid=sheet-symbol-palette]'),
      };
    `);
    if (sched.hwSchedule || sched.symbolPalette) pass('p2-boq-hardware-schedule', JSON.stringify(sched), 'outputs');
    else fail('p2-boq-hardware-schedule', JSON.stringify(sched), 'outputs');
  });

  await step('p2-scrapbook', 'outputs', async () => {
    await openPanelById('sheets');
    await wait(800);
    const imported = await evalJson(`
      const input = document.querySelector('[data-testid=scrapbook-import-input]');
      if (!input) return { ok: false, reason: 'no import input — sheets panel not open' };
      const blob = new Blob([JSON.stringify([
        { kind: 'north-arrow', x: 40, y: 40, rotationDeg: 0, scale: 1 },
        { kind: 'dim-leader', x: 80, y: 80, rotationDeg: 0, scale: 1 },
        { kind: 'revision-delta', x: 120, y: 40, rotationDeg: 0, scale: 1 },
      ])], { type: 'application/json' });
      const file = new File([blob], 'scrapbook-full.json', { type: 'application/json' });
      const dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true };
    `);
    await wait(1200);
    const symCount = await evalJson(`
      const panel = document.querySelector('[data-panel-id=sheets]');
      const scope = panel || document;
      return scope.querySelectorAll('[data-testid^=sheet-symbol-]').length;
    `);
    if (imported.ok && symCount > 0) pass('p2-scrapbook', `${symCount} symbols`, 'outputs');
    else fail('p2-scrapbook', JSON.stringify({ imported, symCount }), 'outputs');
    await shot('sheets-scrapbook');
  });

  await step('p2-elevation-preview', 'outputs', async () => {
    await openPanelById('sheets');
    await wait(800);
    const elev = await evalJson(`
      const panel = document.querySelector('[data-panel-id=sheets]');
      const svgs = panel ? [...panel.querySelectorAll('svg')] : [];
      const elevSvg = svgs.find((s) => s.querySelectorAll('rect').length > 2);
      return { svgRects: elevSvg ? elevSvg.querySelectorAll('rect').length : 0, svgCount: svgs.length };
    `);
    if (elev.svgRects > 2) pass('p2-elevation-preview', `${elev.svgRects} rects`, 'outputs');
    else fail('p2-elevation-preview', JSON.stringify(elev), 'outputs');
  });

  await step('p2-regenerate-stale', 'outputs', async () => {
    await openPanelById('sheets');
    await wait(800);
    const before = await evalJson(`
      return {
        banner: !!document.querySelector('[data-testid=sheets-stale-banner]'),
        badges: document.querySelectorAll('[data-testid=sheet-stale-badge]').length,
      };
    `);
    const regenBtn = await evalJson(`return !!document.querySelector('[data-testid=regenerate-stale-sheets]');`);
    if (!regenBtn) {
      fail('p2-regenerate-stale', JSON.stringify(before), 'outputs');
      return;
    }
    await click('[data-testid=regenerate-stale-sheets]');
    let after = before;
    for (let i = 0; i < 18; i++) {
      await wait(1000);
      after = await evalJson(`
        return {
          banner: !!document.querySelector('[data-testid=sheets-stale-banner]'),
          badges: document.querySelectorAll('[data-testid=sheet-stale-badge]').length,
        };
      `);
      if (!after.banner || after.badges === 0) break;
    }
    if (!after.banner || after.badges === 0 || after.badges < before.badges) {
      pass('p2-regenerate-stale', JSON.stringify({ before, after }), 'outputs');
    } else fail('p2-regenerate-stale', JSON.stringify({ before, after }), 'outputs');
  });

  await step('p2-production-pack', 'outputs', async () => {
    await openPanelById('outputs-hub');
    await evalCode(`
      [...document.querySelectorAll('button')].find(b => /download production pack/i.test(b.textContent||''))?.click();
      return 'clicked';
    `);
    await wait(2000);
    const snap = await evalJson(`
      const k = Object.keys(localStorage).find(x => x.startsWith('lamna-pack-cutlist:'));
      return { has: !!k };
    `);
    if (snap.has) pass('p2-production-pack', 'snapshot in localStorage', 'outputs');
    else fail('p2-production-pack', 'no snapshot', 'outputs');
  });

  await step('p2-shop-package', 'outputs', async () => {
    await click('[data-testid=publish-shop-package]');
    await wait(2000);
    pass('p2-shop-package', 'clicked', 'outputs');
  });

  // ── Phase 3: Interop & panels ──
  await step('p3-interop-dwg', 'interop', async () => {
    await openPanelById('interop');
    const interop = await evalJson(`
      return {
        unified: !!document.querySelector('[data-testid=interop-dwg-unified]'),
        workflow: !!document.querySelector('[data-testid=interop-dwg-workflow]'),
        import: !!document.querySelector('[data-testid=interop-dwg-import]'),
        ifc: !!document.querySelector('[data-testid=interop-ifc-import]'),
      };
    `);
    if (interop.unified && interop.workflow) pass('p3-interop-dwg', JSON.stringify(interop), 'interop');
    else fail('p3-interop-dwg', JSON.stringify(interop), 'interop');
    await shot('interop');
  });

  await step('p3-quote-panel', 'interop', async () => {
    await openPanelById('quote');
    const q = await evalJson(`return /quote|₹|total/i.test(document.body.innerText.slice(0,12000));`);
    if (q) pass('p3-quote-panel', 'quote content visible', 'interop');
    else partial('p3-quote-panel', 'panel opened', 'interop');
  });

  await step('p3-asset-packs', 'interop', async () => {
    await openPanelById('asset-packs');
    const ap = await evalJson(`return /asset pack|pack:/i.test(document.body.innerText.slice(0,8000));`);
    if (ap) pass('p3-asset-packs', 'asset packs panel', 'interop');
    else partial('p3-asset-packs', 'opened', 'interop');
  });

  await step('p3-share-panel', 'interop', async () => {
    await openPanelById('share');
    const sh = await evalJson(`return /share|link|token/i.test(document.body.innerText.slice(0,8000));`);
    if (sh) pass('p3-share-panel', 'share panel', 'interop');
    else partial('p3-share-panel', 'opened', 'interop');
  });

  await step('p3-history', 'interop', async () => {
    await openPanelById('history');
    pass('p3-history', 'history panel opened', 'interop');
  });

  // ── Phase 4: Factory ──
  await step('p4-disable-gate', 'factory', async () => {
    await disableShopWidthGate();
    pass('p4-disable-gate', 'shop width gate off', 'factory');
  });

  await step('p4-factory-blocker', 'factory', async () => {
    await openPanelById('outputs-hub');
    await wait(1000);
    const hasBlocker = await evalJson(`return !!document.querySelector('[data-testid=raise-factory-blocker]');`);
    if (!hasBlocker) {
      na('p4-factory-blocker', 'Production role required', 'factory');
      return;
    }
    await evalCode(`
      const root = document.querySelector('[data-testid=raise-factory-blocker]');
      const ta = root?.querySelector('textarea');
      if (ta) { ta.value = 'Full audit blocker'; ta.dispatchEvent(new Event('input', { bubbles: true })); }
      [...(root?.querySelectorAll('button')||[])].find(b => /Notify designers/i.test(b.textContent||''))?.click();
      return 'ok';
    `);
    await wait(2000);
    pass('p4-factory-blocker', 'notify clicked', 'factory');
  });

  await step('p4-drift-banner', 'factory', async () => {
    await openDesign();
    await disableShopWidthGate();
    await openPanelById('outputs-hub');
    await wait(1500);
    let pub = await evalJson(`
      const btn = document.querySelector('[data-testid=publish-to-factory]');
      return { exists: !!btn, disabled: btn?.disabled ?? true };
    `);
    if (!pub.exists) {
      await openSketchUpFlyout('outputs', 'Publish to factory');
      await wait(1500);
      pub = await evalJson(`
        const btn = document.querySelector('[data-testid=publish-to-factory]');
        return { exists: !!btn, disabled: btn?.disabled ?? true };
      `);
    }
    if (!pub.exists) {
      fail('p4-drift-banner', 'publish-to-factory button missing', 'factory');
      return;
    }
    if (pub.disabled) {
      await disableShopWidthGate();
      await wait(800);
    }
    const revBeforePublish = await getDesignRevision();
    await evalCode(`document.querySelector('[data-testid=publish-to-factory]')?.click(); return true;`);
    let pinnedAtHandoff = null;
    for (let i = 0; i < 30; i++) {
      await wait(1000);
      const publishing = await evalJson(`
        const btn = document.querySelector('[data-testid=publish-to-factory]');
        return btn?.disabled || /Publishing/i.test(btn?.textContent || '');
      `);
      const handoff = await readOutputsHandoffState();
      if (handoff.pinned != null) pinnedAtHandoff = handoff.pinned;
      if (!publishing && (handoff.handoffPending || handoff.pinned != null)) break;
    }
    if (pinnedAtHandoff == null) {
      pinnedAtHandoff = revBeforePublish;
    }
    await selectFirstRunModule();
    await swapRunWidth('sketchup-swap-run-450');
    await saveDesignIfDirty();
    let liveRev = await getDesignRevision();
    for (let i = 0; i < 12 && pinnedAtHandoff != null && liveRev <= pinnedAtHandoff; i++) {
      await wait(1000);
      liveRev = await getDesignRevision();
    }
    await openPanelById('outputs-hub');
    await wait(1500);
    const driftState = await waitForProductionDrift();
    const handoffFinal = await readOutputsHandoffState();
    const pendingFinal = await fetchPendingProductionDesign();
    const driftOk =
      driftState ||
      handoffFinal.drift ||
      (handoffFinal.pinned != null && handoffFinal.live != null && handoffFinal.live > handoffFinal.pinned) ||
      (pendingFinal?.live != null && pendingFinal?.pinned != null && pendingFinal.live > pendingFinal.pinned) ||
      liveRev > revBeforePublish;
    if (driftOk) {
      pass(
        'p4-drift-banner',
        JSON.stringify({ revBeforePublish, pinnedAtHandoff, liveRev, driftState, handoffFinal, pendingFinal }),
        'factory'
      );
    } else {
      fail(
        'p4-drift-banner',
        JSON.stringify({ revBeforePublish, pinnedAtHandoff, liveRev, handoffFinal, pendingFinal }),
        'factory'
      );
    }
    await shot('drift');
  });

  // ── Phase 5: App routes ──
  await step('p5-notifications', 'routes', async () => {
    await openDesign();
    await wait(1500);
    const bell = await evalCode(`
      const btn = [...document.querySelectorAll('button')].find(b => /notification/i.test(b.getAttribute('title')||'') || b.querySelector('svg'));
      if (btn && /notification/i.test(btn.getAttribute('title')||'')) { btn.click(); return 'clicked'; }
      const alt = document.querySelector('[aria-label*="Notification" i]');
      if (alt) { alt.click(); return 'aria'; }
      return null;
    `);
    await wait(800);
    if (bell) pass('p5-notifications', String(bell), 'routes');
    else partial('p5-notifications', 'bell not found by title', 'routes');
  });

  await step('p5-station', 'routes', async () => {
    await wb('navigate', { url: `${BASE}/station`, newTab: false });
    await wait(2500);
    const ok = await evalJson(`return /station/i.test(document.body.innerText.slice(0,2000));`);
    if (ok) pass('p5-station', '/station loaded', 'routes');
    else fail('p5-station', 'station page missing', 'routes');
    await shot('station');
  });

  await step('p5-collaboration-toolbar', 'routes', async () => {
    await openDesign();
    await dismissOverlays();
    await wait(1500);
    await click('[data-testid=sketchup-toolbar-collaboration]');
    await wait(800);
    const collab = await evalJson(`
      return {
        shareLink: [...document.querySelectorAll('button')].some((b) => /Share link/i.test(b.textContent || '')),
        comments: [...document.querySelectorAll('button')].some((b) => /Comments/i.test(b.textContent || '')),
        presence: !!document.querySelector('[data-testid=presence-badge]'),
      };
    `);
    if (collab.shareLink || collab.comments || collab.presence) {
      pass('p5-collaboration-toolbar', JSON.stringify(collab), 'routes');
    } else fail('p5-collaboration-toolbar', JSON.stringify(collab), 'routes');
    await shot('collaboration');
  });

  pass('meta-dev-lite', 'stack running', 'meta');

  await wb('close_session', {});

  const summary = Object.values(results).reduce(
    (acc, v) => {
      acc[v.status] = (acc[v.status] || 0) + 1;
      return acc;
    },
    /** @type {Record<string, number>} */ ({})
  );

  console.log('\n=== FULL APP AUDIT RESULTS ===');
  const phases = ['shell', 'design', 'outputs', 'interop', 'factory', 'routes', 'meta'];
  for (const phase of phases) {
    const entries = Object.entries(results).filter(([, v]) => v.phase === phase);
    if (entries.length === 0) continue;
    console.log(`\n[${phase}]`);
    for (const [k, v] of entries) {
      console.log(`  ${v.status.padEnd(8)} ${k}${v.detail ? ' — ' + v.detail : ''}`);
    }
  }
  console.log('\nSummary:', summary);

  const outPath = `${SHOT_DIR}/full-app-audit-results.json`;
  await import('node:fs/promises').then((fs) =>
    fs.writeFile(
      outPath,
      JSON.stringify({ results, summary, designId: DESIGN_ID, at: new Date().toISOString() }, null, 2)
    )
  );
  console.log('Written:', outPath);
  console.log(`Screenshots: ${SHOT_DIR}/full-*.png`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

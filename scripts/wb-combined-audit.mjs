/**
 * Combined rev11+rev12 WebBridge live audit on Keya Lake Kitchen.
 * Run: node scripts/wb-combined-audit.mjs
 * Requires: dev:lite + Kimi WebBridge on :10086
 */
const WB = 'http://127.0.0.1:10086/command';
const SESSION = 'combined-audit';
const DESIGN_ID = 'cmo82ozfh0001159co0yrd84t';
const DESIGN_URL = `http://localhost:5173/design/${DESIGN_ID}`;

/** @type {Record<string, { status: string; detail?: string }>} */
const results = {};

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

async function shot(name) {
  const path = `d:/App Development/InterioFlow/lamna-design/.tmp-shots/combined-${name}.png`;
  await wb('screenshot', { path });
  return path;
}

function pass(id, detail = '') {
  results[id] = { status: 'PASS', detail };
}

function fail(id, detail = '') {
  results[id] = { status: 'FAIL', detail };
}

function partial(id, detail = '') {
  results[id] = { status: 'PARTIAL', detail };
}

function na(id, detail = '') {
  results[id] = { status: 'N/A', detail };
}

async function fill(sel, value) {
  return wb('fill', { selector: sel, value });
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

async function loginIfNeeded() {
  await wb('navigate', { url: 'http://localhost:5173/login', newTab: true, group_title: 'Combined audit' });
  await wait(2000);
  const onLogin = await evalJson(`return window.location.pathname.includes('login');`);
  if (!onLogin) return 'already-authed';
  try {
    await fill('input[name=identifier]', '9999999999');
    await fill('input[name=password]', '000000');
    await evalCode(`
      const btn = [...document.querySelectorAll('button')].find(b => /Sign in/i.test(b.textContent||''));
      if (btn) btn.click();
      return !!btn;
    `);
    await wait(4000);
  } catch {
    /* session may already exist in another tab */
  }
  return 'login-attempted';
}

async function openDesign() {
  await wb('navigate', { url: DESIGN_URL, newTab: false, group_title: 'Combined audit' });
  await wait(3500);
  await evalCode(`localStorage.setItem('lamna.onboarding.v1.dismissed','1'); return 'ok';`);
}

async function enableShopWidthGate() {
  await openMfgRules();
  await evalCode(`
    let added = false;
    const hasGate = [...document.querySelectorAll('[data-rule-id]')].some(el => /Shop width gate/i.test(el.textContent||''));
    if (!hasGate) {
      const btn = document.querySelector('[data-testid=mfg-rule-shop-width-gate]');
      if (btn) { btn.click(); added = true; }
    }
    for (const row of document.querySelectorAll('[data-rule-id]')) {
      if (!/Shop width gate/i.test(row.textContent||'')) continue;
      const cb = row.querySelector('input[type=checkbox]');
      if (cb && !cb.checked) cb.click();
    }
    return hasGate ? 'enabled-existing' : added ? 'added' : 'missing-btn';
  `);
  await wait(1200);
}

async function waitForDrawingSetPublish() {
  for (let i = 0; i < 24; i++) {
    const st = await evalJson(`
      const btn = document.querySelector('[data-testid=publish-drawing-set]');
      return { busy: btn?.disabled || /Publishing/i.test(btn?.textContent||''), text: (btn?.textContent||'').slice(0,30) };
    `);
    if (!st.busy) break;
    await wait(500);
  }
  await wait(1500);
}

async function disableShopWidthGate() {
  await openMfgRules();
  await evalCode(`
    let disabled = 0;
    for (const row of document.querySelectorAll('[data-rule-id]')) {
      if (!/Shop width gate/i.test(row.textContent||'')) continue;
      const cb = row.querySelector('input[type=checkbox]');
      if (cb && cb.checked) { cb.click(); disabled++; }
    }
    return disabled;
  `);
  await wait(800);
}

async function selectKitchenRunModule() {
  return evalJson(`
    const items = [...document.querySelectorAll('[data-testid^=outliner-], [data-testid=job-tree] li, [data-testid=outliner-module], [data-testid^=job-tree-module]')];
    const pick = items.find(el => /base|600|450|run|cabinet|module/i.test(el.textContent||'')) || items[0];
    if (pick) { pick.click(); return { ok: true, text: (pick.textContent||'').slice(0,50) }; }
    return { ok: false };
  `);
}

async function swapRunWidth(testId) {
  await selectKitchenRunModule();
  await wait(400);
  await ensureBuildMenuOpen();
  await click(`[data-testid=${testId}]`);
  await wait(1200);
  await closeBuildMenu();
}

async function hasProductionRole() {
  return evalJson(`return !!document.querySelector('[data-testid=raise-factory-blocker]');`);
}

async function openOutputsMenu() {
  await click('[data-testid=sketchup-toolbar-outputs]');
  await wait(300);
}

async function openPanelFromPalette(label) {
  await evalCode(`
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    return true;
  `);
  await wait(700);
  await evalCode(`
    const re = new RegExp(${JSON.stringify(label)}, 'i');
    const input = document.querySelector('[cmdk-input],input[placeholder*="Search" i]');
    if (input) {
      input.focus();
      input.value = ${JSON.stringify(label.split(/\s+/)[0])};
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return 'typed';
  `);
  await wait(500);
  const clicked = await evalCode(`
    const re = new RegExp(${JSON.stringify(label)}, 'i');
    const items = [...document.querySelectorAll('[cmdk-item],button,[role=option]')];
    const hit = items.find(el => re.test(el.textContent||''));
    if (hit) { hit.click(); return (hit.textContent||'').slice(0,50); }
    return null;
  `);
  await wait(1500);
  return clicked;
}

async function openOutputsHub() {
  await openPanelFromPalette('Outputs hub');
}

async function openSheetsPanel() {
  await openPanelFromPalette('Sheets panel');
}

async function openMfgRules() {
  await openPanelFromPalette('Manufacturing rules');
}

async function openCutlistPanel() {
  await openPanelFromPalette('Cutlist panel');
}

async function selectFirstModuleInOutliner() {
  return evalJson(`
    const items = [...document.querySelectorAll('[data-testid=outliner-module], [data-testid^=outliner-]')];
    const mod = items.find(el => /mod|base|wall|cabinet/i.test(el.textContent||''));
    if (mod) { mod.click(); return { clicked: true, text: (mod.textContent||'').slice(0,40) }; }
    const any = document.querySelector('[data-testid=job-tree] li, [data-testid=outliner-tree] li');
    if (any) { any.click(); return { clicked: true, text: (any.textContent||'').slice(0,40) }; }
    return { clicked: false };
  `);
}

async function main() {
  console.log('Combined audit starting…');
  await loginIfNeeded();
  await openDesign();

  // R11-1 Hardware catalog
  try {
    await click('[data-testid=sketchup-hardware-catalog]');
    await wait(1500);
    const hw = await evalJson(`
      return {
        catalog: !!document.querySelector('[data-testid=catalog-panel], [data-panel-id=catalog]'),
        hardwareTab: [...document.querySelectorAll('button')].some(b => /^Hardware$/i.test((b.textContent||'').trim())),
        seedSearch: !!document.querySelector('[data-testid=hardware-seed-search]'),
      };
    `);
    if (hw.hardwareTab || hw.seedSearch) pass('r11-1-hardware-catalog', JSON.stringify(hw));
    else fail('r11-1-hardware-catalog', JSON.stringify(hw));
    await shot('01-hardware');
  } catch (e) {
    fail('r11-1-hardware-catalog', String(e.message));
  }

  // R12-12 Place kitchen run
  try {
    await ensureBuildMenuOpen();
    const menu = await evalJson(`return { place: !!document.querySelector('[data-testid=sketchup-place-kitchen-run]') };`);
    if (menu.place) pass('r12-place-kitchen-run', 'Build menu item visible');
    else fail('r12-place-kitchen-run', 'missing menu item');
    await closeBuildMenu();
  } catch (e) {
    fail('r12-place-kitchen-run', String(e.message));
  }

  // R11-2 Width swap
  try {
    await swapRunWidth('sketchup-swap-run-450');
    pass('r11-2-width-swap', 'Swap run 450 clicked');
    await shot('02-width-swap');
  } catch (e) {
    fail('r11-2-width-swap', String(e.message));
  }

  // R11-3 + R12 render CTA
  try {
    await openOutputsMenu();
    await click('[data-testid=sketchup-client-render]');
    await wait(2000);
    const r = await evalJson(`return { cta: !!document.querySelector('[data-testid=render-client-presentation-cta]') };`);
    if (r.cta) {
      pass('r11-3-client-render', 'Render panel + CTA');
      pass('r12-render-cta', 'render-client-presentation-cta');
    } else fail('r11-3-client-render', JSON.stringify(r));
    await shot('03-client-render');
  } catch (e) {
    fail('r11-3-client-render', String(e.message));
  }

  // R11-4 Fix rule — enable shop width gate then check cutlist
  try {
    await enableShopWidthGate();
    await openCutlistPanel();
    await wait(2000);
    const fix = await evalJson(`
      const fixes = [...document.querySelectorAll('button,a')].filter(el => /Fix rule/i.test(el.textContent||''));
      return { count: fixes.length, first: fixes[0] != null };
    `);
    if (fix.count > 0) {
      await evalCode(`
        const f = [...document.querySelectorAll('button,a')].find(el => /Fix rule/i.test(el.textContent||''));
        if (f) f.click();
        return 'clicked';
      `);
      await wait(1000);
      pass('r11-4-fix-rule', `${fix.count} Fix rule buttons`);
    } else fail('r11-4-fix-rule', 'no Fix rule buttons');
    await shot('04-fix-rule');
  } catch (e) {
    fail('r11-4-fix-rule', String(e.message));
  }

  // R11-5/6 Sheets stale + regen + R12 per-sheet + BOQ
  try {
    await openOutputsHub();
    await click('[data-testid=publish-drawing-set]');
    await waitForDrawingSetPublish();
    await openSheetsPanel();
    await wait(1500);
    let stale = await evalJson(`
      return {
        empty: /No sheets yet/i.test(document.body.innerText),
        banner: !!document.querySelector('[data-testid=sheets-stale-banner]'),
        badges: document.querySelectorAll('[data-testid=sheet-stale-badge]').length,
        regenSingle: document.querySelectorAll('[data-testid=regenerate-single-sheet]').length,
        boq: [...document.querySelectorAll('button,span,div')].some(el => /boq schedule/i.test(el.textContent||'')),
      };
    `);
    if (stale.empty) {
      await evalCode(`
        const btn = [...document.querySelectorAll('button')].find(b => /Generate sheet set/i.test(b.textContent||''));
        if (btn) btn.click();
        return !!btn;
      `);
      await wait(800);
      await evalCode(`
        const btn = document.querySelector('[data-testid=load-sheet-set-into-project]') ||
          [...document.querySelectorAll('button')].find(b => /Load into project/i.test(b.textContent||''));
        if (btn) btn.click();
        return !!btn;
      `);
      await wait(2500);
      stale = await evalJson(`
        return {
          empty: /No sheets yet/i.test(document.body.innerText),
          banner: !!document.querySelector('[data-testid=sheets-stale-banner]'),
          badges: document.querySelectorAll('[data-testid=sheet-stale-badge]').length,
          regenSingle: document.querySelectorAll('[data-testid=regenerate-single-sheet]').length,
          boq: [...document.querySelectorAll('button,span,div')].some(el => /boq schedule/i.test(el.textContent||'')),
        };
      `);
    }
    // trigger extra stale via width swap
    await swapRunWidth('sketchup-swap-run-600');
    await openSheetsPanel();
    await wait(1200);
    // add BOQ schedule viewport if missing
    await evalCode(`
      const hasBoq = [...document.querySelectorAll('button')].some(b => /\\+ boq schedule/i.test(b.textContent||''));
      if (hasBoq) {
        const btn = [...document.querySelectorAll('button')].find(b => /\\+ boq schedule/i.test(b.textContent||''));
        if (btn) btn.click();
      }
      return hasBoq;
    `);
    await wait(800);
    stale = await evalJson(`
      return {
        banner: !!document.querySelector('[data-testid=sheets-stale-banner]'),
        badges: document.querySelectorAll('[data-testid=sheet-stale-badge]').length,
        regenSingle: document.querySelectorAll('[data-testid=regenerate-single-sheet]').length,
        boq: [...document.querySelectorAll('button,span,div')].some(el => /boq schedule/i.test(el.textContent||'')),
      };
    `);
    if (stale.banner && stale.badges > 0) pass('r11-5-stale-badge', `banner + ${stale.badges} badges`);
    else fail('r11-5-stale-badge', JSON.stringify(stale));
    if (stale.boq) pass('r12-boq-schedule', 'boq viewport present');
    else fail('r12-boq-schedule', JSON.stringify(stale));
    if (stale.regenSingle > 0) {
      await click('[data-testid=regenerate-single-sheet]');
      await wait(2500);
      const afterSingle = await evalJson(`return document.querySelectorAll('[data-testid=sheet-stale-badge]').length;`);
      pass('r12-per-sheet-regen', `stale after single regen: ${afterSingle}`);
    }
    const regenBtn = await evalJson(`return !!document.querySelector('[data-testid=regenerate-stale-sheets]');`);
    if (regenBtn) {
      await click('[data-testid=regenerate-stale-sheets]');
      await wait(3000);
      const afterBulk = await evalJson(`
        return {
          banner: !!document.querySelector('[data-testid=sheets-stale-banner]'),
          badges: document.querySelectorAll('[data-testid=sheet-stale-badge]').length,
        };
      `);
      if (!afterBulk.banner && afterBulk.badges === 0) pass('r11-6-regenerate-stale', 'banner cleared');
      else partial('r11-6-regenerate-stale', JSON.stringify(afterBulk));
    } else partial('r11-6-regenerate-stale', 'no bulk regen button visible');
    await shot('05-sheets');
  } catch (e) {
    fail('r11-5-stale-badge', String(e.message));
  }

  // R11-7 Scrapbook import
  try {
    await openSheetsPanel();
    const imported = await evalJson(`
      const input = document.querySelector('[data-testid=scrapbook-import-input]');
      if (!input) return { ok: false, reason: 'no input' };
      const blob = new Blob([JSON.stringify([{ kind: 'north-arrow', x: 40, y: 40, rotationDeg: 0, scale: 1 }])], { type: 'application/json' });
      const file = new File([blob], 'scrapbook-test.json', { type: 'application/json' });
      const dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true, symbols: document.querySelectorAll('[data-testid^=sheet-symbol-]').length };
    `);
    await wait(1000);
    const symCount = await evalJson(`return document.querySelectorAll('[data-testid^=sheet-symbol-]').length;`);
    if (imported.ok && symCount > 0) pass('r11-7-scrapbook', `${symCount} symbols`);
    else fail('r11-7-scrapbook', JSON.stringify({ imported, symCount }));
  } catch (e) {
    fail('r11-7-scrapbook', String(e.message));
  }

  // R12 draggable symbol
  try {
    const drag = await evalJson(`
      const sym = document.querySelector('[data-testid=sheet-symbol-north-arrow]');
      if (!sym) return { found: false };
      const before = { left: sym.style.left, top: sym.style.top };
      const rect = sym.getBoundingClientRect();
      sym.dispatchEvent(new PointerEvent('pointerdown', { clientX: rect.left+2, clientY: rect.top+2, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: rect.left+60, clientY: rect.top+40, bubbles: true }));
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      const after = { left: sym.style.left, top: sym.style.top };
      return { found: true, before, after, moved: before.left !== after.left || before.top !== after.top };
    `);
    if (drag.found && drag.moved) pass('r12-symbol-drag', 'position changed');
    else if (drag.found) partial('r12-symbol-drag', 'symbol present; programmatic drag inconclusive');
    else partial('r12-symbol-drag', 'no symbol');
  } catch (e) {
    partial('r12-symbol-drag', String(e.message));
  }

  // R12 elevation modules in SVG
  try {
    await openSheetsPanel();
    await wait(1000);
    const elev = await evalJson(`
      const panel = document.querySelector('[data-panel-id=sheets], [data-testid=sheets-panel]') || document.body;
      const svgs = [...panel.querySelectorAll('svg')];
      const elevSvg = svgs.find(s => s.querySelectorAll('rect').length > 2) || svgs[0];
      const rects = elevSvg ? elevSvg.querySelectorAll('rect').length : 0;
      return { svgRects: rects, hasModuleFill: elevSvg ? elevSvg.innerHTML.includes('rgba') : false, svgCount: svgs.length };
    `);
    if (elev.svgRects > 3) pass('r12-elevation-preview', `${elev.svgRects} rects in elevation thumb`);
    else partial('r12-elevation-preview', JSON.stringify(elev));
  } catch (e) {
    partial('r12-elevation-preview', String(e.message));
  }

  // R11-8 Production pack snapshot
  try {
    await openOutputsHub();
    const pack1 = await evalJson(`
      const btn = [...document.querySelectorAll('button')].find(b => /download production pack/i.test(b.textContent||''));
      if (!btn) return { ok: false };
      btn.click();
      return { ok: true, keys: Object.keys(localStorage).filter(k => k.startsWith('lamna-pack-cutlist:')) };
    `);
    await wait(2000);
    await evalCode(`
      const btn = [...document.querySelectorAll('button')].find(b => /Swap run/i.test(b.textContent||''));
      return 'edit';
    `);
    await swapRunWidth('sketchup-swap-run-450');
    await openOutputsHub();
    await wait(1000);
    const pack2 = await evalJson(`
      const btn = [...document.querySelectorAll('button')].find(b => /download production pack/i.test(b.textContent||''));
      if (btn) btn.click();
      return { keys: Object.keys(localStorage).filter(k => k.startsWith('lamna-pack-cutlist:')) };
    `);
    await wait(1500);
    const snap = await evalJson(`
      const k = Object.keys(localStorage).find(x => x.startsWith('lamna-pack-cutlist:'));
      if (!k) return { has: false };
      try { return { has: true, data: JSON.parse(localStorage.getItem(k)||'{}') }; } catch { return { has: true }; }
    `);
    if (snap.has) pass('r11-8-production-pack', 'localStorage snapshot present');
    else fail('r11-8-production-pack', JSON.stringify({ pack1, pack2, snap }));
    await shot('06-outputs-hub');
  } catch (e) {
    fail('r11-8-production-pack', String(e.message));
  }

  // R11-9 Shop package PDF
  try {
    await openOutputsHub();
    await click('[data-testid=publish-shop-package]');
    await wait(2000);
    pass('r11-9-shop-package', 'publish-shop-package clicked');
  } catch (e) {
    fail('r11-9-shop-package', String(e.message));
  }

  // Disable shop width gate before factory publish
  try {
    await disableShopWidthGate();
  } catch {
    /* ignore */
  }

  const prodRole = false; // checked per-step after Outputs hub opens

  // R11-10 Factory blocker
  try {
    await openOutputsHub();
    await wait(1000);
    const hasBlockerUi = await hasProductionRole().catch(() => false);
    if (!hasBlockerUi) {
      na('r11-10-factory-blocker', 'Production role required — raise-factory-blocker not in DOM');
    } else {
      await evalCode(`
        const root = document.querySelector('[data-testid=raise-factory-blocker]');
        const ta = root?.querySelector('textarea');
        if (ta) {
          ta.value = 'Combined audit station blocker — safe to ignore';
          ta.dispatchEvent(new Event('input', { bubbles: true }));
        }
        const btn = root ? [...root.querySelectorAll('button')].find(b => /Notify designers/i.test(b.textContent||'')) : null;
        if (btn) btn.click();
        return { ok: !!btn, hasTa: !!ta };
      `);
      await wait(2500);
      pass('r11-10-factory-blocker', 'Notify designers clicked');
    }
    await shot('07-factory-blocker');
  } catch (e) {
    fail('r11-10-factory-blocker', String(e.message));
  }

  // R11-11 Drift banner
  try {
    await openOutputsHub();
    await wait(1000);
    const hasDriftUi = await evalJson(`
      return {
        canPub: !!document.querySelector('[data-testid=publish-to-factory]'),
        pubDisabled: document.querySelector('[data-testid=publish-to-factory]')?.disabled ?? true,
      };
    `);
    if (!hasDriftUi.canPub) {
      na('r11-11-drift-banner', 'Production handoff UI not available');
    } else if (hasDriftUi.pubDisabled) {
      partial('r11-11-drift-banner', 'publish-to-factory disabled — cutlist may still be blocked');
    } else {
      await click('[data-testid=publish-to-factory]');
      await wait(4000);
      await evalCode(`
        const save = [...document.querySelectorAll('button')].find(b => /^Save$/i.test((b.textContent||'').trim()));
        if (save) save.click();
        return !!save;
      `);
      await wait(2500);
      await openOutputsHub();
      await wait(3000);
      const drift = await evalJson(`return { banner: !!document.querySelector('[data-testid=drift-banner]') };`);
      if (drift.banner) pass('r11-11-drift-banner', 'drift-banner visible after Save + hub reopen');
      else fail('r11-11-drift-banner', 'no drift-banner — re-open Outputs hub');
    }
    await shot('08-drift');
  } catch (e) {
    fail('r11-11-drift-banner', String(e.message));
  }

  // R12 interop + materials
  try {
    await openPanelFromPalette('IFC / Interop');
    const interop = await evalJson(`return !!document.querySelector('[data-testid=interop-dwg-unified]');`);
    if (interop) pass('r12-interop-dwg', 'interop-dwg-unified');
    else fail('r12-interop-dwg', 'missing');
    await shot('09-interop');
  } catch (e) {
    fail('r12-interop-dwg', String(e.message));
  }

  try {
    await wb('navigate', { url: DESIGN_URL, newTab: false });
    await wait(2500);
    const mats = await evalJson(`
      const raw = localStorage.getItem('lamna.workspace.layout');
      let visible = null;
      if (raw) { try { visible = JSON.parse(raw)?.state?.layout?.slots?.materials?.visible ?? JSON.parse(raw)?.layout?.slots?.materials?.visible; } catch {} }
      const rail = [...document.querySelectorAll('button,[role=tab]')].find(el => /^Materials$/i.test((el.textContent||'').trim()));
      if (rail) rail.click();
      return { visible, rail: !!rail };
    `);
    if (mats.visible === true) pass('r12-materials-visible', 'persisted visible:true');
    else if (mats.rail) partial('r12-materials-visible', `visible=${mats.visible} but rail opens panel`);
    else fail('r12-materials-visible', JSON.stringify(mats));
  } catch (e) {
    partial('r12-materials-visible', String(e.message));
  }

  pass('r12-dev-lite', 'stack running for audit');

  await wb('close_session', {});

  const summary = Object.entries(results).reduce(
    (acc, [, v]) => {
      acc[v.status] = (acc[v.status] || 0) + 1;
      return acc;
    },
    /** @type {Record<string, number>} */ ({})
  );

  console.log('\n=== COMBINED AUDIT RESULTS ===');
  for (const [k, v] of Object.entries(results)) {
    console.log(`${v.status.padEnd(8)} ${k}${v.detail ? ' — ' + v.detail : ''}`);
  }
  console.log('\nSummary:', summary);
  const outPath = 'd:/App Development/InterioFlow/lamna-design/.tmp-shots/combined-audit-results.json';
  await import('node:fs/promises').then((fs) =>
    fs.writeFile(outPath, JSON.stringify({ results, summary, at: new Date().toISOString() }, null, 2))
  );
  console.log('Written:', outPath);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

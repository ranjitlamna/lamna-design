import fs from 'node:fs';
import path from 'node:path';
import { t } from './content-loader.mjs';

const BRAND = '#131f33';
const ACCENT = '#ffbd59';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fontFaces(root) {
  const fonts = path.join(root, 'assets/fonts');
  const entries = [
    ['Noto Sans', 'NotoSans-Regular.ttf', 400],
    ['Noto Sans', 'NotoSans-Bold.ttf', 700],
    ['Noto Sans Devanagari', 'NotoSansDevanagari-Regular.ttf', 400],
    ['Noto Sans Devanagari', 'NotoSansDevanagari-Bold.ttf', 700],
    ['Noto Sans Kannada', 'NotoSansKannada-Regular.ttf', 400],
    ['Noto Sans Kannada', 'NotoSansKannada-Bold.ttf', 700],
    ['Noto Sans Oriya', 'NotoSansOriya-Regular.ttf', 400],
    ['Noto Sans Oriya', 'NotoSansOriya-Bold.ttf', 700],
  ];
  return entries
    .map(([family, file, weight]) => {
      const data = fs.readFileSync(path.join(fonts, file)).toString('base64');
      return `@font-face{font-family:'${family}';src:url(data:font/ttf;base64,${data}) format('truetype');font-weight:${weight};font-style:normal;}`;
    })
    .join('\n');
}

function fontStack(lang) {
  const base = "'Noto Sans', sans-serif";
  if (lang === 'hi') return `'Noto Sans Devanagari', ${base}`;
  if (lang === 'kn') return `'Noto Sans Kannada', ${base}`;
  if (lang === 'or') return `'Noto Sans Oriya', ${base}`;
  return base;
}

function imgSrc(root, rel) {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) return '';
  const ext = path.extname(abs).slice(1).toLowerCase();
  const mime = ext === 'svg' ? 'image/svg+xml' : ext === 'png' ? 'image/png' : 'image/jpeg';
  return `data:${mime};base64,${fs.readFileSync(abs).toString('base64')}`;
}

function checklist(items) {
  if (!items?.length) return '<p class="muted">—</p>';
  return `<ul class="checklist">${items.map((i) => `<li><span class="box"></span>${esc(i)}</li>`).join('')}</ul>`;
}

function numbered(items) {
  if (!items?.length) return '<p class="muted">—</p>';
  return `<ol>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ol>`;
}

function bullets(items, cls = '') {
  if (!items?.length) return '<p class="muted">—</p>';
  return `<ul class="${cls}">${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
}

function photoBlock(root, photo, callouts, caption) {
  const src = imgSrc(root, photo.path);
  if (!src) return `<div class="photo missing">${esc(caption ?? 'Photo placeholder')}</div>`;
  const markers = (callouts ?? [])
    .map(
      (c, i) =>
        `<div class="callout" style="left:${c.x}%;top:${c.y}%"><span>${i + 1}</span><div class="callout-label">${esc(c.label)}</div></div>`
    )
    .join('');
  return `<figure class="photo"><div class="photo-wrap">${markers}<img src="${src}" alt="${esc(caption)}"/></div>${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}</figure>`;
}

function troubleshootingTable(rows, labels) {
  if (!rows?.length) return '';
  return `<table class="data"><thead><tr><th>${esc(labels.symptom)}</th><th>${esc(labels.cause)}</th><th>${esc(labels.action)}</th></tr></thead><tbody>${rows
    .map((r) => `<tr><td>${esc(r.symptom)}</td><td>${esc(r.cause)}</td><td>${esc(r.action)}</td></tr>`)
    .join('')}</tbody></table>`;
}

function dosDonts(good, bad, labels) {
  return `<div class="dos-donts"><div class="do"><h4>${esc(labels.do)}</h4>${bullets(good, 'tick')}</div><div class="dont"><h4>${esc(labels.dont)}</h4>${bullets(bad, 'cross')}</div></div>`;
}

function specsTable(specs, lang) {
  const entries = Object.entries(specs ?? {});
  if (!entries.length) return '';
  return `<table class="specs">${entries.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(typeof v === 'object' ? t(v, lang) : v)}</td></tr>`).join('')}</table>`;
}

function renderProcessFlowSvg(steps) {
  const items = (steps ?? []).slice(0, 8);
  const nodes = items
    .map(
      (label, i) =>
        `<g transform="translate(${40 + (i % 4) * 130},${40 + Math.floor(i / 4) * 90})"><rect width="110" height="44" rx="6" fill="#f8fafc" stroke="${ACCENT}" stroke-width="2"/><text x="55" y="26" text-anchor="middle" font-size="9" fill="${BRAND}">${esc(label).slice(0, 28)}</text></g>`
    )
    .join('');
  return `<svg class="flow-svg" viewBox="0 0 560 220" xmlns="http://www.w3.org/2000/svg">${nodes}</svg>`;
}

function signoffBlock(labels) {
  return `<div class="signoff"><div class="field"><label>${esc(labels.operator)}</label><div class="line"></div></div><div class="field"><label>${esc(labels.date)}</label><div class="line"></div></div><div class="field"><label>${esc(labels.supervisor)}</label><div class="line"></div></div><div class="field"><label>${esc(labels.shift)}</label><div class="line"></div></div></div>`;
}

function baseCss(lang, root) {
  return `
${fontFaces(root)}
:root{--brand:${BRAND};--accent:${ACCENT};--text:#1e293b;--muted:#64748b;--border:#cbd5e1;--good:#15803d;--bad:#b91c1c;}
*{box-sizing:border-box;}
body{font-family:${fontStack(lang)};font-size:10.5pt;line-height:1.45;color:var(--text);margin:0;}
h1{font-size:22pt;color:var(--brand);margin:0 0 8px;}
h2{font-size:14pt;color:var(--brand);border-bottom:2px solid var(--accent);padding-bottom:4px;margin:18px 0 10px;page-break-after:avoid;}
h3{font-size:11pt;margin:12px 0 6px;page-break-after:avoid;}
h4{font-size:10pt;margin:8px 0 4px;}
p{margin:0 0 8px;}
.muted{color:var(--muted);}
.page{page-break-after:always;padding:0;}
.page:last-child{page-break-after:auto;}
.cover{display:flex;flex-direction:column;justify-content:center;align-items:center;min-height:250mm;text-align:center;padding:20mm;}
.cover img.logo{max-width:280px;margin-bottom:24px;}
.cover .badge{display:inline-block;background:var(--accent);color:var(--brand);font-weight:700;padding:6px 16px;border-radius:4px;margin:8px 0;}
.cover .meta{color:var(--muted);margin-top:24px;font-size:10pt;}
.section{padding:0 2mm;}
.toc ol{padding-left:18px;}
.toc li{margin:4px 0;}
.photo{margin:10px 0 14px;}
.photo-wrap{position:relative;border:1px solid var(--border);border-radius:6px;overflow:hidden;background:#f1f5f9;}
.photo img{width:100%;display:block;max-height:220px;object-fit:cover;}
.photo.missing{height:120px;display:flex;align-items:center;justify-content:center;background:#f1f5f9;border:1px dashed var(--border);color:var(--muted);}
.callout{position:absolute;transform:translate(-50%,-50%);}
.callout span{display:flex;width:22px;height:22px;border-radius:50%;background:var(--accent);color:var(--brand);font-weight:700;font-size:10px;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.25);}
.callout-label{position:absolute;left:26px;top:-4px;background:#fff;border:1px solid var(--border);padding:2px 6px;border-radius:4px;font-size:8pt;white-space:nowrap;max-width:180px;}
figcaption{font-size:9pt;color:var(--muted);margin-top:4px;text-align:center;}
table{width:100%;border-collapse:collapse;margin:8px 0 12px;font-size:9.5pt;}
th,td{border:1px solid var(--border);padding:5px 7px;text-align:left;vertical-align:top;}
th{background:#f8fafc;font-weight:700;}
table.specs th{width:38%;}
ul.checklist{list-style:none;padding:0;margin:0;}
ul.checklist li{display:flex;gap:8px;margin:5px 0;align-items:flex-start;}
.box{width:12px;height:12px;border:1.5px solid var(--brand);flex-shrink:0;margin-top:3px;}
ul.tick li{list-style:none;margin:4px 0;padding-left:18px;position:relative;}
ul.tick li::before{content:"✓";position:absolute;left:0;color:var(--good);font-weight:700;}
ul.cross li{list-style:none;margin:4px 0;padding-left:18px;position:relative;}
ul.cross li::before{content:"✗";position:absolute;left:0;color:var(--bad);font-weight:700;}
.dos-donts{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:8px 0;}
.dos-donts .do,.dos-donts .dont{border:1px solid var(--border);border-radius:6px;padding:8px;}
.signoff{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:16px;}
.signoff .line{border-bottom:1px solid var(--text);height:24px;margin-top:4px;}
.flow-svg{width:100%;max-height:180px;}
.form-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;}
.form-field label{font-size:8.5pt;color:var(--muted);display:block;}
.form-field .line{border-bottom:1px solid var(--text);height:22px;margin-top:2px;}
.laminate-header{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid var(--accent);padding-bottom:6px;margin-bottom:8px;}
.laminate-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;}
.laminate-photo img{width:100%;max-height:140px;object-fit:cover;border:1px solid var(--border);border-radius:4px;}
@page{size:A4;margin:15mm;}
@media print{.page{page-break-after:always;}}
`;
}

function renderUnitSection(root, unit, lang, labels, content) {
  const s = unit.sections;
  const photos = (unit.photos ?? []).map((p) =>
    photoBlock(root, p, p.callouts?.map((c) => ({ ...c, label: t(c.label, lang) })), t(p.caption, lang))
  );

  return `
<div class="page section unit-${unit.id}">
  <h1>${esc(t(unit.title, lang))}</h1>
  <p>${esc(t(s.purpose, lang))}</p>
  ${photos.join('')}
  <h2>${esc(labels.specs)}</h2>
  ${specsTable(unit.specs, lang)}
  <h2>${esc(labels.ppe)}</h2>
  ${bullets(t(s.ppe, lang))}
  <h2>${esc(labels.safetyZones)}</h2>
  ${bullets(t(s.safetyZones, lang))}
</div>
<div class="page section unit-${unit.id}">
  <h2>${esc(labels.startup)}</h2>
  ${checklist(t(s.startupChecklist, lang))}
  <h2>${esc(labels.shutdown)}</h2>
  ${checklist(t(s.shutdownChecklist, lang))}
  <h2>${esc(labels.dailyInspection)}</h2>
  ${checklist(t(s.dailyInspection, lang))}
  <h2>${esc(labels.operation)}</h2>
  ${numbered(t(s.operationSteps, lang))}
</div>
<div class="page section unit-${unit.id}">
  <h2>${esc(labels.commonMistakes)}</h2>
  ${dosDonts(t(s.correctPractice, lang), t(s.commonMistakes, lang), labels)}
  <h2>${esc(labels.quality)}</h2>
  ${bullets(t(s.qualityCheckpoints, lang))}
  <h2>${esc(labels.troubleshooting)}</h2>
  ${troubleshootingTable(
    t(s.troubleshooting, lang),
    { symptom: labels.symptom, cause: labels.cause, action: labels.action }
  )}
  <h2>${esc(labels.signoff)}</h2>
  ${signoffBlock(labels)}
</div>
<div class="page section unit-${unit.id}">
  <h2>${esc(t(content.shared['default-pm'].title, lang))}</h2>
  ${checklist(t(content.shared['default-pm'].items, lang))}
  <h2>${esc(labels.documentControl)}</h2>
  <p>${esc(t(content.shared['document-control'].note, lang))}</p>
  ${bullets(t(content.shared['document-control'].items, lang))}
</div>`;
}

export function renderHandbookHtml(root, content, lang) {
  const L = content.i18n[lang];
  const logo = imgSrc(root, 'assets/branding/lamna-plus-logo.svg');
  const rev = new Date().toISOString().slice(0, 10);
  const units = [...content.machines, ...content.areas];
  const labels = L.labels;

  const toc = units
    .map((u, i) => `<li>${i + 1}. ${esc(t(u.title, lang))}</li>`)
    .concat([
      `<li>${units.length + 1}. ${esc(L.toc.processFlow)}</li>`,
      `<li>${units.length + 2}. ${esc(L.toc.onboarding)}</li>`,
      `<li>${units.length + 3}. ${esc(L.toc.career)}</li>`,
      `<li>${units.length + 4}. ${esc(L.toc.hardwareGuide)}</li>`,
      `<li>${units.length + 5}. ${esc(L.toc.nesting)}</li>`,
      `<li>${units.length + 6}. ${esc(L.toc.safetyForm)}</li>`,
      `<li>${units.length + 7}. ${esc(L.toc.attendance)}</li>`,
    ])
    .join('');

  const onboarding = content.shared['onboarding-30-60-90'];
  const career = content.shared['career-matrix'];
  const dos = content.shared['factory-dos-donts'];
  const hardware = content.shared['hardware-guide'];

  const css = baseCss(lang, root);

  const body = `
<div class="page cover">
  ${logo ? `<img class="logo" src="${logo}" alt="Lamna Plus"/>` : ''}
  <h1>${esc(L.cover.title)}</h1>
  <div class="badge">${esc(L.cover.language)}</div>
  <p class="meta">${esc(L.cover.subtitle)}</p>
  <p class="meta">${esc(L.cover.revision)}: ${rev}</p>
  <p class="meta">${esc(L.cover.disclaimer)}</p>
</div>
<div class="page section toc">
  <h1>${esc(L.toc.title)}</h1>
  <ol>${toc}</ol>
</div>
${units.map((u) => renderUnitSection(root, u, lang, labels, content)).join('')}
<div class="page section">
  <h1>${esc(L.toc.processFlow)}</h1>
  <p>${esc(t(content.shared['process-flow'].intro, lang))}</p>
  ${renderProcessFlowSvg(t(content.shared['process-flow'].steps, lang))}
</div>
<div class="page section">
  <h1>${esc(L.toc.onboarding)}</h1>
  <p>${esc(t(onboarding.intro, lang))}</p>
  <h2>${esc(L.onboarding.day30)}</h2>
  ${bullets(t(onboarding.day30, lang))}
  <h2>${esc(L.onboarding.day60)}</h2>
  ${bullets(t(onboarding.day60, lang))}
  <h2>${esc(L.onboarding.day90)}</h2>
  ${bullets(t(onboarding.day90, lang))}
</div>
<div class="page section">
  <h1>${esc(L.toc.career)}</h1>
  <p>${esc(t(career.intro, lang))}</p>
  <table class="data"><thead><tr><th>${esc(labels.level)}</th><th>${esc(labels.role)}</th><th>${esc(labels.skills)}</th><th>${esc(labels.promotion)}</th></tr></thead><tbody>
  ${t(career.levels, lang)
    .map((r) => `<tr><td>${esc(r.level)}</td><td>${esc(r.role)}</td><td>${esc(r.skills)}</td><td>${esc(r.promotion)}</td></tr>`)
    .join('')}
  </tbody></table>
</div>
<div class="page section">
  <h1>${esc(L.toc.hardwareGuide)}</h1>
  <p>${esc(t(hardware.intro, lang))}</p>
  ${t(hardware.brands, lang)
    .map(
      (b) =>
        `<h3>${esc(b.name)}</h3><p>${esc(b.description)}</p><ul>${b.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`
    )
    .join('')}
</div>
<div class="page section">
  <h1>${esc(L.toc.nesting)}</h1>
  ${numbered(t(content.shared['nesting-labeling'].steps, lang))}
  <p class="muted">${esc(t(content.shared['nesting-labeling'].note, lang))}</p>
</div>
<div class="page section">
  <h1>${esc(L.toc.safetyForm)}</h1>
  ${renderFormFields(content.shared.forms.safetyIncident, lang, L)}
</div>
<div class="page section">
  <h1>${esc(L.toc.attendance)}</h1>
  ${renderFormFields(content.shared.forms.attendancePolicy, lang, L)}
  <h2>${esc(L.factoryDosDonts.title)}</h2>
  ${dosDonts(t(dos.dos, lang), t(dos.donts, lang), labels)}
</div>`;

  return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"/><title>${esc(L.cover.title)}</title><style>${css}</style></head><body>${body}</body></html>`;
}

function renderFormFields(form, lang, L) {
  return `<div class="form-grid">${t(form.fields, lang)
    .map((f) => `<div class="form-field"><label>${esc(f)}</label><div class="line"></div></div>`)
    .join('')}</div>`;
}

export function renderLaminateHtml(root, unit, lang, content) {
  const L = content.i18n[lang];
  const labels = L.labels;
  const s = unit.sections;
  const photo = unit.photos?.[0];
  const src = photo ? imgSrc(root, photo.path) : '';
  const css = baseCss(lang, root);

  return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"/><style>${css}
  body{padding:8mm;}
  </style></head><body>
  <div class="laminate-header"><div><h1 style="margin:0;font-size:16pt">${esc(t(unit.title, lang))}</h1><p class="muted" style="margin:4px 0 0">${esc(L.laminate.subtitle)}</p></div><strong>${esc(L.cover.brand)}</strong></div>
  <div class="laminate-grid">
    <div>${src ? `<div class="laminate-photo"><img src="${src}" alt=""/></div>` : ''}
      <h3>${esc(labels.ppe)}</h3>${bullets(t(s.ppe, lang).slice(0, 5))}
      <h3>${esc(labels.safetyZones)}</h3>${bullets(t(s.safetyZones, lang).slice(0, 4))}
    </div>
    <div>
      <h3>${esc(labels.startup)}</h3>${checklist(t(s.startupChecklist, lang).slice(0, 6))}
      <h3>${esc(labels.shutdown)}</h3>${checklist(t(s.shutdownChecklist, lang).slice(0, 4))}
      <h3>${esc(labels.emergency)}</h3>${bullets(t(s.emergency, lang))}
    </div>
  </div>
  <p class="muted" style="margin-top:8px;font-size:8pt">${esc(L.laminate.footer)}</p>
  </body></html>`;
}

export function renderFormHtml(root, formId, lang, content) {
  const L = content.i18n[lang];
  const form = content.shared.forms[formId];
  const css = baseCss(lang, root);

  return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"/><style>${css}body{padding:10mm;}</style></head><body>
  <h1>${esc(t(form.title, lang))}</h1>
  <p class="muted">${esc(t(form.description, lang))}</p>
  ${renderFormFields(form, lang, L)}
  ${form.checklist ? `<h2>${esc(L.forms.checklist)}</h2>${checklist(t(form.checklist, lang))}` : ''}
  <div class="signoff">${signoffBlock(L.labels)}</div>
  </body></html>`;
}

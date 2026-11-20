const WB = 'http://127.0.0.1:10086/command';
const SESSION = 'diag-audit';
const KEYA_ID = 'cmo82ozfh0001159co0yrd84t';

async function wb(action, args = {}) {
  const res = await fetch(WB, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, args, session: SESSION }),
  });
  const j = await res.json();
  if (!j.ok) throw new Error(JSON.stringify(j));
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

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

await wb('navigate', { url: 'http://localhost:5173/projects', newTab: true });
await wait(2500);
console.log('projects', await evalJson(`return { path: location.pathname };`));

const listRaw = await evalCode(`
  return fetch('/api/v1/designs?limit=20', { credentials: 'include' })
    .then(r => r.json())
    .then(j => JSON.stringify({ count: j.items?.length ?? 0, ids: (j.items||[]).slice(0,5).map(d => ({ id: d.id, name: d.name })) }));
`);
console.log('designs', JSON.parse(listRaw));

const keyaRaw = await evalCode(`
  return fetch('/api/v1/designs/${KEYA_ID}', { credentials: 'include' })
    .then(async r => JSON.stringify({ status: r.status, body: (await r.text()).slice(0, 300) }));
`);
console.log('keya', JSON.parse(keyaRaw));

const firstId = JSON.parse(listRaw).ids?.[0]?.id;
if (firstId) {
  await wb('navigate', { url: `http://localhost:5173/design/${firstId}`, newTab: false });
  await wait(8000);
  console.log(
    'first design',
    await evalJson(`
      return {
        id: ${JSON.stringify(firstId)},
        text: document.body.innerText.slice(0, 400),
        hasBuild: !!document.querySelector('[data-testid=sketchup-toolbar-build]'),
      };
    `)
  );
}

await wb('close_session', {});

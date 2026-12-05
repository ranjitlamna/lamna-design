import { useState } from 'react';
import type { CatalogAccessoryRef } from '@lamna/types';
import { hafeleBrazilRunnerDepth, isWideSensys, moduleFittingPlacements, runnerArticle, runnerUsesMirroredPreview, type PanelSolid, sensysArticle, sensysCrossPlate, supplierHingeArticle } from '@lamna/parametric';

const sharedDrillPattern = '/hardware/hettich-9071205';

function CupSetout() {
  const [setback, setSetback] = useState('');
  const cupCentre = Number(setback) + 17.5;
  return <div>
    <label>Cup edge setback C (mm)
      <select className="ws-input" aria-label="Cup edge setback C (mm)" value={setback} onChange={e => setSetback(e.target.value)}>
        <option value="">Choose from plate sheet</option>
        {[3, 4, 4.5, 5, 6, 7].map(c => <option key={c}>{c}</option>)}
      </select>
    </label>
    {setback && <p aria-live="polite">From the hinged door edge, mark the cup centre at {cupCentre} mm
      and the two screw centres at {cupCentre + 5.5} mm. Along the edge, mark the screws 26 mm either side of the hinge centreline.</p>}
  </div>;
}

function SingleDoorWidth({ inset }: { inset: boolean }) {
  const [opening, setOpening] = useState('');
  const [hingeEdge, setHingeEdge] = useState('');
  const [oppositeEdge, setOppositeEdge] = useState('');
  const edge = inset ? 'reveal' : 'overlay';
  const widths = [opening, hingeEdge, oppositeEdge].map(Number);
  const width = Number(opening) + (inset ? -1 : 1) * (Number(hingeEdge) + Number(oppositeEdge));
  const valid = opening !== '' && hingeEdge !== '' && oppositeEdge !== '' && Number(opening) > 0 &&
    widths.every(v => Number.isFinite(v) && v >= 0) && width > 0;
  return <details>
    <summary>Calculate finished single-door width</summary>
    <p>Use the clear opening spanned by one door with the same fitting application at both edges. Allow for edge tape in the cutlist.</p>
    <label>Clear opening (mm)<input className="ws-input" type="number" min="0" step="any" value={opening} onChange={e => setOpening(e.target.value)} /></label>
    <label>Hinge-side {edge} (mm)<input className="ws-input" type="number" min="0" step="any" value={hingeEdge} onChange={e => setHingeEdge(e.target.value)} /></label>
    <label>Opposite {edge} (mm)<input className="ws-input" type="number" min="0" step="any" value={oppositeEdge} onChange={e => setOppositeEdge(e.target.value)} /></label>
    {valid && <p aria-live="polite">Finished door width: {Number(width.toFixed(3))} mm</p>}
  </details>;
}

export function ManufacturerFitting({ sku, brand, catalogItemId }: {
  sku?: string | null;
  brand?: string | null;
  catalogItemId?: string;
}) {
  const article = sensysArticle({sku, brand, catalogItemId});
  const runner = runnerArticle({sku, brand, catalogItemId});
  if (runner) return <RunnerDetails runner={runner} />;
  const plate = sensysCrossPlate({ sku, brand, catalogItemId });
  const wideAngleSku = article && isWideSensys(article.sku) ? article.sku : undefined;
  if (wideAngleSku) return <details className="mt-1 text-xs">
    <summary>Manufacturer fitting details</summary>
    <p>Hettich {wideAngleSku} · Sensys 8657i · 165° · TH 52 × 5.5 mm screw-on pattern.</p>
    <p>Ø35 mm cup, 11.6 mm cup depth, and 15–32 mm door thickness. Use the selected plate’s installation drawing to confirm the setout before machining.</p>
    <a href={`/hardware/hettich-${wideAngleSku}/${wideAngleSku}-drawings.zip`} download>
      Download Hettich {wideAngleSku} mounting drawings and CAD
    </a>
    <div><a href={`/hardware/hettich-${wideAngleSku}/hinge.glb`} download>Download Hettich {wideAngleSku} 3D model</a></div>
  </details>;
  if (plate) {
    return <details className="mt-1 text-xs">
      <summary>Manufacturer fitting details</summary>
      <p>Hettich {plate.sku} · cross mounting plate D{plate.height}. Hole line 37 mm from the front edge, fixing holes 32 mm apart.</p>
      <p>Specify the plate height for the hinge and overlay before drilling.</p>
      <a href={`https://shop.hettich.com/in_EN/p/${plate.sku}`} target="_blank" rel="noreferrer">Hettich article and CAD downloads</a>
      <div><a href={`/hardware/hettich-${plate.sku}/${plate.sku}-drawings.zip`} download>Download Hettich {plate.sku} mounting drawings and CAD</a></div>
      {plate.sku === '9071575' && <>
        <div><a href="/hardware/hettich-9071575/9071575_3D.dxf" download>Download Hettich 9071575 3D DXF</a></div>
      </>}
      <div><a href={`/hardware/hettich-${plate.sku}/plate.glb`} download>Download Hettich {plate.sku} preview mesh</a></div>
    </details>;
  }
  const cornerSku = catalogItemId?.startsWith('built-in:lemans-') ? catalogItemId.slice('built-in:lemans-'.length) : sku;
  if (cornerSku === '541.32.450' || cornerSku === '541.32.451') return <details className="mt-1 text-xs">
    <summary>Manufacturer fitting details</summary>
    <p>LeMans II 50 · {cornerSku === '541.32.450' ? 'right' : 'left'} swing · Häfele US {cornerSku}</p>
    <p>Minimum clear opening 450 mm framed or 467 mm frameless. Minimum internal width 920 mm,
      depth 500 mm, and height 545 mm. Minimum door opening 85°.</p>
    <p>Confirm the hardware generation and its installation drawing before drilling.</p>
    <ul>
      <li><a href="https://kesseboehmer.canto.de/b/OVCKR" target="_blank" rel="noreferrer" className="underline">Mounting instructions for kits before Q4 2025</a></li>
      <li><a href="https://kesseboehmer.canto.de/b/I8BBP" target="_blank" rel="noreferrer" className="underline">Mounting instructions for kits from Q4 2025</a></li>
    </ul>
  </details>;
  const supplierHinge = supplierHingeArticle(catalogItemId, sku);
  if (supplierHinge) return <details className="mt-1 text-xs">
    <summary>Manufacturer fitting details</summary>
    <p>{supplierHinge.sku} · {supplierHinge.name}</p>
    {supplierHinge.reference && <p>{supplierHinge.reference}</p>}
    {supplierHinge.drillingReference && <p>{supplierHinge.drillingReference}</p>}
    <a href={supplierHinge.source} target="_blank" rel="noreferrer" className="underline">Manufacturer reference</a>
    {supplierHinge.drawing && <div><a href={supplierHinge.drawing} target="_blank" rel="noreferrer" className="underline">TH52 family drawing</a></div>}
    <p>Drilling requires a signed sheet for the selected article and mounting plate.</p>
  </details>;
  if (!article) return null;
  const articlePath = '/hardware/hettich-' + article.sku;
  return (
    <details className="mt-1 text-xs">
      <summary>Manufacturer fitting details</summary>
      <img src={articlePath + '/article.jpg'} width="144" height="144" alt={'Hettich ' + article.sku + ' nickel-plated ' + article.application + ' hinge'} />
      <p>Sensys 8645i · 110° · screw-on TH 52 · door thickness 15–24 mm.</p>
      <p>Door back: Ø35 mm cup bore, 12.9 mm drilling depth. The metal cup is 12.8 mm deep.
        Fixing centres are 52 mm apart, offset 5.5 mm farther from the hinge edge than the cup centre.</p>
      <p>Use the selected plate and overlay to determine cup setback. The plate requires its own drilling specification.</p>
      <p>{article.sku === '9071207' ? 'Inset plate distance D = C − 4 mm + reveal F.'
        : 'Plate distance D = C + ' + (article.sku === '9071205' ? '12.5' : '3') + ' mm − overlay A.'}</p>
      <CupSetout />
      <SingleDoorWidth inset={article.application === 'inset'} />
      <p>The cabinet preview uses the manufacturer’s 3D shape. Assign each hinge to a shutter in the module inspector to place its cup on the door back.</p>
      <a href={sharedDrillPattern + '/pattern.jpg'} target="_blank" rel="noreferrer" className="underline">Manufacturer drilling diagram</a>
      <div><a href={sharedDrillPattern + '/drilling-dxf.zip'} download className="underline">Download drilling DXF</a></div>
      <div><a href={articlePath + '/mounting-plate.pdf'} target="_blank" rel="noreferrer" className="underline">Mounting plate and overlay calculation</a></div>
      {article.sku === '9071205' && <div><a href={articlePath + '/minimum-reveal.pdf'} target="_blank" rel="noreferrer" className="underline">Minimum door reveal table</a></div>}
      <div><a href={articlePath + '/article-cad.zip'} download className="underline">Download exact 3D CAD and orthographic views</a></div>
      <a href={'https://shop.hettich.com/tw_EN/p/' + article.sku} target="_blank" rel="noreferrer" className="underline">Hettich article {article.sku}</a>
    </details>
  );
}

function RunnerDetails({runner}: {runner: NonNullable<ReturnType<typeof runnerArticle>>}) {
  const [opening, setOpening] = useState('');
  const alternateDepth = hafeleBrazilRunnerDepth(runner.sku);
  const sideMounted = 'telescopic' in runner;
  const widthLabel = sideMounted ? 'Outside drawer box width' : 'Inside drawer width';
  const load = 'loadKg' in runner && typeof runner.loadKg === 'number' ? runner.loadKg : runner.sku === '433.03.005' ? 25 : 30;
  return <details><summary>Manufacturer fitting details</summary>
    <p>{runner.brand} {runner.sku} · {runner.nominalLength} mm · {load} kg per pair</p>
    <p>Drawer side length {runner.drawerLength} mm. {'depthIsPlanningMinimum' in runner
      ? `Planning depth starts at ${runner.depth} mm. Check the installed depth on the fitting sheet.`
      : `Minimum clear cabinet depth ${runner.depth} mm.`}
      {' '}{widthLabel} = clear opening minus {runner.deduction} mm.
      {!sideMounted && ` Maximum side thickness ${runner.sideLimit} mm.`}</p>
    <label>Clear cabinet opening (mm)<input type="number" className="ws-input" value={opening} onChange={e => setOpening(e.target.value)} /></label>
    {Number(opening)>runner.deduction && <p>{widthLabel}: {Number((Number(opening)-runner.deduction).toFixed(3))} mm</p>}
    {runner.sheet && <a href={runner.sheet} target="_blank" rel="noreferrer">Manufacturer installation and drilling sheet</a>}
    {runner.brand === 'Hettich' && !sideMounted && <p>Include the matching left and right Quadro drawer catches.</p>}
    <div><a href={runner.source} target="_blank" rel="noreferrer">Source catalogue</a></div>
    {alternateDepth && <div>
      <p>Cabinet depth above follows the UK sheet. Häfele Brazil lists {alternateDepth} mm for this article.
        Confirm the installation sheet supplied with the fitting before cutting.</p>
      <a href="https://www.hafele.com.br/INTERSHOP/static/WFS/Haefele-HBR-Site/-/Haefele-HBR/pt_BR/opentext/assets/HBR/Compact_2024.pdf"
        target="_blank" rel="noreferrer">Häfele Brazil catalogue</a>
    </div>}
    {runnerUsesMirroredPreview(runner.sku) &&
      <p>Preview uses the left-hand manufacturer model and a mirrored right rail. Independently verified right-hand CAD is pending.</p>
    }
    {runner.brand === 'Blum' && <div>
      <a href="https://publications.blum.com/2026/catalogue/en/447/" target="_blank" rel="noreferrer">
        Blum TANDEM 560H planning and drawer assembly · DQD1XA
      </a>
      <p>Drawer assembly requires left and right T51.1700 locking devices.</p>
      <div><a href="https://d2.blum.com/services/BEC003/vab0038-ba-159_ba_dok_bau_%24sen_%24aof_%24v1.pdf" target="_blank" rel="noreferrer">
        Blum T65.1000.02 drilling template instructions
      </a></div>
      <div><a href="/hardware/blum-t51-1700/left.dxf" download>Download left locking device DXF</a></div>
      <div><a href="/hardware/blum-t51-1700/right.dxf" download>Download right locking device DXF</a></div>
    </div>}
    {!runner.cad && <p>Exact 3D model unavailable for this article.</p>}
    {runner.cad && <div><a href={runner.cad} download>{runner.cad.endsWith('.stp') ? 'Download manufacturer 3D STEP' : 'Download exact left runner 3D DXF'}</a></div>}
    {runner.brand === 'Blum' && !runnerUsesMirroredPreview(runner.sku) && runner.cad.endsWith('/left.dxf') && <div>
      <a href={runner.cad.replace(/left\.dxf$/, 'right.dxf')} download>Download exact right runner 3D DXF</a>
    </div>}
  </details>;
}

export function HingeDatumEditor({refItem, panels, onSave, allRefs}: {
  refItem: CatalogAccessoryRef; panels: PanelSolid[]; allRefs: CatalogAccessoryRef[];
  onSave: (mounts: NonNullable<CatalogAccessoryRef['hingeMounts']>) => void;
}) {
  const [leaf,setLeaf] = useState('');
  const [side,setSide] = useState<'left'|'right'>('left');
  const [height,setHeight] = useState('');
  const [setback,setSetback] = useState<3|4|4.5|5|6|7>(4);
  const article = sensysArticle({catalogItemId: refItem.catalogItemId, sku: refItem.hardwareSku, brand: refItem.hardwareVariant?.brand});
  if (!article) return null;
  const mounts = refItem.hingeMounts ?? [];
  const next = {frontKey:leaf,side,heightMm:Number(height),setbackMm:setback};
  const resolve = (mount: typeof next) => moduleFittingPlacements([{...refItem,qty:1,hingeMounts:[mount]}],panels)[0];
  const placement = resolve(next);
  const overlaps = placement && moduleFittingPlacements(allRefs,panels).some(p => p.frontKey===leaf && Math.hypot(p.cupX-placement.cupX,p.cupY-placement.cupY)<35);
  return <fieldset><legend>Shutter drilling datum</legend>
    {mounts.map((mount,i) => {const p = resolve(mount);return <div key={i}>
      {p ? p.panelId+' · '+mount.side+' · cup ('+p.cupX+', '+p.cupY+') mm · fixing centres ('+p.screwX+', '+(p.cupY-26)+') and ('+p.screwX+', '+(p.cupY+26)+')' : 'Shutter datum needs reassignment'}
      <button type="button" onClick={()=>onSave(mounts.filter((_,index)=>index!==i))}>Remove datum</button></div>})}
    <p>Door back. Coordinates from cabinet-left and bottom as seen from the front. {isWideSensys(article.sku)
      ? 'Ø35 mm cup. Bore depth comes from the approved hole table.'
      : 'Cup Ø35 × 12.9 mm deep.'} Fixing centres are layout marks.</p>
    <details><summary>Production hole datum</summary>For an approved hole table, use face B and datum <code>shutter-back-cup-centre-inward-up-mm</code>. The origin is the cup centre. Positive X goes inward from the hinged edge and positive Y goes up the installed shutter.</details>
    {mounts.length < (refItem.qty ?? 1) && <>
      <label>Shutter<select aria-label="Shutter" value={leaf} onChange={e=>setLeaf(e.target.value)}><option value="">Choose shutter</option>
        {panels.filter(p=>p.role==='shutter' && p.frontKey).map(p=><option key={p.id} value={p.frontKey}>{p.name} · {p.id}</option>)}</select></label>
      <label>Hinged edge<select aria-label="Hinged edge" value={side} onChange={e=>setSide(e.target.value as typeof side)}><option>left</option><option>right</option></select></label>
      <label>Setback (mm)<select value={setback} onChange={e=>setSetback(Number(e.target.value) as typeof setback)}>{[3,4,4.5,5,6,7].map(c=><option key={c}>{c}</option>)}</select></label>
      <label>Height from bottom (mm)<input type="number" value={height} onChange={e=>setHeight(e.target.value)} /></label>
      {overlaps && <p>Another cup overlaps this position.</p>}
      <button type="button" disabled={!placement || !!overlaps} onClick={()=>onSave([...mounts,next])}>Bind hinge</button>
    </>}
  </fieldset>;
}

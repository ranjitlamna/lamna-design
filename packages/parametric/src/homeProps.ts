import type { FurniturePart } from './furniture.js';
import type { DecorInstance } from '@lamna/types';
import { kelvinToRgbHex } from './lighting.js';
import { curtainPanelWidth } from './bedLinen.js';
import { venetianBlindId, venetianBlindParts } from './venetianBlind.js';

export const circularBrushedStainlessFinish = 'Circular brushed stainless steel';

/** Local millimetres, measured from the supporting surface to the top of the prop. */
export function homePropParts(catalogId: string, w: number, d: number, h: number,
  tint?: string, lamp?: DecorInstance['lamp'],
  { curtainOpeningPercent = 100, blindSlatTiltDeg = 0, blindDropPercent = 100, blindSlatProfile, sizeFactors, supplierVariant, pendantCableExtension = 0 }:
    Pick<DecorInstance, 'curtainOpeningPercent' | 'blindSlatTiltDeg' | 'blindDropPercent' | 'blindSlatProfile' | 'sizeFactors' | 'supplierVariant'> & { pendantCableExtension?: number } = {}): FurniturePart[] {
  if (catalogId === venetianBlindId) {
    return venetianBlindParts(w, d, h, tint ?? '#e2ded4', blindSlatTiltDeg, blindDropPercent, sizeFactors, blindSlatProfile === 'crowned');
  }
  const id = catalogId.replace('built-in:decor:', '');
  const parts: FurniturePart[] = [];
  const part = (shape: FurniturePart['shape'], x: number, y: number, z: number,
    width: number, height: number, depth: number, color: string, roughness = .52, metalness = 0) => {
    const p: FurniturePart = { shape, center: [x,y,z], size: [width,height,depth], color, roughness, metalness, yaw: 0 };
    parts.push(p);
    return p;
  };
  const brass = tint ?? '#ae8859', glaze = tint ?? '#c1a68c';
  const addBulb = (x: number, y: number, z: number, width: number, height: number, depth: number, count = 1) => {
    const color = lamp?.on ? '#' + kelvinToRgbHex(lamp.kelvin).toString(16).padStart(6, '0') : '#f6f2e9';
    const bulb = part('sphere', x, y, z, width, height, depth, color, .28);
    if (lamp?.on) {
      const lumens = lamp.lumens / count;
      const radiusMm = Math.min(width, height, depth) / 2;
      bulb.lightBulb = { lumens, radiusMm };
    }
    return bulb;
  };
  if (id === 'art-timber-slat-panel') {
    const slatCount = 24;
    const pitch = w / slatCount;
    const backingDepth = d * .32;
    part('box', 0, h / 2, (backingDepth - d) / 2, w, h, backingDepth, '#342c26', .91);
    for (let index = 0; index < slatCount; index++) {
      const x = (index + .5) * pitch - w / 2;
      const slat = part('box', x, h / 2, backingDepth / 2, pitch * .71, h, d - backingDepth, tint ?? '#917259', .46);
      slat.finish = 'stained-teak-veneer';
      slat.cornerRadiusMm = .8;
    }
  } else if (/^acc-(pillow|cushion|throw|quilt|blanket)/.test(id)) {
    if (id === 'acc-blanket-folded') {
      for (let layer=0; layer<3; layer++) {
        const fold = part('box', 0, (layer+.5)*h/3, (layer-1)*3, w*(1-.01*layer), h*.36, d*.97, tint ?? '#a98368', .93);
        fold.linen = 'fold';
      }
    } else {
      const cloth = part('box',0,h/2,0,w,h,d,tint ?? (id === 'acc-pillow' ? '#eae6dc' : '#839889'),.87);
      cloth.linen = id.includes('cushion') ? 'cushion' : id.includes('throw') ? 'throw' : id.includes('quilt') ? 'quilt' : 'pillow';
    }
  } else if (id === 'acc-curtains') {
    // The rod spans the opening and the fabric changes drop. Keep the
    // hardware cross sections fixed under independent axis resizing.
    const widthFactor = sizeFactors?.width ?? 1;
    const depthFactor = sizeFactors?.depth ?? 1;
    const heightFactor = sizeFactors?.height ?? 1;
    const railHeight = Math.min(18 / heightFactor, h / 2);
    const railDepth = Math.min(18 / depthFactor, d);
    const ringHeight = Math.min(28 / heightFactor, h);
    const ringWidth = Math.min(10 / widthFactor, w / 14);
    const ringDepth = Math.min(10 / depthFactor, railDepth);
    const ringCenterY = h - Math.min(15 / heightFactor, h / 2);
    const fabricHeight = h - railHeight;
    part('box', 0, h - railHeight / 2, 0, w, railHeight, railDepth, '#786755', .34, .7);
    const closed = 1 - curtainOpeningPercent / 100;
    const panelWidth = curtainPanelWidth(w, curtainOpeningPercent);
    // Overlap the folded leading edges in the closed position.
    const panelOffset = w * (.37 - .152 * closed);
    const ringStep = w * (.03 + .0372 * closed);
    for (const side of [-1,1]) {
      part('box', side * panelOffset, fabricHeight / 2, 0, panelWidth, fabricHeight, d, tint ?? '#c4b3a0', .91).linen = 'curtain';
      for (let i = 0; i < 7; i++) {
        part('cylinder', side * panelOffset + ringStep * (i - 3), ringCenterY, 0,
          ringWidth, ringHeight, ringDepth, '#786755', .34, .7);
      }
    }
  } else if (id === 'acc-inset-sink') {
    // The placement datum is the finished countertop. The bowl drops through its cutout.
    const bowl = part('cylinder',0,3-h/2,0,w,h,d,'#bcc1c1',.22,1);
    bowl.finish = supplierVariant === circularBrushedStainlessFinish ? 'circular-brushed-stainless' : 'stainless-steel';
    bowl.profile = [[0,-.49],[.29,-.49],[.37,-.44],[.421,-.31],[.463,.45],[.48,.475],
      [.498,.475],[.50,.495],[.498,.50],[.476,.50],[.453,.47],[.41,-.28],[.36,-.41],[.29,-.46],[0,-.46]];
    part('cylinder',0,3-.95*h,0,80,3,80,'#565b5c',.25,.9);
    part('cylinder',0,6-.95*h,0,60,3,60,'#b4b6b5',.21,.9);
  } else if (id.startsWith('acc-vase') || id === 'acc-bowl') {
    const ceramic = part('cylinder',0,h/2,0,w,h,d,glaze,.24);
    ceramic.profile = id === 'acc-bowl'
      ? [[0,-.5],[.18,-.5],[.26,-.37],[.45,.13],[.5,.44],[.49,.5],[.47,.48],[.41,.13],[.23,-.3],[0,-.38]]
      : [[0,-.5],[.27,-.5],[.37,-.44],[.49,-.19],[.5,.025],[.42,.19],[.23,.34],[.2,.46],[.21,.49],[.19,.5],[.17,.46],[.18,.34],[.39,.12],[.45,-.16],[.26,-.44],[0,-.46]];
  } else if (id === 'acc-books') {
    const covers = [tint ?? '#536a5e', '#b58871', '#404853'];
    const bookHeight = h / covers.length;
    const board = h * .022;
    covers.forEach((cover, i) => {
      const angle = [.07, -.04, .015][i]!;
      const y = (i + .5) * bookHeight;
      part('box', 0, y, 0, w * .96, bookHeight - 2 * board, d * .96, '#e3d7bf', .86).yaw = angle;
      for (const edge of [-1, 1]) {
        const center = y + edge * (bookHeight - board) / 2;
        part('box', 0, center, 0, w, board, d, cover, .71).yaw = angle;
      }
    });
  } else if (id === 'acc-candle') {
    for (const [x,z,s] of [[-.23,.09,.78],[.16,.21,.56],[.13,-.18,1]] as const) {
      part('cylinder',x*w,s*h*.49,z*d,w*.35,s*h*.98,d*.35,tint ?? '#ebe2ce',.66);
      part('cylinder',x*w,s*h*.98,z*d,2.5,7,2.5,'#46382d');
    }
  } else if (id === 'acc-tray') {
    part('box',0,h*.09,0,w,h*.18,d,brass,.32,.72);
    for (const side of [-1,1]) {
      part('box',0,h/2,side*(d/2-3),w,h,6,brass,.32,.72);
      part('box',side*(w/2-3),h/2,0,6,h,d-12,brass,.32,.72);
    }
  } else if (id === 'acc-bookend' || id === 'acc-sculpture') {
    if (id === 'acc-bookend') {
      for (const side of [-1,1]) {
        part('box',side*w*.28,h*.045,0,w*.42,h*.09,d,glaze,.36);
        part('box',side*w*.46,h*.5,0,w*.08,h,d*.86,glaze,.36);
      }
    } else {
      part('box',0,h*.07,0,w*.72,h*.14,d*.8,'#55534f');
      part('cylinder',0,h*.57,0,w,h*.85,d,brass,.32,.57).profile =
        [[0,-.5],[.16,-.5],[.27,-.29],[.49,-.1],[.5,.09],[.36,.3],[.12,.5],[.09,.44],[.26,.19],[.31,-.01],[.19,-.2],[0,-.34]];
    }
  } else if (/^lt-(floor|table|task)/.test(id)) {
    const arc = id.endsWith('arc'), offset = arc ? w*.32 : 0;
    const shade = Math.min(w*.88,d*.9), shadeH = Math.min(h*.33,shade*.75);
    part('cylinder',-offset,h*.022,0,Math.min(w,d)*.69,h*.044,d*.69,brass,.3,.72);
    const stemBottom = h*.04, stemTop = arc ? h-10 : h-shadeH*.87;
    part('cylinder',-offset,(stemBottom+stemTop)/2,0,Math.min(w,d)*.045,stemTop-stemBottom,d*.045,brass,.29,.79);
    if (arc) part('box',0,h-10,0,2*offset,16,16,brass,.29,.79);
    const shadeFabric = part('cylinder',offset,h-shadeH/2,0,shade,shadeH,shade,tint ?? '#eee3d1',.86);
    shadeFabric.finish = 'lamp-shade';
    shadeFabric.profile =
      [[.49,-.5],[.5,-.48],[.33,.49],[.32,.5],[.31,.48],[.48,-.48],[.49,-.5]];
    const bulbHeight = Math.min(shadeH*.3, 58);
    addBulb(offset,h-shadeH*.72,0,shade*.23,bulbHeight,shade*.23);
  } else if (id === 'lt-pendant-tube') {
    const finish = tint ?? '#252422';
    const capHeight = h * .022;
    const bodyHeight = h - capHeight;
    part('cylinder',0,h-capHeight/2,0,w*1.28,capHeight,d*1.28,finish,.43,.64);
    const tube = part('cylinder',0,bodyHeight/2,0,w,bodyHeight,d,finish,.43,.64);
    const diameter = Math.min(w,d);
    const recessDepth = Math.min(diameter * .35, bodyHeight * .5);
    const recessTop = -.5 + recessDepth / bodyHeight;
    tube.profile = [[.45,-.5],[.49,-.5],[.5,-.496],[.5,.496],[.47,.5],[0,.5],
      [0,recessTop],[.45,recessTop],[.45,-.5]];
    const aperture = diameter * .80;
    const lensHeight = Math.min(diameter * .12, recessDepth / 2);
    const lens = addBulb(0, recessDepth - lensHeight / 2, 0, aperture, lensHeight, aperture);
    if (lens.lightBulb) lens.lightBulb.recessedAperture = {
      widthMm: .9 * w, depthMm: .9 * d, centerInsetMm: recessDepth - lensHeight / 2,
    };
  } else if (id === 'lt-pendant-bell') {
    const shadeHeight = Math.min(h * .36, w * 1.06);
    const canopyTop = h + pendantCableExtension;
    part('cylinder',0,canopyTop-9,0,74,18,74,brass,.31,.76);
    part('cylinder',0,(canopyTop+shadeHeight-18)/2,0,4,canopyTop-shadeHeight-18,4,'#383632',.73);
    const shade = part('cylinder',0,shadeHeight/2,0,w,shadeHeight,d,tint ?? '#a89f92',.34,.48);
    shade.profile = [[.49,-.5],[.5,-.48],[.495,-.40],[.45,-.08],[.34,.22],[.19,.39],
      [.16,.48],[.13,.50],[.12,.46],[.17,.37],[.32,.20],[.43,-.09],[.48,-.41],[.48,-.5],[.49,-.5]];
    // The socket fitting overlaps the narrow opening where the suspension enters the shade.
    const socketHeight = Math.min(8, shadeHeight * .045);
    part('cylinder',0,shadeHeight-socketHeight*.2,0,w*.29,socketHeight,d*.29,shade.color,.34,.48);
    addBulb(0,shadeHeight*.25,0,w*.31,shadeHeight*.32,d*.31);
  } else if (id.startsWith('lt-chandelier') || id.startsWith('lt-pendant')) {
    const linear = id.endsWith('linear');
    const multi = id.includes('chandelier') || id.endsWith('cluster');
    const count = linear ? 5 : id.endsWith('cluster') ? 3 : multi ? 6 : 1;
    const globe = multi ? Math.min(d*.9, w*(linear ? .12 : .175), h*.28) : Math.min(w,d,h*.75);
    const fitterWidth = Math.min(110, globe * .52);
    const globeRadius = globe / 2;
    // Seat the lower lip exactly on the sphere at its contact diameter.
    const lipDepth = globeRadius - Math.sqrt(globeRadius ** 2 - (fitterWidth / 2) ** 2);
    const neckHeight = Math.min(18, globe * .09);
    const fitterHeight = lipDepth + neckHeight;
    const hub = multi ? Math.max(h*.34, globe + neckHeight + (linear ? h*.1 : 0)) : h-18;
    const canopyTop = h + pendantCableExtension;
    part('cylinder',0,canopyTop-9,0,Math.min(w*.45,130),18,Math.min(d*.65,130),brass,.3,.77);
    if (pendantCableExtension > 0) {
      part('cylinder',0,h-18+pendantCableExtension/2,0,4,pendantCableExtension,4,'#383632',.73);
    }
    if (multi) part('cylinder',0,(hub+h-18)/2,0,9,h-18-hub,9,brass,.29,.77);
    if (linear) part('box',0,hub,0,w-globe,14,14,brass,.29,.77);
    for (let i=0; i<count; i++) {
      const angle = i*2*Math.PI/count, radius = multi ? (w-globe)*.5 : 0;
      const x = linear ? (i/(count-1)-.5)*(w-globe) : radius*Math.cos(angle);
      const z = linear ? 0 : radius*Math.sin(angle);
      if (!linear && multi) part('box',x/2,hub,z/2,radius,12,12,brass,.29,.77).yaw = -angle;
      const fall = linear && i%2 ? h*.1 : 0, bulbY = globe/2 + fall;
      const fitterTop = bulbY + globeRadius + neckHeight;
      const stem = hub - fitterTop;
      if (stem > 0) part('cylinder',x,hub-stem/2,z,multi ? 12 : 9,stem,multi ? 12 : 9,brass,.27,.8);
      const fitting = part('cylinder',x,fitterTop-fitterHeight/2,z,fitterWidth,fitterHeight,fitterWidth,brass,.3,.77);
      fitting.profile = [[0,-.5],[.49,-.5],[.5,-.46],[.5,-.36],[.47,-.32],
        [.41,-.12],[.31,.10],[.18,.22],[.15,.26],[.15,.46],[.14,.5],[0,.5]];
      const shade = addBulb(x,bulbY,z,globe,globe,globe,count);
      if (lamp?.globeFinish) {
        shade.finish = lamp.globeFinish === 'clear' ? 'pendant-clear-globe' : 'pendant-etched-globe';
        if (lamp.globeFinish === 'high-haze') shade.highHazeGlobe = true;
        const capsule = Math.min(55, globe * .30);
        if (lamp.globeFinish === 'clear' && shade.lightBulb) shade.lightBulb.radiusMm = capsule / 2;
        const stemBottom = bulbY + capsule / 2;
        const stemTop = fitterTop - fitterHeight;
        if (stemTop > stemBottom) {
          part('cylinder', x, (stemBottom + stemTop) / 2, z, globe * .09, stemTop - stemBottom, globe * .09, brass, .32, .73);
        }
        const inner = part('sphere',x,bulbY,z,capsule,capsule,capsule,shade.color,.23);
        inner.finish = 'pendant-inner-lamp';
        if (lamp.on) {
          const area = Math.PI * (capsule / 1000) ** 2;
          inner.emission = (lamp.lumens / count) / (300 * Math.PI * area);
        }
      }
    }
  }
  return parts;
}

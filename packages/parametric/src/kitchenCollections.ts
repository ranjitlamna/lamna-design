import type { DecorInstance } from '@lamna/types';
import type { FurniturePart } from './furniture.js';
import { kelvinToRgbHex } from './lighting.js';

type Group = 'appliance' | 'clean' | 'cold' | 'lighting' | 'prop';
type Mount = 'surface' | 'floor' | 'ceiling' | 'wall';
type Family = [
  key: string,
  name: string,
  group: Group,
  mount: Mount,
  width: number,
  depth: number,
  height: number,
];
const families: Family[] = [
  ['oven', 'Built-in convection oven', 'appliance', 'wall', 600, 565, 595],
  ['double', 'Double wall oven', 'appliance', 'wall', 600, 565, 1080],
  ['microwave', 'Built-in microwave oven', 'appliance', 'wall', 595, 380, 385],
  ['drawer', 'Warming drawer', 'appliance', 'wall', 595, 540, 145],
  ['dishwasher', 'Freestanding dishwasher', 'clean', 'floor', 600, 600, 845],
  ['washer', 'Front-loading washing machine', 'clean', 'floor', 600, 620, 850],
  ['induction', 'Induction hob', 'appliance', 'surface', 590, 520, 50],
  ['range', 'Freestanding range cooker', 'appliance', 'floor', 760, 665, 910],
  ['espresso', 'Countertop espresso coffee machine', 'appliance', 'surface', 310, 380, 375],
  ['coffee', 'Built-in bean-to-cup coffee system', 'appliance', 'wall', 595, 450, 455],
  ['grinder', 'Burr coffee grinder', 'appliance', 'surface', 155, 230, 350],
  ['toaster', 'Slot toaster', 'appliance', 'surface', 310, 180, 180],
  ['blender', 'Countertop blender', 'appliance', 'surface', 200, 205, 425],
  ['kettle', 'Electric kettle', 'appliance', 'surface', 215, 170, 245],
  ['juicer', 'Citrus press', 'appliance', 'surface', 205, 230, 310],
  ['mixer', 'Pedestal stand mixer', 'appliance', 'surface', 260, 370, 360],
  ['cylinderhood', 'Cylindrical island extractor', 'appliance', 'ceiling', 560, 560, 910],
  ['canopy', 'Canopy range hood', 'appliance', 'wall', 800, 470, 650],
  ['bottom', 'Bottom freezer refrigerator', 'cold', 'floor', 750, 730, 1850],
  ['french', 'French door refrigerator', 'cold', 'floor', 910, 750, 1830],
  ['side', 'Side-by-side dispenser refrigerator', 'cold', 'floor', 910, 735, 1790],
  ['wine', 'Glass door wine cooler', 'cold', 'floor', 595, 565, 825],
  ['drum', 'Drum pendant', 'lighting', 'ceiling', 400, 400, 830],
  ['bell', 'Bell pendant', 'lighting', 'ceiling', 340, 340, 740],
  ['globe', 'Opal globe pendant', 'lighting', 'ceiling', 300, 300, 690],
  ['cone', 'Conical pendant', 'lighting', 'ceiling', 310, 310, 720],
  ['linear', 'Suspended linear luminaire', 'lighting', 'ceiling', 1200, 70, 620],
  ['strip', 'Under-cabinet diffuser bar', 'lighting', 'surface', 600, 38, 22],
  ['track', 'Multi-head track fixture', 'lighting', 'ceiling', 1000, 110, 175],
  ['flush', 'Flush ceiling disk', 'lighting', 'ceiling', 320, 320, 78],
  ['sconce', 'Opal wall sconce', 'lighting', 'wall', 150, 140, 305],
  ['floorlamp', 'Reading floor lamp', 'lighting', 'floor', 300, 300, 1440],
  ['desk', 'Task table lamp', 'lighting', 'surface', 260, 260, 430],
  ['bowl', 'Serving bowl', 'prop', 'surface', 240, 240, 94],
  ['plate', 'Dinner plate', 'prop', 'surface', 265, 265, 24],
  ['stand', 'Pedestal cake stand', 'prop', 'surface', 270, 270, 115],
  ['canister', 'Lidded pantry canister', 'prop', 'surface', 130, 130, 185],
  ['carafe', 'Table carafe', 'prop', 'surface', 115, 115, 265],
  ['mill', 'Pepper mill', 'prop', 'surface', 58, 58, 200],
  ['vase', 'Bud vase', 'prop', 'surface', 100, 100, 195],
  ['goblet', 'Stemmed goblet', 'prop', 'surface', 85, 85, 180],
  ['mug', 'Handled coffee mug', 'prop', 'surface', 125, 90, 100],
  ['pot', 'Lidded casserole', 'prop', 'surface', 300, 230, 150],
  ['pan', 'Saucepan with handle', 'prop', 'surface', 350, 190, 100],
  ['board', 'Chopping board with grip', 'prop', 'surface', 340, 210, 22],
  ['tray', 'Rimmed serving tray', 'prop', 'surface', 390, 255, 35],
  ['rack', 'Spice rack with jars', 'prop', 'surface', 320, 125, 165],
  ['knife', 'Knife block with knives', 'prop', 'surface', 160, 215, 335],
  ['shaker', 'Perforated seasoning shaker', 'prop', 'surface', 65, 65, 105],
  ['press', 'French press coffee pot', 'prop', 'surface', 145, 100, 215],
];
const finishes = {
  appliance: [
    ['Steel', '#aeb4b9'],
    ['Graphite', '#373a3c'],
    ['Enamel', '#dbdad3'],
    ['Black', '#232426'],
  ],
  cold: [
    ['Steel', '#aeb4b9'],
    ['Graphite', '#373a3c'],
    ['Enamel', '#dbdad3'],
    ['Black', '#232426'],
  ],
  clean: [
    ['Steel', '#aeb4b9'],
    ['Graphite', '#373a3c'],
    ['Enamel', '#dbdad3'],
    ['Black', '#232426'],
  ],
  lighting: [
    ['Brass', '#ae8854'],
    ['Graphite', '#393939'],
    ['Chalk', '#e1ddd4'],
    ['Nickel', '#adb1b0'],
  ],
  prop: [
    ['Ivory', '#e6dece'],
    ['Charcoal', '#393b3b'],
    ['Sage', '#879286'],
    ['Terracotta', '#af7055'],
  ],
} as const;
const sizes = [0.82, 0.93, 1, 1.12, 1.25];
const designs = {
  appliance: ['Plain', 'Trimmed', 'Ribbed'],
  cold: ['Plain', 'Trimmed', 'Ribbed'],
  clean: ['Plain', 'Trimmed', 'Ribbed'],
  lighting: ['Single', 'Twin', 'Triple'],
  prop: ['Plain', 'Footed', 'Banded'],
} as const;
export const kitchenCollection = families.flatMap(([key, label, group, mount, w, d, h]) =>
  sizes.flatMap((scale, s) =>
    designs[group].flatMap((profile, p) =>
      finishes[group].map(([finish, color], f) => {
        const width = Math.round(w * scale),
          depth = Math.round(d * scale * (0.85 + 0.15 * p)),
          height = Math.round(h * scale);
        const slug = 'collection-' + key + '-' + s + '-' + p + '-' + f;
        return {
          id: 'built-in:decor:' + slug,
          slug,
          key,
          group,
          mount,
          width,
          depth,
          height,
          color,
          ...(group === 'cold' && finish === 'Enamel' && { doorFinish: 'appliance-enamel' as const }),
          design: p,
          name: label + ' / ' + width + ' mm / ' + profile + ' / ' + finish,
          kind:
            group === 'cold' || group === 'appliance' || group === 'clean'
              ? ('appliance' as const)
              : ('art' as const),
          category: {
            appliance: 'appliance-cooking',
            cold: 'appliance-cooling',
            clean: 'appliance-cleaning',
            lighting: 'decor-lighting',
            prop: 'decor-tableware',
          }[group],
        };
      }),
    ),
  ),
);
export const collectionById = new Map(kitchenCollection.map((entry) => [entry.id, entry]));
const legacy: Record<string, string> = {
  'app-oven-built': 'oven',
  'app-oven-double': 'double',
  'app-mw-built': 'microwave',
  'app-mw-counter': 'microwave',
  'app-coffee-built': 'coffee',
  'app-fridge-sbs': 'side',
  'app-fridge-french': 'french',
  'app-hood-island': 'cylinderhood',
};
export function collectionFamily(id: string) {
  return collectionById.get(id)?.key ?? legacy[id.replace('built-in:decor:', '')];
}

/** Geometry is built in local normalized coordinates, then placed by the shared furniture transform. */
export function kitchenObjectParts(
  key: string,
  w: number,
  h: number,
  d: number,
  color: string,
  lamp?: DecorInstance['lamp'],
  design = 0,
  doorFinish?: 'appliance-enamel',
  smokedOvenGlazing = false,
): FurniturePart[] {
  if (lamp && design > 0) {
    const heads = design + 1;
    return Array.from({ length: heads }, (_, i) =>
      kitchenObjectParts(key, w / heads, h, d, color, { ...lamp, lumens: lamp.lumens / heads }).map((p) => ({
        ...p,
        center: [p.center[0] + w * ((i + 0.5) / heads - 0.5), p.center[1], p.center[2]] as [
          number,
          number,
          number,
        ],
      })),
    ).flat();
  }
  const parts: FurniturePart[] = [];
  const metal = '#aeb3b5',
    glass = '#19232b',
    porcelain = '#eee9df';
  function part(
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    c: number,
    paint = color,
    shape: FurniturePart['shape'] = 'box',
    metalness = 0,
  ) {
    const p: FurniturePart = {
      center: [x * w, y * h, z * d],
      size: [a * w, b * h, c * d],
      yaw: 0,
      color: paint,
      shape,
      roughness: metalness ? 0.26 : 0.4,
      metalness,
    };
    if (shape === 'box') p.cornerRadiusMm = Math.min(...p.size) * 0.055;
    parts.push(p);
    return p;
  }
  function lathe(
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    c: number,
    paint: string,
    profile: [number, number][],
    m = 0,
  ) {
    part(x, y, z, a, b, c, paint, 'cylinder', m).profile = profile;
  }
  const cup: [number, number][] = [
    [0, -0.5],
    [0.28, -0.5],
    [0.44, -0.12],
    [0.5, 0.47],
    [0.48, 0.5],
    [0.44, 0.43],
    [0.38, -0.08],
    [0.22, -0.38],
    [0, -0.38],
  ];
  const shade: [number, number][] = [
    [0.49, -0.5],
    [0.5, -0.47],
    [0.5, 0.43],
    [0.43, 0.5],
    [0.06, 0.5],
    [0.06, 0.45],
    [0.43, 0.4],
    [0.47, -0.5],
  ];
  function glow(x: number, y: number, z: number, a: number, b: number, c: number, count = 1) {
    const lightColor = lamp?.on ? '#' + kelvinToRgbHex(lamp.kelvin).toString(16).padStart(6, '0') : porcelain;
    const p = part(x, y, z, a, b, c, lightColor, 'sphere');
    if (lamp?.on) p.lightBulb = { lumens: lamp.lumens / count, radiusMm: Math.min(...p.size) / 2,
      ...((key === 'sconce' || key === 'globe') && { opalDiffuser: true }) };
  }
  if (['oven', 'double', 'microwave', 'range'].includes(key)) {
    const transparentDoor = smokedOvenGlazing && (key === 'oven' || key === 'double');
    const chassis = part(0, 0.5, transparentDoor ? -0.475 : -0.025, 1, 1, transparentDoor ? 0.05 : 0.95, color, 'box', 0.6);
    if (color.toLowerCase() === '#aeb4b9') chassis.finish = 'brushed-steel';
    if (transparentDoor) {
      for (const side of [-1, 1]) part(side * 0.44, 0.5, -0.01, 0.12, 1, 0.89, color, 'box', 0.6);
      // Restore the continuous fascia behind the knobs and the lower trim.
      // The glazing opening starts at 19.5% of the height within each compartment.
      for (const [y, height] of [[0.91, 0.18], [0.065, 0.13]] as const) {
        const fascia = part(0, y, 0.4275, 1, height, 0.045, color, 'box', 0.6);
        fascia.finish = chassis.finish;
      }
      if (key === 'double') {
        const divider = part(0, 0.5, 0.4275, 1, 0.06, 0.045, color, 'box', 0.6);
        divider.finish = chassis.finish;
      }
    }
    const n = key === 'double' ? 2 : 1,
      micro = key === 'microwave';
    const builtIn = key === 'oven' || key === 'double';
    for (let i = 0; i < n; i++) {
      const y = i / n,
        span = 1 / n;
      if (!transparentDoor) part(micro ? -0.09 : 0, y + 0.47 * span, builtIn ? 0.454 : 0.466, micro ? 0.78 : 0.96, 0.77 * span, 0.05, glass);
      const glazing = part(micro ? -0.09 : 0, y + 0.44 * span, builtIn ? 0.486 : 0.494, micro ? 0.62 : 0.74, 0.49 * span,
        transparentDoor ? Math.min(0.009, 5 / d) : 0.009, transparentDoor ? '#91979d' : '#161f27');
      glazing.roughness = builtIn && !transparentDoor ? 0.15 : 0.085;
      if (transparentDoor) {
        glazing.finish = 'oven-door-glass';
        glazing.cornerRadiusMm = undefined;
        const cavity = '#282b2e';
        part(0, y + 0.44 * span, -0.425, 0.76, 0.55 * span, 0.05, cavity);
        for (const boundary of [0.105, 0.775]) {
          part(0, y + boundary * span, 0.005, 0.76, 0.18 * span, 0.9, cavity);
        }
        for (const level of [0.31, 0.49]) {
          for (const edge of [-0.28, 0.31]) {
            part(0, y + level * span, edge, 0.71, 0.01 * span, 0.012, metal, 'box', 0.8);
          }
          for (let bar = -4; bar <= 4; bar++) {
            part(bar * 0.081, y + level * span, 0.015, 0.009, 0.007 * span, 0.59, metal, 'box', 0.8);
          }
        }
      }
      if (micro) {
        for (let j = 0; j < 12; j++)
          part(
            0.34 + (j % 3) * 0.047,
            y + 0.3 + Math.floor(j / 3) * 0.09,
            0.494,
            0.028,
            0.035,
            0.012,
            '#909398',
          );
      } else if (builtIn) {
        // The dark dielectric glass sits behind the rim. Wire racks should
        // never appear as opaque bars on the exterior of an unlit door.
        for (const side of [-1, 1]) {
          part(side * 0.425, y + 0.47 * span, 0.488, 0.11, 0.77 * span, 0.028, glass);
        }
        part(0, y + 0.14 * span, 0.488, 0.74, 0.11 * span, 0.028, glass);
        part(0, y + 0.77 * span, 0.488, 0.74, 0.17 * span, 0.028, glass);
        const pullY = y + 0.76 * span;
        for (const side of [-1, 1]) {
          part(side * 0.31, pullY, 0.503, 0.032, 0.04 * span, 0.024, metal, 'box', 0.78);
        }
        part(0, pullY, 0.52, 0.8, 0.032 * span, 0.027, metal, 'box', 0.8).finish = 'brushed-steel';
      } else {
        part(0, y + 0.76 * span, 0.493, 0.8, 0.032 * span, 0.035, metal, 'box', 0.8);
        for (const rack of [0.31, 0.51]) part(0, y + rack * span, 0.5, 0.65, 0.008 * span, 0.006, '#566069');
      }
    }
    part(0, 0.933, 0.479, 0.37, 0.074, 0.025, glass);
    for (const x of [-0.35, 0.35]) part(x, 0.932, 0.484, 0.077, 0.065, 0.032, metal, 'sphere', 0.72);
    if (key === 'range')
      for (const x of [-0.24, 0.24])
        for (const z of [-0.25, 0.25]) part(x, 1, z, 0.26, 0.014, 0.27, glass, 'cylinder');
  } else if (key === 'induction') {
    part(0, 0.38, 0, 0.96, 0.76, 0.96, metal);
    part(0, 0.86, 0, 1, 0.2, 1, glass);
    for (const x of [-0.23, 0.23])
      for (const z of [-0.22, 0.22])
        lathe(x, 0.975, z, 0.34, 0.015, 0.38, '#798184', [
          [0.48, -0.5],
          [0.5, -0.5],
          [0.5, 0.5],
          [0.48, 0.5],
          [0.48, -0.5],
        ]);
  } else if (['washer', 'dishwasher', 'drawer'].includes(key)) {
    part(0, 0.5, -0.02, 1, 1, 0.96, color, 'box', 0.5);
    part(0, 0.49, 0.463, 0.97, 0.91, 0.052, color, 'box', 0.4);
    if (key === 'washer') {
      part(0, 0.45, 0.484, 0.75, 0.56, 0.08, metal, 'sphere', 0.8);
      part(0, 0.45, 0.5, 0.6, 0.44, 0.07, glass, 'sphere', 0.43);
      part(-0.32, 0.9, 0.48, 0.18, 0.13, 0.06, metal, 'sphere', 0.7);
      part(0.2, 0.9, 0.49, 0.37, 0.1, 0.02, glass);
    } else {
      part(0, 0.82, 0.495, 0.75, 0.06, 0.035, metal, 'box', 0.8);
      if (key === 'dishwasher') part(0.28, 0.92, 0.49, 0.18, 0.055, 0.02, glass);
    }
  } else if (key === 'juicer' || key === 'mixer') {
    part(0, 0.1, 0, 0.9, 0.2, 0.96, color);
    if (key === 'juicer') {
      part(0, 0.34, 0, 0.73, 0.48, 0.73, color, 'cylinder');
      lathe(0, 0.66, 0, 1, 0.3, 1, metal, cup, 0.65);
      lathe(0, 0.84, 0, 0.52, 0.32, 0.52, color, [
        [0, -0.5],
        [0.5, -0.5],
        [0.35, 0.17],
        [0.08, 0.5],
        [0, 0.5],
      ]);
    } else {
      part(0, 0.49, -0.33, 0.5, 0.8, 0.32, color);
      part(0, 0.88, 0, 0.67, 0.23, 0.9, color);
      lathe(0, 0.4, 0.15, 0.85, 0.46, 0.66, metal, cup, 0.82);
      part(0, 0.67, 0.17, 0.1, 0.24, 0.09, metal, 'cylinder', 0.8);
    }
  } else if (key === 'coffee' || key === 'espresso') {
    part(0, 0.48, -0.18, 0.96, 0.96, 0.57, color, 'box', 0.56);
    part(0, 0.065, 0.11, 0.96, 0.13, 0.76, metal, 'box', 0.66);
    part(0, 0.79, 0.095, 0.96, 0.42, 0.73, color, 'box', 0.55);
    part(0, 0.85, 0.466, 0.47, 0.14, 0.018, glass);
    for (const x of [-0.095, 0.095]) part(x, 0.55, 0.24, 0.06, 0.11, 0.07, metal, 'cylinder', 0.84);
    for (let i = 0; i < 7; i++) part(-0.34 + i * 0.11, 0.139, 0.22, 0.038, 0.012, 0.43, glass);
    lathe(0, 0.265, 0.22, 0.34, 0.25, 0.31, porcelain, cup);
    if (key === 'espresso') {
      part(0.36, 0.44, 0.25, 0.035, 0.27, 0.034, metal, 'cylinder', 0.85);
      part(0, 0.59, 0.24, 0.23, 0.055, 0.21, metal, 'cylinder', 0.82);
      part(-0.15, 0.595, 0.24, 0.28, 0.035, 0.055, glass);
    } else for (const x of [-0.46, 0.46]) part(x, 0.52, 0.12, 0.08, 0.9, 0.74, color, 'box', 0.4);
  } else if (['side', 'bottom', 'french', 'wine'].includes(key)) {
    part(0, 0.51, -0.07, 0.99, 0.98, 0.86, '#535655', 'box', 0.55);
    const door = (x: number, y: number, width: number, height: number) => {
      const face = part(x, y, 0.391, width, height, 0.07, color, 'box', doorFinish ? 0 : 0.6);
      face.cornerRadiusMm = Math.min(8, w * 0.008);
      if (doorFinish) {
        face.finish = doorFinish;
        face.roughness = 0.26;
      } else if (color === '#aeb4b9') face.finish = 'brushed-steel';
    };
    const pull = (x: number, y: number, horizontal: boolean) => {
      for (const sign of [-1, 1])
        part(
          x + (horizontal ? sign * 0.27 : 0),
          y + (horizontal ? 0 : sign * 0.145),
          0.448,
          0.034,
          0.012,
          0.047,
          '#56595a',
          'box',
          0.65,
        );
      const bar = part(
        x,
        y,
        0.478,
        horizontal ? 0.58 : 0.03,
        horizontal ? 0.013 : 0.32,
        0.031,
        metal,
        'box',
        0.83,
      );
      bar.cornerRadiusMm = Math.min(...bar.size) * 0.42;
    };
    const freezer = key === 'bottom' || key === 'french' ? 0.27 : 0.035;
    if (freezer > 0.1) {
      door(0, (freezer + 0.033) / 2, 0.98, freezer - 0.044);
      pull(0, freezer - 0.042, true);
    }
    const doors = key === 'side' || key === 'french' ? 2 : 1;
    for (let i = 0; i < doors; i++) {
      const x = (i + 0.5) / doors - 0.5;
      door(x, (1 + freezer) / 2, 0.982 / doors, 1 - freezer - 0.008);
      pull(doors === 1 ? -0.4 : i === 0 ? -0.045 : 0.045, 0.58, false);
    }
    if (key === 'side') {
      part(-0.26, 0.53, 0.43, 0.24, 0.22, 0.009, glass);
      part(-0.26, 0.435, 0.445, 0.22, 0.012, 0.025, metal);
    }
    if (key === 'wine') {
      part(0, 0.51, 0.428, 0.77, 0.82, 0.009, glass);
      for (let i = 1; i <= 5; i++) part(0, i * 0.14 + 0.07, 0.435, 0.69, 0.012, 0.01, '#ae8765');
    }
    part(0, 0.018, 0.343, 0.95, 0.034, 0.079, glass);
    for (let i = 0; i < 3; i++) part(0, 0.009 + i * 0.009, 0.386, 0.87, 0.003, 0.007, '#74787a');
  } else if (key === 'cylinderhood' || key === 'canopy') {
    const shape = key === 'canopy' ? 'box' : 'cylinder';
    const slim = key === 'cylinderhood' && design === 1;
    part(0, slim ? 0.55 : 0.6, 0, 0.44, slim ? 0.90 : 0.8, 0.44, metal, shape, 0.88);
    part(0, slim ? 0.09 : 0.15, 0, 1, slim ? 0.025 : 0.15, 1, color, shape, 0.77);
    part(0, 0.055, 0, 0.65, 0.05, 0.65, metal, shape, 0.86);
    for (let i = 0; i < 5; i++) part(0, 0.026, -0.16 + i * 0.08, 0.4, 0.008, 0.025, glass);
  } else if (['toaster', 'grinder', 'blender', 'kettle'].includes(key)) {
    part(0, 0.065, 0, 0.85, 0.13, 0.9, glass);
    if (key === 'toaster') {
      part(0, 0.53, 0, 1, 0.84, 0.94, color, 'box', 0.52);
      for (const z of [-0.21, 0.21]) part(0, 0.956, z, 0.78, 0.016, 0.13, glass);
    } else if (key === 'kettle') {
      lathe(
        -0.07,
        0.49,
        0,
        0.78,
        0.86,
        0.92,
        color,
        [
          [0, -0.5],
          [0.43, -0.5],
          [0.5, -0.3],
          [0.46, 0.23],
          [0.31, 0.5],
          [0, 0.5],
        ],
        0.55,
      );
      part(0.36, 0.56, 0, 0.11, 0.52, 0.09, glass);
      for (const y of [0.31, 0.81]) part(0.27, y, 0, 0.26, 0.08, 0.09, glass);
      part(-0.32, 0.79, 0, 0.29, 0.14, 0.24, metal);
    } else {
      part(0, 0.26, 0, 0.87, 0.4, 0.92, color);
      lathe(0, 0.67, 0, 0.84, 0.58, 0.84, key === 'grinder' ? '#635444' : '#92a7ac', [
        [0, -0.5],
        [0.29, -0.5],
        [0.5, 0.44],
        [0.48, 0.5],
        [0, 0.5],
      ]);
      part(0, 0.97, 0, 0.86, 0.06, 0.86, glass, 'cylinder');
    }
  } else if (lamp) {
    if (key === 'strip' || key === 'linear' || key === 'track') {
      if (key === 'linear')
        for (const x of [-0.36, 0.36]) part(x, 0.55, 0, 0.005, 0.9, 0.05, metal, 'cylinder', 0.7);
      const rail = key === 'track' ? 0.9 : key === 'linear' ? 0.09 : 0.65;
      part(0, rail, 0, 1, key === 'strip' ? 0.6 : 0.11, 0.86, color, 'box', 0.58);
      if (key === 'strip' || key === 'linear') {
        const diffuser = part(0, key === 'strip' ? 0.3 : 0.032, 0, 0.998, 0.045, 0.72,
          lamp.on ? '#' + kelvinToRgbHex(lamp.kelvin).toString(16).padStart(6, '0') : porcelain);
        if (lamp.on) diffuser.lightBulb = { lumens: lamp.lumens, radiusMm: 0, downwardArea: true };
        return parts;
      }
      const n = 3;
      for (let i = 0; i < n; i++) {
        const x = (i + 0.5) / n - 0.5;
        part(x, 0.46, 0, 0.09, 0.7, 0.95, color, 'cylinder', 0.45);
        glow(x, 0.105, 0, 0.078, 0.045, 0.72, n);
      }
    } else if (key === 'floorlamp' || key === 'desk') {
      part(0, 0.025, 0, 0.84, 0.05, 0.84, color, 'cylinder');
      part(0, 0.43, 0, 0.05, 0.82, 0.05, metal, 'cylinder', 0.8);
      lathe(0, 0.88, 0, 1, 0.24, 1, color, shade);
      glow(0, 0.77, 0, 0.9, 0.04, 0.9);
    } else if (key === 'sconce') {
      part(0, 0.5, -0.43, 0.64, 0.85, 0.14, color);
      part(0, 0.41, -0.13, 0.14, 0.17, 0.62, metal);
      glow(0, 0.55, 0.14, 0.95, 0.72, 0.72);
    } else if (key === 'flush') {
      part(0, 0.72, 0, 1, 0.56, 1, color, 'cylinder', 0.48);
      glow(0, 0.34, 0, 0.93, 0.65, 0.93);
    } else {
      part(0, 0.98, 0, 0.26, 0.04, 0.26, color, 'cylinder', 0.55);
      part(0, key === 'drum' ? 0.62 : 0.7, 0, 0.014, key === 'drum' ? 0.71 : 0.55, 0.014, glass, 'cylinder');
      if (key === 'globe') glow(0, 0.23, 0, 1, 0.46, 1);
      else {
        lathe(
          0,
          key === 'drum' ? 0.14 : 0.22,
          0,
          1,
          key === 'drum' ? 0.28 : 0.44,
          1,
          color,
          key === 'drum'
            ? shade
            : [
                [0.48, -0.5],
                [0.5, -0.47],
                [key === 'bell' ? 0.4 : 0.25, 0.01],
                [0.13, 0.5],
                [0.09, 0.5],
                [0.1, 0.43],
                [0.46, -0.5],
              ],
          0.36,
        );
        glow(0, 0.026, 0, 0.89, 0.038, 0.89);
      }
    }
  } else {
    switch (key) {
      case 'knife':
        part(0, 0.31, 0, 0.94, 0.62, 0.88, color);
        for (let i = 0; i < 4; i++)
          part(-0.34 + i * 0.22, 0.72 + (i % 2) * 0.05, -0.22 + i * 0.13, 0.1, 0.4, 0.14, glass);
        break;
      case 'rack':
        part(0, 0.06, 0, 1, 0.12, 1, color);
        part(0, 0.35, -0.43, 1, 0.7, 0.12, color);
        for (let i = 0; i < 4; i++) {
          part(-0.36 + i * 0.24, 0.52, 0, 0.21, 0.76, 0.7, '#a59c87', 'cylinder');
          part(-0.36 + i * 0.24, 0.94, 0, 0.22, 0.12, 0.71, metal, 'cylinder', 0.75);
        }
        break;
      case 'shaker':
        part(0, 0.44, 0, 0.9, 0.88, 0.9, color, 'cylinder');
        part(0, 0.94, 0, 0.95, 0.12, 0.95, metal, 'cylinder', 0.78);
        for (let i = 0; i < 6; i++)
          part(
            0.25 * Math.cos((i * Math.PI) / 3),
            1,
            0.25 * Math.sin((i * Math.PI) / 3),
            0.065,
            0.006,
            0.065,
            glass,
            'cylinder',
          );
        break;
      case 'press':
        part(-0.08, 0.42, 0, 0.73, 0.8, 0.88, color, 'cylinder');
        part(-0.08, 0.84, 0, 0.77, 0.07, 0.9, metal, 'cylinder', 0.8);
        part(-0.08, 0.92, 0, 0.035, 0.15, 0.04, metal, 'cylinder', 0.8);
        part(-0.08, 0.98, 0, 0.17, 0.04, 0.2, glass, 'sphere');
        for (const y of [0.23, 0.69]) part(0.32, y, 0, 0.25, 0.07, 0.12, glass);
        part(0.42, 0.46, 0, 0.09, 0.48, 0.12, glass);
        break;
      case 'board':
      case 'tray':
        part(0, 0.22, 0, 1, 0.42, 1, color);
        if (key === 'tray') {
          for (const x of [-0.48, 0.48]) part(x, 0.6, 0, 0.04, 0.8, 1, color);
          for (const z of [-0.48, 0.48]) part(0, 0.6, z, 0.92, 0.8, 0.04, color);
        } else part(-0.36, 0.54, 0, 0.1, 0.14, 0.44, '#71503b');
        break;
      case 'mill':
      case 'carafe':
      case 'vase':
        lathe(0, 0.5, 0, 1, 1, 1, color, [
          [0, -0.5],
          [0.38, -0.5],
          [0.5, -0.28],
          [0.46, 0.02],
          [key === 'mill' ? 0.29 : 0.19, 0.25],
          [key === 'carafe' ? 0.28 : 0.24, 0.49],
          [0.19, 0.5],
          [0.15, 0.33],
          [0, 0.25],
        ]);
        if (key === 'mill') part(0, 0.89, 0, 0.72, 0.22, 0.72, color, 'sphere');
        break;
      case 'goblet':
      case 'stand':
        part(0, 0.035, 0, 0.7, 0.07, 0.7, color, 'cylinder');
        part(0, 0.31, 0, 0.12, 0.55, 0.12, color, 'cylinder');
        lathe(0, key === 'stand' ? 0.85 : 0.72, 0, 1, key === 'stand' ? 0.3 : 0.56, 1, color, cup);
        break;
      default: {
        const pan = key === 'pan',
          mug = key === 'mug',
          pot = key === 'pot',
          jar = key === 'canister';
        const a = pan ? 0.58 : mug || pot ? 0.72 : 1,
          x = pan ? -0.18 : mug ? -0.1 : 0;
        const section: [number, number][] =
          jar || mug || pot || pan
            ? [
                [0, -0.5],
                [0.43, -0.5],
                [0.49, -0.42],
                [0.5, 0.48],
                [0.45, 0.5],
                [0.44, -0.35],
                [0, -0.4],
              ]
            : cup;
        lathe(x, jar || pot ? 0.43 : 0.5, 0, a, jar || pot ? 0.86 : 1, 1, color, section);
        if (jar || pot) {
          part(x, 0.88, 0, a, 0.1, 1, color, 'cylinder');
          part(x, 0.955, 0, 0.19, 0.09, 0.19, metal, 'cylinder', 0.6);
        }
        if (mug) {
          for (const y of [0.32, 0.78]) part(0.32, y, 0, 0.27, 0.09, 0.13, color);
          part(0.44, 0.55, 0, 0.09, 0.5, 0.13, color);
        }
        if (pan) part(0.28, 0.74, 0, 0.44, 0.13, 0.15, glass);
        if (pot) for (const side of [-1, 1]) part(side * 0.4, 0.61, 0, 0.2, 0.12, 0.25, metal);
      }
    }
  }
  if (!lamp && design && !(key === 'cylinderhood' && design === 1)) {
    const household = families.some(([family, , group]) => family === key && group === 'prop');
    if (household) {
      const rectangular = key === 'board' || key === 'tray';
      part(
        0,
        design === 1 ? 0.065 : 0.27,
        0,
        design === 1 ? 0.53 : 0.92,
        0.055,
        design === 1 ? 0.53 : 0.92,
        metal,
        rectangular ? 'box' : 'cylinder',
        0.66,
      );
    } else if (design === 1) {
      for (const x of [-0.478, 0.478]) part(x, 0.5, 0.479, 0.023, 0.94, 0.018, metal, 'box', 0.85);
    } else {
      for (let i = 0; i < 6; i++) part(-0.32 + i * 0.128, 0.15, 0.49, 0.076, 0.018, 0.014, glass);
    }
  }
  return parts;
}

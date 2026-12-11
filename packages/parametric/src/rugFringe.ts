/** Close-set groups of cotton yarn emerging from the binding and lying on the floor. */
export function rugFringeMesh(width: number, height: number, length: number) {
  const positions: number[] = [], indices: number[] = [];
  const inset = Math.min(10, width / 10);
  const usable = width - 2 * inset;
  const groups = Math.max(1, Math.min(180, Math.round(usable / 16)));
  const radius = Math.min(.62, height / 6, width / (12 * groups), length / 10);
  const extent = length + 2;
  const sides = 5, along = 6;
  const variation = (index: number) => {
    const phase = Math.sin(index * 12.9898 + 7.217) * 43758.5453;
    return phase - Math.floor(phase);
  };

  for (let group = 0; group < groups; group++) {
    const origin = -usable / 2 + (group + .5) * usable / groups;
    for (let yarn = 0; yarn < 4; yarn++) {
      const id = group * 4 + yarn;
      const start = positions.length / 3;
      const run = 2 + length * (.82 + .18 * variation(id));
      const spread = Math.min(5.5, usable / groups * .28);
      const drift = (variation(id + 207) - .5) * 2 * spread;
      const offset = (yarn - 1.5) * Math.min(1.3, usable / groups / 6);
      const sag = Math.min(run * .42, 13);
      for (let ring = 0; ring <= along; ring++) {
        const fraction = ring / along;
        const distance = fraction * run;
        const fall = Math.min(1, distance / sag);
        const x = origin + offset + drift * fraction + .65 * Math.sin(fraction * 2.8 + variation(id + 142) * 2);
        const y = radius + (height * .58 - radius) * (1 - fall) ** 2;
        const thickness = radius * (1 - .25 * fraction ** 3);
        const z = distance - extent / 2;
        for (let face = 0; face < sides; face++) {
          const angle = face * Math.PI * 2 / sides;
          positions.push((x + thickness * Math.cos(angle)) / width,
            (y + thickness * Math.sin(angle)) / height - .5, z / extent);
          if (ring === along) continue;
          const a = start + ring * sides + face, b = start + ring * sides + (face + 1) % sides;
          indices.push(a, b, b + sides, a, b + sides, a + sides);
        }
      }
      const tip = start + along * sides;
      for (let i = 1; i < sides - 1; i++) {
        indices.push(start, start + i + 1, start + i, tip, tip + i, tip + i + 1);
      }
    }
  }
  return { positions, indices };
}

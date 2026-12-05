// Generate family preview illustrations from the same local geometry as the final render.
import { BoxGeometry, CylinderGeometry, LatheGeometry, SphereGeometry, Vector2, Vector3 } from 'three';
import { mkdir, writeFile } from 'node:fs/promises';
import { kitchenCollection, kitchenObjectParts } from '../packages/parametric/dist/kitchenCollections.js';

const folder = new URL('../web/public/catalog-thumbs/collections/', import.meta.url);
await mkdir(folder, { recursive: true });
const eye = new Vector3(0.65, 0.38, 1).normalize();
const right = new Vector3(eye.z, 0, -eye.x).normalize();
const up = eye.clone().cross(right);
const light = new Vector3(-0.45, 0.8, 1).normalize();
for (const item of kitchenCollection.filter((i) => i.slug.endsWith('-2-0-0'))) {
  const parts = kitchenObjectParts(
    item.key,
    item.width,
    item.height,
    item.depth,
    item.color,
    item.group === 'lighting' ? { on: true, lumens: 650, kelvin: 3000 } : undefined,
  );
  const faces = [];
  for (const part of parts) {
    const geom = part.profile
      ? new LatheGeometry(
          part.profile.map(([x, y]) => new Vector2(x, y)),
          20,
        )
      : part.shape === 'box'
        ? new BoxGeometry(1, 1, 1)
        : part.shape === 'sphere'
          ? new SphereGeometry(0.5, 16, 10)
          : new CylinderGeometry(0.5, 0.5, 1, 20);
    const vertices = geom.getAttribute('position');
    for (let i = 0; i < geom.index.count; i += 3) {
      const points = [0, 1, 2].map((k) =>
        new Vector3()
          .fromBufferAttribute(vertices, geom.index.getX(i + k))
          .multiply(new Vector3(...part.size))
          .add(new Vector3(...part.center)),
      );
      const normal = points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0])).normalize();
      if (normal.dot(eye) <= 0) continue;
      const shade = 0.55 + 0.45 * Math.max(0, normal.dot(light));
      const fill =
        '#' +
        part.color
          .slice(1)
          .match(/../g)
          .map((hex) =>
            Math.round(parseInt(hex, 16) * shade)
              .toString(16)
              .padStart(2, '0'),
          )
          .join('');
      faces.push({
        xy: points.map((p) => [p.dot(right), -p.dot(up)]),
        z: points.reduce((s, p) => s + p.dot(eye), 0) / 3,
        fill,
      });
    }
    geom.dispose();
  }
  const all = faces.flatMap((f) => f.xy),
    xs = all.map((p) => p[0]),
    ys = all.map((p) => p[1]);
  const left = Math.min(...xs),
    top = Math.min(...ys),
    width = Math.max(...xs) - left,
    height = Math.max(...ys) - top;
  const scale = 110 / Math.max(width, height);
  const paths = faces
    .sort((a, b) => a.z - b.z)
    .map((f) => {
      const coords = f.xy.map(([x, y]) =>
        [
          (9 + (110 - width * scale) / 2 + (x - left) * scale).toFixed(1),
          (9 + (110 - height * scale) / 2 + (y - top) * scale).toFixed(1),
        ].join(','),
      );
      return (
        '<path fill="' +
        f.fill +
        '" stroke="' +
        f.fill +
        '" stroke-width=".3" d="M' +
        coords.join('L') +
        'Z"/>'
      );
    });
  await writeFile(
    new URL(item.key + '.svg', folder),
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">' + paths.join('') + '</svg>',
  );
}

/**
 * Falsecolour ramp for lux heatmaps. Maps a 0..1 normalised lux value to
 * a hex colour using a perceptually flat blue→cyan→green→yellow→red
 * gradient (approx Inferno but lighter at the bottom so dark rooms read
 * as cool blue rather than purple-on-black).
 */
export function luxRampColor(t: number): string {
  const x = Math.max(0, Math.min(1, t));
  const stops: Array<[number, [number, number, number]]> = [
    [0.0, [12, 24, 64]],
    [0.25, [10, 132, 188]],
    [0.5, [80, 192, 84]],
    [0.75, [248, 224, 64]],
    [1.0, [220, 60, 30]],
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i]!;
    const [t1, c1] = stops[i + 1]!;
    if (x <= t1) {
      const u = (x - t0) / (t1 - t0);
      const r = c0[0] + (c1[0] - c0[0]) * u;
      const g = c0[1] + (c1[1] - c0[1]) * u;
      const b = c0[2] + (c1[2] - c0[2]) * u;
      return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
    }
  }
  return 'rgb(220,60,30)';
}

/**
 * Common scene-design lux thresholds, used by the heatmap legend.
 * Values approximate IES recommended levels for residential / kitchen /
 * task work surfaces.
 */
export const LUX_LEGEND: Array<{ label: string; lux: number }> = [
  { label: 'Hallway', lux: 50 },
  { label: 'Living', lux: 150 },
  { label: 'Kitchen general', lux: 300 },
  { label: 'Counter task', lux: 500 },
  { label: 'Detail work', lux: 800 },
];

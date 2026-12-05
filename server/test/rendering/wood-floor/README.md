# Locked wood-floor experiment

Use the daylight suite without changing its fixtures, image ROIs, camera, or
lighting. The baseline is the prior daylight run's verified after-image, not
a render with the old blank-window fallback.

Place the renderer snapshots in a fresh output directory as before.py and
after.py. The driver refuses to reuse a baseline unless its renderer, image,
and staged scene match the prior manifest. The suite additionally verifies
asset hashes before and after rendering.

```text
python server/test/rendering/wood-floor/experiment.py OUTPUT PRIOR_DAYLIGHT_RUN BLENDER_EXE
python server/test/rendering/wood-floor/report.py OUTPUT
python server/test/rendering/locked-cycles-report.py OUTPUT
```

The first candidate uses the existing wood material, preserves its 1,800 mm
scan repeat and uses the saved board sizes, tint and finish. Only unambiguous
legacy oak layouts are recovered; explicitly authored materials retain
priority. On parquet, UV edge lengths identify historical board-axis swaps.

Each probe starts from that same candidate. They are **not cumulative**:

| Probe | One changed factor |
| --- | --- |
| Grain scale | Reduce scan repeat from 1,800 to 900 mm, sampling all registered wood maps together. No plank dimensions change. |
| Roughness | Multiply the final mapped surface roughness by 0.70. This includes the small joint mask in a running-bond layout. |
| Reflections | Add a clear-coat lobe (weight 0.35, coat roughness 0.18); leave base roughness, environment and lighting untouched. |

Floor metrics describe differences in the same floor pixels. Detail RMS is the
RMS of the difference from a two-pixel Gaussian blur in display-space luma.
It is not a quality score: noise, overly strong grain and incorrect joints can
also increase detail RMS. The V-Ray images are not pixel-registered ground truth.

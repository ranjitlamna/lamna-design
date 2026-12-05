# Locked interior daylight suite, v1

Benchmarks compare the renderer, not scene authoring. Do not edit the cameras,
materials, lighting, geometry, references, seed or quality between variants.
Version a new suite if changing the inputs. Automatic camera selection needs
a separate benchmark.

| Fixture | Role |
| --- | --- |
| Piccini kitchen, living room | Investigate unconfigured noon daylight in independent designs. |
| Original island, refined island | Explicit-environment regression guards. The refined island was previously tuned; it is not a holdout. |
| Small daylight room, dark glossy evening room | Reserved synthetic holdouts. No V-Ray equivalents; do not use for V-Ray similarity scores or tune the renderer against them. |

The portable JSON files are the benchmark inputs, not links to editable designs.
The lock records their SHA-256 digests, supplier assets, bundled lighting and
surface maps, and the exact reference photographs. Local copies of third-party
references must be available at their locked paths under server/uploads.
Missing or altered dependencies fail verification rather than changing the test.

With Python, Pillow, NumPy and Blender installed, run:

```text
python server/test/rendering/daylight-lock/run.py NEW_OUTPUT_DIR BEFORE_RENDERER.py AFTER_RENDERER.py BLENDER_EXECUTABLE
```

This stages locked inputs, renders the four reference-backed cases, verifies the
lock again, and emits comparison.jpg, manifest.json and deltas.json. CPU Cycles,
832 x 468, 48 samples, seed 17. Sheets preserve each original aspect ratio.
The two sealed scenes are staged but not opened for visual grading.

For the development cases, probe.blender.py takes CASE and MODE after Blender's
`--`, with DAYLIGHT_RUN set to the A/B output path and BLENDER_USE_CYCLES=1.
`rays` traces 15 straight camera sight lines per pane; it does not simulate GI.
`no-sky` removes the original world and window aperture lights but retains sun
and practicals. `no-reflections` suppresses the candidate exterior in reflected
paths but keeps it visible to the camera. diagnosis.py OUTPUT_DIR summarizes
the resulting images using documented normalized regions of interest.
Display-space measurements are comparisons within a pair, not lux readings.

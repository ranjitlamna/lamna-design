# Lighting proof checkpoint

Lighting proof is an explicit Cycles still quality, not a different lighting setup. It caps the path tracer at 12 samples and retains denoising and the requested dimensions. The standard final uses up to 128 samples. High detail takes precedence if both flags are received; panorama and EEVEE do not use the proof budget.

Tested on 2026-12-01 at 1920 x 1080, Cycles CPU, using serial native app jobs. Each pair used the same saved revision, room geometry, camera and lighting. Before evaluating the proof, lit and shadowed patches were selected from the existing benchmark images. The gate was at most half the final's elapsed time, no patch more than 10% off in mean display-linear luminance, and no misleading shift in visible light placement.

| Scene | Proof | Standard final | Worst patch difference |
| --- | ---: | ---: | ---: |
| Window-lit kitchen | 20.1 s | 153.5 s | 2.45% |
| Low-light wardrobe | 21.8 s | 156.5 s | 2.46% |
| Tuned island | 47.4 s | 179.9 s | 1.23% |

These are individual local runs, not a GPU or latency guarantee. A denoised proof can soften textures; use the final for material approval. No V-Ray reference was used as ground truth for these measurements. Full-size frames, API receipts and patch coordinates are in the local audit under `2026-12-01/lighting-proof-08`.

The companion `cycles-proof.blender.py` test checks budgets, dimensions and engine isolation. In two independent QA projects, selecting Lighting proof, saving room lighting, reopening the project and rendering from the panel produced native Cycles proofs. The same editor round trip now preserves physical glazing daylight in EEVEE too.

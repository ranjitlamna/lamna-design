# Unconfigured daylight exterior: first controlled run

Piccini and the fireplace living room both export windows with clear glazing.
Neither specifies a lighting HDRI, a separate backdrop, or exterior geometry
behind the tested rays. The old fallback was a uniform world color. It
illuminated the rooms but had no recognizable detail to see or reflect.

| Probe, 832 x 468 CPU Cycles, 48 samples | Piccini | Living room |
| --- | ---: | ---: |
| Camera rays hitting only the pane, then the world | 12/15 | 15/15 |
| Sampled floor mean display luma, original | 147.28 | 144.25 |
| Original with world and window sky sources disabled | 31.89 | 0.12 |
| Sampled floor mean, fixed renderer | 147.60 | 144.49 |
| Window luma standard deviation, original / fixed | 1.25 / 22.90 | 1.11 / 16.96 |
| Floor mean absolute RGB difference, exterior reflections on vs off | 0.58 | 0.42 |

All image measurements are 8-bit display units, not photometric readings.
The floor reflection difference is small; this is not a fix for wood BRDFs,
uneven exposure, or missing scene geometry. The three remaining Piccini rays
crossed furniture first. No ray hit exterior masonry after the pane.

The production fix supplies a stock exterior for visible/reflected paths of
unconfigured, windowed noon interiors, without replacing the diffuse sky or
sun. A stock courtyard is not a reconstruction of the reference building.
The refined island already uses an explicit HDRI and bypasses the fallback:
the maximum rerender difference was one 8-bit level. The two synthetic
holdouts remain reserved and were not used for these measurements.

# IES profile presets (Phase 11 — q6)

Drop vendor-supplied `.ies` files in this directory using the canonical names
listed below. The Blender renderer (`blender-render.py`) maps light-source
preset keys to these files. Cycles uses the measured distribution without
clipping it to the fixture's beam angle. EEVEE approximates the beam with a spot.
When a generic recessed downlight or track spot is rated in lumens and has no
profile file, Cycles models a symmetric beam with half peak intensity at half
the selected beam angle. Valid uploaded or installed photometry takes
precedence. Invalid files fall back to a spot. Profiles need `TILT=NONE` and
a complete candela table.

| Preset key         | File name                | Notes                                |
| ------------------ | ------------------------ | ------------------------------------ |
| `recessed-narrow`  | `recessed-narrow.ies`    | ~24° beam, ceiling downlight         |
| `recessed-wide`    | `recessed-wide.ies`      | ~60° beam, kitchen general lighting  |
| `wall-wash`        | `wall-wash.ies`          | Asymmetric wash, hospitality         |
| `spot-track`       | `spot-track.ies`         | ~18° focused track spot              |
| `cove-strip`       | `cove-strip.ies`         | Wide indirect strip                  |
| `pendant`          | `pendant.ies`            | ~70° decorative pendant              |

To add a new preset, register it in:

1. `server/src/services/blender-renderer.ts` (`IES_PRESETS` map)
2. `server/scripts/blender-render.py` (`ies_presets` dict)
3. Bundle the `.ies` file here.

Lamna does not ship third-party IES files; download them from the manufacturer
(Erco, iGuzzini, Philips, Hettich-Lighting) and drop them in.

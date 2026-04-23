# IES profile presets (Phase 11 — q6)

Drop vendor-supplied `.ies` files in this directory using the canonical names
listed below. The Blender renderer (`blender-render.py`) maps light-source
preset keys to these files. Missing files fall back to a plain SPOT light
with the preset's beam angle, so renders never abort on missing profiles.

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

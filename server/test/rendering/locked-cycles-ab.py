"""Compare two snapshots of blender-render.py on identical, frozen scene exports.

Run with host Python: locked-cycles-ab.py RUN_DIR BLENDER_EXE
RUN_DIR must contain before.py and after.py. Existing result frames are not overwritten.
"""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

SERVER = Path(__file__).resolve().parents[2]
RENDERER = SERVER / "scripts/blender-render.py"
CASES = ("vray-kitchen-neutral", "vray-kitchen-benchmark", "vray-benchmark", "vray-kitchen-neutral-refined")


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def render(snapshot):
    import bpy
    # Keep the renderer's resource root while executing immutable source.
    ns = {"__name__": "ab_renderer", "__file__": str(RENDERER)}
    exec(compile(snapshot.read_bytes(), str(snapshot), "exec"), ns)
    configure = ns["configure_render"]
    def locked(*args, **kwargs):
        configure(*args, **kwargs)
        s = bpy.context.scene
        s.render.resolution_percentage = 65
        s.cycles.samples = 48
        s.cycles.seed = 17
        s.cycles.use_animated_seed = False
    ns["configure_render"] = locked
    ns["main"]()


def measure(root, blender):
    manifest_path = root / "manifest.json"
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {"samples": 48, "resolutionPercent": 65, "seed": 17, "cases": {}}
    for name in CASES:
        case = root / name
        case.mkdir(exist_ok=True)
        source = SERVER / "uploads" / name / "scene.json"
        frozen = case / "scene.json"
        if not frozen.exists():
            shutil.copyfile(source, frozen)
        data = json.loads(frozen.read_bytes())
        external = {Path(f["supplier"]["file"]) for room in data["rooms"] for f in room.get("furniture", [])
                    if f.get("supplier", {}).get("file")}
        assets = {str(f): digest(f) if f.exists() else None for f in external}
        report = {"scene": digest(frozen), "supplierAssets": assets}
        manifest["cases"][name] = report
        for variant in ("before", "after"):
            snap = root / (variant + ".py")
            out = case / (variant + ".png")
            if out.exists():
                raise FileExistsError(out)
            env = dict(os.environ, BLENDER_USE_CYCLES="1", BLENDER_CYCLES_DEVICE="CPU", LAMNA_AB_SOURCE=str(snap))
            with (case / (variant + ".log")).open("w") as log:
                subprocess.run([blender, "-b", "-t", "6", "--python-exit-code", "1", "-P", __file__, "--",
                                "--scene", str(frozen), "--output", str(out), "--kind", "still_hd"],
                               env=env, stdout=log, stderr=subprocess.STDOUT, check=True)
            assert digest(frozen) == report["scene"] and all((digest(Path(f)) if Path(f).exists() else None) == h for f,h in assets.items())
            report[variant] = {"renderer": digest(snap), "image": digest(out)}
            (root / "manifest.json").write_text(json.dumps(manifest, indent=2))
            print(name, variant, "complete", flush=True)


if __name__ == "__main__":
    if os.environ.get("LAMNA_AB_SOURCE"):
        render(Path(os.environ["LAMNA_AB_SOURCE"]))
    else:
        if len(sys.argv)>3:
            selected = tuple(sys.argv[3:])
            if not set(selected).issubset(CASES):
                raise ValueError("Unknown benchmark scene")
            CASES = selected
        measure(Path(sys.argv[1]).resolve(), sys.argv[2])

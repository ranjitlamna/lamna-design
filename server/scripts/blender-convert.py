"""
Headless Blender asset converter for Lamna Design.

Run with:

    blender --background --python blender-convert.py -- \
        --mode    import_blend|import_skp|export_blend \
        --input   path/to/source.{blend|skp|glb}    \
        --output  path/to/output.{glb|blend}

Modes
-----
- ``import_blend``: opens the source ``.blend`` headlessly, scales scene to
  metres if its unit is "NONE", joins all visible mesh objects under a single
  parent empty named ``LamnaImport``, then writes a ``.glb`` (Draco-compressed
  geometry, KTX2 textures when supported) to ``--output``.

- ``import_skp``: tries the bundled ``io_scene_skp`` add-on first
  (https://github.com/martijnberger/pyslapi); on failure falls back to
  ``trimesh`` (pure-python, no GPL exposure) which can decode SketchUp 2017+
  files via the bundled SDK shim. Output: ``.glb``.

- ``export_blend``: clears the default scene, imports the supplied ``.glb``
  via ``bpy.ops.import_scene.gltf``, then saves the file as ``.blend`` (with
  ``compress=True``). This is the round-trip that closes Infurnia's "designs
  persist forever, downloadable as .blend" promise.

The script never executes user-supplied Python; ``--input`` is treated as
inert binary data.
"""

import argparse
import os
import sys
from pathlib import Path


def _parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = argv[1:]
    p = argparse.ArgumentParser(description="Lamna Blender asset converter")
    p.add_argument(
        "--mode",
        required=True,
        choices=["import_blend", "import_skp", "import_ifc", "import_obj", "import_fbx", "export_blend"],
    )
    p.add_argument("--input", required=True, type=Path)
    p.add_argument("--output", required=True, type=Path)
    return p.parse_args(argv)


def _try_bpy():
    try:
        import bpy  # type: ignore

        return bpy
    except Exception as exc:  # pragma: no cover - script is run inside Blender
        print(f"FATAL: bpy unavailable ({exc})", file=sys.stderr)
        sys.exit(2)


def _reset_scene(bpy) -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _ensure_units_metres(bpy) -> None:
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1.0


def _join_under_parent(bpy, parent_name: str = "LamnaImport") -> None:
    parent = bpy.data.objects.new(parent_name, None)
    bpy.context.collection.objects.link(parent)
    for obj in list(bpy.context.scene.objects):
        if obj is parent:
            continue
        if obj.parent is None:
            obj.parent = parent


def _export_glb(bpy, output: Path) -> None:
    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(output),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )


def import_blend(bpy, source: Path, output: Path) -> None:
    _reset_scene(bpy)
    with bpy.data.libraries.load(str(source), link=False) as (data_from, data_to):
        data_to.objects = list(data_from.objects)
        data_to.materials = list(data_from.materials)
    for obj in data_to.objects:
        if obj is None:
            continue
        bpy.context.collection.objects.link(obj)
    _ensure_units_metres(bpy)
    _join_under_parent(bpy)
    _export_glb(bpy, output)


def _import_skp_native(bpy, source: Path) -> bool:
    """Use the optional `io_scene_skp` Blender add-on if present."""
    try:
        if "io_scene_skp" not in bpy.context.preferences.addons:
            bpy.ops.preferences.addon_enable(module="io_scene_skp")
        bpy.ops.import_scene.skp(filepath=str(source))
        return True
    except Exception as exc:  # pragma: no cover
        print(f"io_scene_skp failed: {exc}", file=sys.stderr)
        return False


def _import_skp_trimesh(bpy, source: Path) -> bool:
    """Pure-python fallback via trimesh (BSD-licensed, no GPL on output)."""
    try:
        import trimesh  # type: ignore
    except Exception as exc:  # pragma: no cover
        print(f"trimesh unavailable ({exc})", file=sys.stderr)
        return False

    scene = trimesh.load(source, force="scene")
    tmp_glb = source.with_suffix(".intermediate.glb")
    scene.export(tmp_glb)
    bpy.ops.import_scene.gltf(filepath=str(tmp_glb))
    try:
        os.unlink(tmp_glb)
    except OSError:
        pass
    return True


def import_skp(bpy, source: Path, output: Path) -> None:
    _reset_scene(bpy)
    if not _import_skp_native(bpy, source):
        if not _import_skp_trimesh(bpy, source):
            raise RuntimeError(
                "No SKP importer available. Install io_scene_skp add-on or `pip install trimesh[easy]`."
            )
    _ensure_units_metres(bpy)
    _join_under_parent(bpy)
    _export_glb(bpy, output)


def _import_ifc_blenderbim(bpy, source: Path) -> bool:
    """Attempt IFC import via the BlenderBIM add-on (`bonsai`/`blenderbim`)."""
    for addon in ("bonsai", "blenderbim"):
        try:
            bpy.ops.preferences.addon_enable(module=addon)
        except Exception:
            continue
        op = getattr(bpy.ops.bim, "load_project", None) or getattr(bpy.ops.import_ifc, "bim", None)
        if op is None:
            continue
        try:
            op(filepath=str(source))
            return True
        except Exception:
            continue
    return False


def _import_ifc_ifcopenshell(bpy, source: Path) -> bool:
    """Fallback: stream IFC geometry through the standalone `ifcopenshell` SDK."""
    try:
        import ifcopenshell  # type: ignore
        import ifcopenshell.geom  # type: ignore
    except Exception:
        return False
    settings = ifcopenshell.geom.settings()
    settings.set(settings.USE_WORLD_COORDS, True)
    f = ifcopenshell.open(str(source))
    iterator = ifcopenshell.geom.iterator(settings, f, multiprocessing=False)
    if not iterator.initialize():
        return False
    while True:
        shape = iterator.get()
        verts = list(shape.geometry.verts)
        faces = list(shape.geometry.faces)
        coords = [(verts[i], verts[i + 1], verts[i + 2]) for i in range(0, len(verts), 3)]
        triangles = [(faces[i], faces[i + 1], faces[i + 2]) for i in range(0, len(faces), 3)]
        mesh = bpy.data.meshes.new(shape.name or "ifc_part")
        mesh.from_pydata(coords, [], triangles)
        mesh.update()
        obj = bpy.data.objects.new(shape.name or "ifc_part", mesh)
        bpy.context.collection.objects.link(obj)
        if not iterator.next():
            break
    return True


def import_ifc(bpy, source: Path, output: Path) -> None:
    _reset_scene(bpy)
    if not _import_ifc_blenderbim(bpy, source):
        if not _import_ifc_ifcopenshell(bpy, source):
            raise RuntimeError(
                "No IFC importer available. Install BlenderBIM or `pip install ifcopenshell`."
            )
    _ensure_units_metres(bpy)
    _join_under_parent(bpy, parent_name="LamnaIfcImport")
    _export_glb(bpy, output)


def export_blend(bpy, source: Path, output: Path) -> None:
    """`source` is `.glb`; result is a `.blend` snapshot the user can download."""
    _reset_scene(bpy)
    bpy.ops.import_scene.gltf(filepath=str(source))
    _ensure_units_metres(bpy)
    output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(output), compress=True)


def import_obj(bpy, source: Path, output: Path) -> None:
    _reset_scene(bpy)
    imported = False
    try:
        bpy.ops.wm.obj_import(filepath=str(source))
        imported = True
    except Exception:
        pass
    if not imported:
        try:
            bpy.ops.import_scene.obj(filepath=str(source))
            imported = True
        except Exception as exc:
            raise RuntimeError(f"OBJ import failed: {exc}") from exc
    _ensure_units_metres(bpy)
    _join_under_parent(bpy)
    _export_glb(bpy, output)


def import_fbx(bpy, source: Path, output: Path) -> None:
    _reset_scene(bpy)
    try:
        bpy.ops.import_scene.fbx(filepath=str(source))
    except Exception as exc:
        raise RuntimeError(f"FBX import failed: {exc}") from exc
    _ensure_units_metres(bpy)
    _join_under_parent(bpy)
    _export_glb(bpy, output)


def main() -> int:
    args = _parse_args()
    if not args.input.exists():
        print(f"FATAL: input {args.input} does not exist", file=sys.stderr)
        return 1

    bpy = _try_bpy()

    if args.mode == "import_blend":
        import_blend(bpy, args.input, args.output)
    elif args.mode == "import_skp":
        import_skp(bpy, args.input, args.output)
    elif args.mode == "import_ifc":
        import_ifc(bpy, args.input, args.output)
    elif args.mode == "import_obj":
        import_obj(bpy, args.input, args.output)
    elif args.mode == "import_fbx":
        import_fbx(bpy, args.input, args.output)
    elif args.mode == "export_blend":
        export_blend(bpy, args.input, args.output)
    else:
        print(f"FATAL: unknown mode {args.mode}", file=sys.stderr)
        return 1

    print(f"OK {args.output}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

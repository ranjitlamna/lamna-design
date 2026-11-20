"""
Headless Blender renderer for Lamna Design.

Run with:

    blender --background --python blender-render.py -- \
        --scene  path/to/scene.json \
        --output path/to/out.png  \
        --kind   still_4k|panorama_360

The scene JSON format:

{
  "rooms": [
    {
      "width": 4000, "depth": 3500, "height": 2700,
      "walls":   [ {"x":0,"z":0,"length":4000,"angleDeg":0,"thickness":120}, ... ],
      "modules": [ {"x":500,"z":300,"width":600,"height":720,"depth":580,
                     "rotation":0, "color":"#c69c6d"} , ... ],
      "lights":  [ {"x":2000,"z":1500,"y":2400,"power":600,"size":1.5,"color":"#fff8e8"}, ... ]
    }
  ],
  "lighting": {
    "hdri":      "studio_small_03_4k.exr",     // optional, looked up under HDRI_DIR
    "hdriStrength": 1.0,
    "sun": {                                   // optional sun light
      "azimuthDeg":   135,
      "elevationDeg": 35,
      "strength":     5.0,
      "color":        "#fff2d5"
    },
    "exposure": 0.0,
    "timeOfDay": "noon"                        // "dawn"|"noon"|"dusk"|"night" - convenience preset
  }
}

All units are millimetres; we convert to metres for Blender.

Environment overrides (read from os.environ):

  HDRI_DIR              - directory holding .hdr/.exr files referenced by name
  BLENDER_USE_CYCLES=1  - force Cycles even for stills (default: Eevee for stills,
                          Cycles for panoramas)
"""

import argparse
import json
import math
import os
import sys
from typing import Tuple

import bpy  # type: ignore  (provided by Blender runtime)


TIME_OF_DAY_PRESETS = {
    "dawn":  {"azimuthDeg":  90, "elevationDeg": 10, "strength": 2.0,
              "color": "#ffd0a0", "hdriStrength": 0.4, "exposure": -0.5},
    "noon":  {"azimuthDeg": 135, "elevationDeg": 60, "strength": 6.0,
              "color": "#ffffff", "hdriStrength": 1.0, "exposure":  0.0},
    "dusk":  {"azimuthDeg": 270, "elevationDeg": 12, "strength": 2.5,
              "color": "#ffb070", "hdriStrength": 0.5, "exposure": -0.3},
    "night": {"azimuthDeg": 315, "elevationDeg": -8, "strength": 0.4,
              "color": "#5070b0", "hdriStrength": 0.15, "exposure": -1.0},
}


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    p = argparse.ArgumentParser()
    p.add_argument("--scene", required=True)
    p.add_argument("--output", required=True)
    p.add_argument("--kind", default="still_4k")
    # Equirectangular width for panorama_360 / bake_view (height = width/2).
    # Must match RenderPanel + enqueueRender (4k / 6k / 8k).
    p.add_argument(
        "--pano-resolution",
        dest="pano_resolution",
        default="4k",
        choices=("4k", "6k", "8k"),
        help="Panorama horizontal resolution (2:1 equirectangular)",
    )
    # When set, the script builds the scene as usual but instead of
    # rendering it saves the current Blender file to `--output`. Closes
    # the "designs persist forever, downloadable as .blend" parity gap.
    p.add_argument("--save-blend", action="store_true")
    return p.parse_args(argv)


def hex_to_rgba(h: str):
    h = (h or "#cccccc").lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0
    return (r, g, b, 1.0)


def make_pbr_material(name: str, color_hex: str, roughness: float = 0.55, metallic: float = 0.0, albedo_path=None):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = hex_to_rgba(color_hex)
        if "Roughness" in bsdf.inputs:
            bsdf.inputs["Roughness"].default_value = roughness
        if "Metallic" in bsdf.inputs:
            bsdf.inputs["Metallic"].default_value = metallic
        if albedo_path and os.path.isfile(albedo_path):
            try:
                img = bpy.data.images.load(albedo_path)
                tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
                tex.image = img
                mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
            except Exception:
                pass
    return mat


def reset_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras, bpy.data.images, bpy.data.worlds):
        for item in list(block):
            try:
                block.remove(item)
            except Exception:
                pass
    bpy.context.scene.world = bpy.data.worlds.new("World")


def add_box(name, size_m, location_m, rotation_z=0.0, color="#dddddd", roughness=0.55, metallic=0.0, albedo=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location_m)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (size_m[0] / 2, size_m[1] / 2, size_m[2] / 2)
    obj.rotation_euler = (0, 0, rotation_z)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(make_pbr_material(f"{name}-mat", color, roughness, metallic, albedo_path=albedo))
    return obj


def build_scene(scene):
    rooms = scene.get("rooms") or []
    if not rooms:
        return (4.0, 3.0, 2.7)
    room = rooms[0]
    rw = float(room.get("width", 4000)) / 1000.0
    rd = float(room.get("depth", 3500)) / 1000.0
    rh = float(room.get("height", 2700)) / 1000.0

    add_box("Floor", (rw, rd, 0.02), (rw / 2, rd / 2, -0.01),
            color="#cbb18a", roughness=0.7)

    for i, w in enumerate(room.get("walls", [])):
        wx = float(w.get("x", 0)) / 1000.0
        wz = float(w.get("z", 0)) / 1000.0
        wl = float(w.get("length", 1000)) / 1000.0
        wt = float(w.get("thickness", 120)) / 1000.0
        ang = math.radians(float(w.get("angleDeg", 0)))
        cx = wx + math.cos(ang) * wl / 2
        cz = wz + math.sin(ang) * wl / 2
        add_box(
            f"Wall{i}",
            (wl, wt, rh),
            (cx, cz, rh / 2),
            rotation_z=ang,
            color=w.get("color") or "#e9e3d8",
            roughness=0.85,
        )

    for i, m in enumerate(room.get("modules", [])):
        mx = float(m.get("x", 0)) / 1000.0
        mz = float(m.get("z", 0)) / 1000.0
        mw = float(m.get("width", 600)) / 1000.0
        md = float(m.get("depth", 580)) / 1000.0
        mh = float(m.get("height", 720)) / 1000.0
        rot = math.radians(float(m.get("rotation", 0)))
        cy = float(m["y"]) / 1000.0 if m.get("y") is not None else mh / 2
        add_box(
            f"Mod{i}",
            (mw, md, mh),
            (mx + mw / 2, mz + md / 2, cy),
            rotation_z=rot,
            color=m.get("color") or "#a47551",
            roughness=float(m.get("roughness", 0.45)),
            metallic=float(m.get("metallic", 0.0)),
            albedo=m.get("albedo"),
        )

    # Per-room point/area lights described in JSON. Each light may declare an
    # `ies` preset key (q6); when set, we look up scripts/ies/<file> and load
    # it via a SPOT light's profile distribution, falling back to a plain SPOT
    # with the preset's beam angle if the .ies file is missing.
    ies_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ies")
    ies_presets = {
        "recessed-narrow": ("recessed-narrow.ies", 24),
        "recessed-wide":   ("recessed-wide.ies",   60),
        "wall-wash":       ("wall-wash.ies",       90),
        "spot-track":      ("spot-track.ies",      18),
        "cove-strip":      ("cove-strip.ies",     140),
        "pendant":         ("pendant.ies",         70),
    }
    for i, lt in enumerate(room.get("lights") or []):
        lx = float(lt.get("x", rw * 500)) / 1000.0
        lz = float(lt.get("z", rd * 500)) / 1000.0
        ly = float(lt.get("y", rh * 1000 - 100)) / 1000.0
        ies_key = (lt.get("ies") or "").strip().lower()
        if ies_key in ies_presets:
            ies_file, beam_deg = ies_presets[ies_key]
            bpy.ops.object.light_add(type="SPOT", location=(lx, lz, ly))
            light = bpy.context.active_object
            light.data.energy = float(lt.get("power", 600.0))
            light.data.color = hex_to_rgba(lt.get("color") or "#fff8e8")[:3]
            light.data.spot_size = math.radians(beam_deg)
            light.data.spot_blend = 0.25
            ies_path = os.path.join(ies_dir, ies_file)
            if os.path.exists(ies_path):
                try:
                    with open(ies_path, "r", encoding="utf-8", errors="ignore") as f:
                        ies_text = f.read()
                    text_block = bpy.data.texts.new(name="ies_%s_%d" % (ies_key, i))
                    text_block.from_string(ies_text)
                    if hasattr(light.data, "use_ies") and hasattr(light.data, "ies_text"):
                        light.data.use_ies = True
                        light.data.ies_text = text_block
                except Exception:
                    pass
            aim = lt.get("aim")
            if aim and isinstance(aim, dict):
                ax = float(aim.get("x", 0))
                ay = float(aim.get("y", -1))
                az = float(aim.get("z", 0))
                length = math.sqrt(ax * ax + ay * ay + az * az) or 1.0
                light.rotation_euler = (
                    math.atan2(-ax / length, -az / length),
                    0.0,
                    math.atan2(ay / length, math.sqrt(ax * ax + az * az) / length),
                )
        else:
            bpy.ops.object.light_add(type="AREA", location=(lx, lz, ly))
            light = bpy.context.active_object
            light.data.energy = float(lt.get("power", 600.0))
            light.data.size = float(lt.get("size", 1.5))
            light.data.color = hex_to_rgba(lt.get("color") or "#fff8e8")[:3]

    # Reflection probes (q6). EEVEE only — Cycles ignores LightProbes but we
    # add them anyway so the same scene file works either way.
    for j, pb in enumerate(room.get("reflectionProbes") or []):
        try:
            bpy.ops.object.lightprobe_add(
                type="CUBEMAP",
                location=(
                    float(pb.get("x", rw * 500)) / 1000.0,
                    float(pb.get("z", rd * 500)) / 1000.0,
                    float(pb.get("y", 1500)) / 1000.0,
                ),
            )
            probe = bpy.context.active_object
            probe.name = "ReflProbe_%d" % j
            size_m = max(float(pb.get("size", 4000)) / 1000.0, 0.5)
            probe.scale = (size_m, size_m, size_m)
            if hasattr(probe.data, "intensity"):
                probe.data.intensity = float(pb.get("intensity", 1.0))
            if hasattr(probe.data, "influence_distance"):
                probe.data.influence_distance = size_m
        except Exception:
            # Older Blender or LightProbe API change — fail soft so renders
            # never abort because of a missing op.
            pass

    return (rw, rd, rh)


def add_default_lighting_if_empty(rh):
    if any(o for o in bpy.data.objects if o.type == "LIGHT"):
        return
    bpy.ops.object.light_add(type="AREA", location=(0, 0, max(rh - 0.1, 1.0)))
    light = bpy.context.active_object
    light.data.energy = 600.0
    light.data.size = 3.0


def add_sun(sun_cfg):
    az = math.radians(float(sun_cfg.get("azimuthDeg", 135)))
    el = math.radians(float(sun_cfg.get("elevationDeg", 45)))
    bpy.ops.object.light_add(type="SUN", location=(0, 0, 10))
    sun = bpy.context.active_object
    sun.data.energy = float(sun_cfg.get("strength", 5.0))
    sun.data.angle = math.radians(0.53)
    sun.data.color = hex_to_rgba(sun_cfg.get("color") or "#ffffff")[:3]
    # Direction: convert azimuth/elevation to rotation. Sun shines along -Z by
    # default; we rotate it so -Z points toward (cos(az)cos(el), sin(az)cos(el), -sin(el)).
    sun.rotation_euler = (math.pi / 2 - el, 0, az)


def configure_world(scene):
    lighting = scene.get("lighting") or {}
    preset_name = (lighting.get("timeOfDay") or "noon").lower()
    preset = TIME_OF_DAY_PRESETS.get(preset_name, TIME_OF_DAY_PRESETS["noon"])
    merged = {**preset, **{k: v for k, v in lighting.items() if v is not None}}

    world = bpy.context.scene.world
    world.use_nodes = True
    nodes = world.node_tree.nodes
    links = world.node_tree.links
    for n in list(nodes):
        nodes.remove(n)
    output = nodes.new("ShaderNodeOutputWorld")
    bg = nodes.new("ShaderNodeBackground")
    links.new(bg.outputs["Background"], output.inputs["Surface"])
    bg.inputs["Strength"].default_value = float(merged.get("hdriStrength", 1.0))

    hdri_name = merged.get("hdri")
    hdri_dir = os.environ.get("HDRI_DIR", "")
    hdri_loaded = False
    if hdri_name and hdri_dir:
        hdri_path = os.path.join(hdri_dir, hdri_name)
        if os.path.exists(hdri_path):
            try:
                env_tex = nodes.new("ShaderNodeTexEnvironment")
                env_tex.image = bpy.data.images.load(hdri_path)
                links.new(env_tex.outputs["Color"], bg.inputs["Color"])
                hdri_loaded = True
                print(f"[blender-render] HDRI loaded: {hdri_path}", file=sys.stderr)
            except Exception as exc:
                print(f"[blender-render] HDRI load failed: {exc}", file=sys.stderr)
    if not hdri_loaded:
        # Sky-ish gradient fallback so renders don't go pitch black without an HDRI.
        bg.inputs["Color"].default_value = (0.55, 0.65, 0.78, 1.0)

    bpy.context.scene.view_settings.exposure = float(merged.get("exposure", 0.0))

    sun_cfg = merged.get("sun") or {
        "azimuthDeg":   merged.get("azimuthDeg", 135),
        "elevationDeg": merged.get("elevationDeg", 45),
        "strength":     merged.get("strength", 4.0),
        "color":        merged.get("color", "#ffffff"),
    }
    if sun_cfg.get("strength", 0) > 0:
        add_sun(sun_cfg)


def add_camera(kind, rw, rd, rh, camera=None):
    if camera and kind != "panorama_360":
        loc = tuple(float(x) for x in camera.get("pos", (-rw * 0.4, -rd * 0.6, rh * 0.9)))
        target = tuple(float(x) for x in camera.get("target", (rw / 2, rd / 2, rh / 3)))
        fov = float(camera.get("fovDeg", 45))
        bpy.ops.object.camera_add(location=loc)
        cam = bpy.context.active_object
        dx, dy, dz = (
            target[0] - loc[0],
            target[1] - loc[1],
            target[2] - loc[2],
        )
        yaw = math.atan2(dy, dx)
        pitch = math.atan2(dz, math.hypot(dx, dy))
        cam.rotation_euler = (math.pi / 2 - pitch, 0, yaw - math.pi / 2)
        try:
            cam.data.lens_unit = "FOV"
            cam.data.angle = math.radians(max(10.0, min(120.0, fov)))
        except Exception:
            pass
        bpy.context.scene.camera = cam
        return
    if kind == "panorama_360":
        loc = (rw / 2, rd / 2, 1.6)
        bpy.ops.object.camera_add(location=loc, rotation=(math.radians(90), 0, 0))
        cam = bpy.context.active_object
        cam.data.type = "PANO"
        try:
            cam.data.cycles.panorama_type = "EQUIRECTANGULAR"
        except Exception:
            pass
    else:
        loc = (-rw * 0.4, -rd * 0.6, rh * 0.9)
        bpy.ops.object.camera_add(location=loc)
        cam = bpy.context.active_object
        target = (rw / 2, rd / 2, rh / 3)
        dx, dy, dz = (
            target[0] - loc[0],
            target[1] - loc[1],
            target[2] - loc[2],
        )
        yaw = math.atan2(dy, dx)
        pitch = math.atan2(dz, math.hypot(dx, dy))
        cam.rotation_euler = (math.pi / 2 - pitch, 0, yaw - math.pi / 2)
    bpy.context.scene.camera = cam


def _pano_dims(pano_res: str) -> Tuple[int, int]:
    """Return (width, height) for 2:1 equirectangular pano."""
    if pano_res == "8k":
        return 8192, 4096
    if pano_res == "6k":
        return 6144, 3072
    return 4096, 2048


def configure_render(kind, output_path, pano_res: str = "4k"):
    scene = bpy.context.scene
    use_cycles = (kind == "panorama_360") or os.environ.get("BLENDER_USE_CYCLES") == "1"
    if use_cycles:
        scene.render.engine = "CYCLES"
        try:
            scene.cycles.samples = 96 if kind == "panorama_360" else 128
            scene.cycles.use_denoising = True
        except Exception:
            pass
        # Phase 12 — Cycles GPU rendering. When `BLENDER_CYCLES_DEVICE=GPU`
        # we walk the available compute devices in the user's preferences
        # and enable the first vendor we recognise (OPTIX > CUDA > HIP >
        # METAL > ONEAPI). Falls back to CPU silently if none are present.
        if os.environ.get("BLENDER_CYCLES_DEVICE", "").upper() == "GPU":
            try:
                prefs = bpy.context.preferences.addons["cycles"].preferences
                for backend in ("OPTIX", "CUDA", "HIP", "METAL", "ONEAPI"):
                    try:
                        prefs.compute_device_type = backend
                    except TypeError:
                        continue
                    devices = prefs.get_devices_for_type(backend) if hasattr(prefs, "get_devices_for_type") else []
                    enabled = 0
                    for d in devices:
                        d.use = True
                        if d.type != "CPU":
                            enabled += 1
                    if enabled > 0:
                        scene.cycles.device = "GPU"
                        print(f"[lamna] cycles GPU enabled via {backend} ({enabled} device(s))")
                        break
                else:
                    print("[lamna] no Cycles GPU device available — falling back to CPU")
            except Exception as e:  # pragma: no cover - depends on host
                print(f"[lamna] Cycles GPU init failed: {e}")
    else:
        engines = {e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items}
        scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = output_path
    if kind == "panorama_360":
        pw, ph = _pano_dims(pano_res)
        scene.render.resolution_x = pw
        scene.render.resolution_y = ph
    elif kind == "still_hd":
        scene.render.resolution_x = 1280
        scene.render.resolution_y = 720
    elif kind == "still_fhd":
        scene.render.resolution_x = 1920
        scene.render.resolution_y = 1080
    else:
        scene.render.resolution_x = 3840
        scene.render.resolution_y = 2160
    scene.render.resolution_percentage = 100
    try:
        scene.view_settings.view_transform = "Filmic"
        scene.view_settings.look = "Medium High Contrast"
    except Exception:
        pass


def main():
    args = parse_args()
    with open(args.scene, "r", encoding="utf-8") as f:
        scene_data = json.load(f)
    reset_scene()
    rw, rd, rh = build_scene(scene_data)
    configure_world(scene_data)
    add_default_lighting_if_empty(rh)
    add_camera(args.kind, rw, rd, rh, scene_data.get("camera"))
    os.makedirs(os.path.dirname(args.output) or ".", exist_ok=True)
    if args.save_blend:
        bpy.ops.wm.save_as_mainfile(filepath=args.output, compress=True)
        print(f"[blender-render] saved blend {args.output}", file=sys.stderr)
        return
    configure_render(args.kind, args.output, args.pano_resolution)
    bpy.ops.render.render(write_still=True)
    print(f"[blender-render] wrote {args.output}", file=sys.stderr)


if __name__ == "__main__":
    main()

"""Headless Blender script: convert raw 3D scans into web-ready Draco+WebP GLB.

Usage:
  blender --background --python tools/mesh-prep/convert_scan.py -- \
    <input_model> <output.glb> \
    [--preset mobile|desktop|hero] \
    [--max-tris N] \
    [--max-tex 1024|2048] \
    [--bake-normals] \
    [--render-poster out.webp] \
    [--report report.json]

Supported inputs: .obj, .ply, .fbx, .stl, .glb, .gltf, .blend
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
from pathlib import Path

import bpy  # type: ignore
from mathutils import Vector  # type: ignore

PRESETS = {
    "mobile": {"max_tris": 25_000, "max_tex": 1024, "webp_quality": 80, "draco_level": 6},
    "desktop": {"max_tris": 60_000, "max_tex": 2048, "webp_quality": 84, "draco_level": 6},
    "hero": {"max_tris": 100_000, "max_tex": 2048, "webp_quality": 88, "draco_level": 5},
}


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    script_args = argv[argv.index("--") + 1 :] if "--" in argv else []
    parser = argparse.ArgumentParser(description="Convert 3D scan to optimized web GLB")
    parser.add_argument("input", type=Path, help="Input 3D scan file")
    parser.add_argument("output", type=Path, help="Output .glb path")
    parser.add_argument("--preset", choices=PRESETS.keys(), default="mobile")
    parser.add_argument("--max-tris", type=int, default=None)
    parser.add_argument("--max-tex", type=int, default=None)
    parser.add_argument("--bake-normals", action="store_true", help="Bake tangent-space normal map from high-poly scan")
    parser.add_argument("--render-poster", type=Path, default=None, help="Optional parchment studio poster image")
    parser.add_argument("--report", type=Path, default=None, help="Optional JSON stats report")
    return parser.parse_args(script_args)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_model(path: Path) -> None:
    ext = path.suffix.lower()
    if ext == ".blend":
        bpy.ops.wm.open_mainfile(filepath=str(path))
    elif ext == ".obj":
        bpy.ops.wm.obj_import(filepath=str(path))
    elif ext == ".ply":
        bpy.ops.wm.ply_import(filepath=str(path))
    elif ext == ".stl":
        bpy.ops.wm.stl_import(filepath=str(path))
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=str(path))
    elif ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=str(path))
    else:
        raise ValueError(f"Unsupported input format: {ext}")


def count_tris(objs: list[bpy.types.Object]) -> int:
    total = 0
    for obj in objs:
        if obj.type != "MESH":
            continue
        mesh = obj.data
        mesh.calc_loop_triangles()
        total += len(mesh.loop_triangles)
    return total


def normalize_mesh(meshes: list[bpy.types.Object]) -> bpy.types.Object:
    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active

    # Apply transforms and remove duplicate/loose scan vertices
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=0.0005)
    bpy.ops.mesh.delete_loose()
    bpy.ops.object.mode_set(mode="OBJECT")

    # Center X/Y at origin, rest base on Z=0 for predictable <model-viewer> framing
    corners = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    min_x = min(v.x for v in corners)
    max_x = max(v.x for v in corners)
    min_y = min(v.y for v in corners)
    max_y = max(v.y for v in corners)
    min_z = min(v.z for v in corners)
    obj.location.x -= (min_x + max_x) * 0.5
    obj.location.y -= (min_y + max_y) * 0.5
    obj.location.z -= min_z
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
    return obj


def decimate_to_budget(obj: bpy.types.Object, target_tris: int) -> int:
    current = count_tris([obj])
    if current <= target_tris or current == 0:
        return current
    ratio = max(0.02, min(1.0, target_tris / current))
    mod = obj.modifiers.new(name="WebDecimate", type="DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    return count_tris([obj])


def bake_normal_map(high_obj: bpy.types.Object, low_obj: bpy.types.Object, size: int, out_dir: Path) -> None:
    """Bake tangent-space normals from high-poly scan onto decimated low-poly UV mesh."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 8

    # Ensure low-poly UV map
    bpy.ops.object.select_all(action="DESELECT")
    low_obj.select_set(True)
    bpy.context.view_layer.objects.active = low_obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.02)
    bpy.ops.object.mode_set(mode="OBJECT")

    normal_img = bpy.data.images.new("BakedNormal", width=size, height=size, alpha=False, float_buffer=False)
    normal_img.colorspace_settings.name = "Non-Color"

    mat = low_obj.data.materials[0] if low_obj.data.materials else bpy.data.materials.new("ScanMat")
    if not low_obj.data.materials:
        low_obj.data.materials.append(mat)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links

    tex_node = nodes.new("ShaderNodeTexImage")
    tex_node.image = normal_img
    nodes.active = tex_node

    bpy.ops.object.select_all(action="DESELECT")
    high_obj.select_set(True)
    low_obj.select_set(True)
    bpy.context.view_layer.objects.active = low_obj
    scene.render.bake.use_selected_to_active = True
    scene.render.bake.cage_extrusion = 0.05
    bpy.ops.object.bake(type="NORMAL")

    normal_path = out_dir / f"{low_obj.name}_normal.png"
    normal_img.filepath_raw = str(normal_path)
    normal_img.file_format = "PNG"
    normal_img.save()

    bsdf = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf:
        nmap = nodes.new("ShaderNodeNormalMap")
        links.new(tex_node.outputs["Color"], nmap.inputs["Color"])
        links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])


def downscale_textures(max_tex: int) -> list[dict[str, object]]:
    info = []
    for img in bpy.data.images:
        w, h = img.size
        if w == 0 or h == 0:
            continue
        longest = max(w, h)
        if longest > max_tex:
            scale = max_tex / longest
            new_w = max(256, int(round((w * scale) / 4)) * 4)
            new_h = max(256, int(round((h * scale) / 4)) * 4)
            img.scale(new_w, new_h)
            info.append({"name": img.name, "from": f"{w}x{h}", "to": f"{new_w}x{new_h}"})
        else:
            info.append({"name": img.name, "from": f"{w}x{h}", "to": f"{w}x{h}"})
    return info


def render_poster(obj: bpy.types.Object, out_path: Path) -> None:
    scene = bpy.context.scene
    scene.render.resolution_x = 960
    scene.render.resolution_y = 600
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.quality = 82

    world = bpy.data.worlds.new("ArchivalWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        # Warm parchment background matching KrokyHradistem palette (#EFE7D6)
        bg.inputs[0].default_value = (0.87, 0.80, 0.67, 1.0)
        bg.inputs[1].default_value = 0.9

    corners = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    center = sum(corners, Vector()) / 8.0
    radius = max((v - center).length for v in corners) or 1.0

    cam_data = bpy.data.cameras.new("PosterCam")
    cam = bpy.data.objects.new("PosterCam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = center + Vector((radius * 1.9, -radius * 2.1, radius * 1.25))
    direction = center - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam

    light_data = bpy.data.lights.new("KeyLight", type="SUN")
    light_data.energy = 2.6
    light = bpy.data.objects.new("KeyLight", light_data)
    scene.collection.objects.link(light)
    light.rotation_euler = (math.radians(48), math.radians(15), math.radians(-35))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(out_path)
    bpy.ops.render.render(write_still=True)


def main() -> None:
    args = parse_args()
    preset = PRESETS[args.preset]
    max_tris = args.max_tris or preset["max_tris"]
    max_tex = args.max_tex or preset["max_tex"]

    clear_scene()
    import_model(args.input)

    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh objects found in {args.input}")

    raw_bytes = args.input.stat().st_size
    tris_before = count_tris(meshes)
    main_obj = normalize_mesh(meshes)

    high_copy = None
    if args.bake_normals and tris_before > max_tris:
        high_copy = main_obj.copy()
        high_copy.data = main_obj.data.copy()
        bpy.context.scene.collection.objects.link(high_copy)

    tris_after = decimate_to_budget(main_obj, max_tris)

    if high_copy is not None:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        bake_normal_map(high_copy, main_obj, max_tex, args.output.parent)
        bpy.data.objects.remove(high_copy, do_unlink=True)

    tex_info = downscale_textures(max_tex)

    if args.render_poster:
        render_poster(main_obj, args.render_poster)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    main_obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(args.output),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=preset["webp_quality"],
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=preset["draco_level"],
        export_draco_position_quantization=14,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
    )

    out_bytes = args.output.stat().st_size
    report = {
        "input": str(args.input),
        "output": str(args.output),
        "preset": args.preset,
        "tris_before": tris_before,
        "tris_after": tris_after,
        "max_tex": max_tex,
        "textures": tex_info,
        "raw_bytes": raw_bytes,
        "glb_bytes": out_bytes,
        "savings_pct": round((1.0 - out_bytes / raw_bytes) * 100.0, 1) if raw_bytes else 0.0,
    }
    print(json.dumps(report, indent=2))
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()

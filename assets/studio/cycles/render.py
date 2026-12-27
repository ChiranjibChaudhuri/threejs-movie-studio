"""Background Cycles renderer for a Three.js Movie Studio daylight take."""

import bpy
import json
import math
import sys
import time
import subprocess
import os
from pathlib import Path
import numpy as np
from mathutils import Matrix, Vector

folder = Path(sys.argv[sys.argv.index("--") + 1])
cfg = json.loads((folder / "world.json").read_text())
assert cfg["version"] == 1
day = cfg["day"]
buf = np.memmap(str(folder / "world.bin"), dtype="u1", mode="r")


def array(span, cols=1, dtype="<f4"):
    a = np.frombuffer(buf, dtype=dtype, offset=span[0], count=span[1])
    return a.reshape((-1, cols)) if cols > 1 else a


bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = "CYCLES"
dev = cfg["device"]
gpu = "CPU"
if dev == "OPTIX":
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.refresh_devices()
    devices = [
        d for d in prefs.devices if d.type == "OPTIX" and "NVIDIA" in d.name.upper()
    ]
    if not devices:
        raise RuntimeError(
            "NVIDIA OptiX unavailable. Check driver and Blender build or select --device CPU explicitly."
        )
    for d in prefs.devices:
        d.use = d.type == "OPTIX" and d.id == devices[0].id
    gpu = devices[0].name
    sc.cycles.device = "GPU"
else:
    sc.cycles.device = "CPU"
print("Selected", dev, gpu, flush=True)
sc.render.resolution_x, sc.render.resolution_y = cfg["width"], cfg["height"]
sc.render.resolution_percentage = 100
sc.render.use_persistent_data = True
if dev == "OPTIX":
    sc.render.threads_mode = "FIXED"
    sc.render.threads = min(8, os.cpu_count() or 1)
sc.render.image_settings.file_format = "PNG"
sc.render.image_settings.color_mode = "RGB"
sc.render.image_settings.color_depth = "8"
sc.render.image_settings.compression = 12
sc.cycles.samples = cfg["samples"]
sc.cycles.max_bounces = cfg["bounces"]
sc.cycles.use_denoising = not cfg["raw"]
if sc.cycles.use_denoising:
    sc.cycles.denoiser = "OPENIMAGEDENOISE"
    sc.cycles.denoising_use_gpu = dev == "OPTIX"
    sc.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
sc.cycles.use_adaptive_sampling = cfg["samples"] >= 16
sc.cycles.adaptive_threshold = 0.013
sc.cycles.seed = 175
sc.view_settings.view_transform = "AgX"
sc.view_settings.exposure = math.log2(day["exposure"])
sc.world = bpy.data.worlds.new("Daylight")
if bpy.app.version < (5, 0, 0):
    sc.world.use_nodes = True
bg = sc.world.node_tree.nodes.get("Background")
bg.inputs[0].default_value = (0.37, 0.58, 0.947, 1)
bg.inputs[1].default_value = day["sky"] * 1.08

axis = Matrix.Rotation(math.pi / 2, 4, "X")
bpy.ops.object.light_add(type="SUN")
sun = bpy.context.object
sun.rotation_euler = (
    (axis.to_3x3() @ (-Vector(day["sun"]))).to_track_quat("-Z", "Y").to_euler()
)
sun.data.energy = day["power"]
sun.data.color = day["tint"]
sun.data.angle = 0.012
bpy.ops.object.camera_add()
cam = bpy.context.object
sc.camera = cam
cam.data.sensor_fit = "VERTICAL"
cam.data.clip_start = 0.045
cam.data.clip_end = 680
cam.data.dof.use_dof = cfg.get("lens", {}).get("aperture", 0) > 0


def material(attrs, tinted):
    role = attrs["role"]
    mat = bpy.data.materials.new(role)
    if bpy.app.version < (5, 0, 0):
        mat.use_nodes = True
    n = mat.node_tree.nodes
    link = mat.node_tree.links.new

    def node(k):
        return n.new("ShaderNode" + k)

    out = n.get("Material Output")
    bs = n.get("Principled BSDF")
    bs.inputs["Roughness"].default_value = attrs["rough"]
    bs.inputs["Metallic"].default_value = attrs["metal"]
    bs.inputs["Sheen Weight"].default_value = attrs["sheen"]
    src = node("RGB")
    src.outputs[0].default_value = (*attrs["color"], 1)
    color = src.outputs[0]
    if tinted:
        attr = node("Attribute")
        attr.attribute_name = "pigment"
        color = attr.outputs["Color"]
    if role == "sky":
        emit = node("Emission")
        link(color, emit.inputs[0])
        link(emit.outputs[0], out.inputs[0])
        mat.cycles.emission_sampling = "NONE"
        return mat
    # Surface detail stays anchored to the mesh. All scales are in local units.
    presets = {
        "water": (1.28, 0.105, 0.63),
        "rock": (5, 0.075, 0.52),
        "snow": (1.94, 0.17, 0.65),
        "soil": (22, 0.031, 0.84),
        "cloth": (225, 0.00064, 0.34),
        "bark": (10, 0.082, 0.84),
        "bank": (4, 0.12, 0.55),
        "ridge": (3, 0.16, 0.66),
        "skin": (510, 0.00013, 0.17),
    }
    if role in presets:
        scale, depth, strength = presets[role]
        coords = node("TexCoord")
        tex = node("TexNoise")
        tex.inputs["Scale"].default_value = scale
        tex.inputs["Detail"].default_value = 5
        tex.inputs["Roughness"].default_value = 0.68
        vec = coords.outputs["Object"]
        if role in ("bark", "water"):
            stretch = node("VectorMath")
            stretch.operation = "MULTIPLY"
            link(vec, stretch.inputs[0])
            stretch.inputs[1].default_value = (
                (4, 0.51, 4) if role == "bark" else (0.56, 2.7, 1)
            )
            vec = stretch.outputs[0]
        link(vec, tex.inputs["Vector"])
        bump = node("Bump")
        bump.inputs["Strength"].default_value = strength
        bump.inputs["Distance"].default_value = depth
        link(tex.outputs[0], bump.inputs["Height"])
        link(bump.outputs[0], bs.inputs["Normal"])
        tint = node("MixRGB")
        tint.blend_type = "MULTIPLY"
        tint.inputs[0].default_value = 0.24 if role == "cloth" else 0.52
        link(color, tint.inputs[1])
        contrast = node("ValToRGB")
        low, high = contrast.color_ramp.elements
        low.position = 0.31 if role in ("rock", "bark", "soil") else 0.22
        high.position = 0.63 if role in ("rock", "bark", "soil") else 0.81
        low.color = (0.025, 0.025, 0.025, 1)
        high.color = (1.26, 1.24, 1.21, 1)
        link(tex.outputs[0], contrast.inputs[0])
        link(contrast.outputs[0], tint.inputs[2])
        color = tint.outputs[0]
        rough = node("MapRange")
        rough.inputs["To Min"].default_value = max(0.022, attrs["rough"] - 0.19)
        rough.inputs["To Max"].default_value = min(0.99, attrs["rough"] + 0.12)
        link(tex.outputs[0], rough.inputs[0])
        link(rough.outputs[0], bs.inputs["Roughness"])
    link(color, bs.inputs["Base Color"])
    if role == "skin":
        bs.inputs["Subsurface Weight"].default_value = 0.23
        bs.inputs["Subsurface Scale"].default_value = 0.0015
    if role == "water":
        bs.inputs["IOR"].default_value = 1.333
        bs.inputs["Transmission Weight"].default_value = 0.11
        bs.inputs["Coat Weight"].default_value = 0.12
        bs.inputs["Coat Roughness"].default_value = 0.09
    surface = bs.outputs[0]
    if role in ("leaf", "petal", "forest"):
        trans = node("BsdfTranslucent")
        link(color, trans.inputs[0])
        mix = node("MixShader")
        mix.inputs[0].default_value = min(0.44, 0.17 + attrs["thin"])
        link(surface, mix.inputs[1])
        link(trans.outputs[0], mix.inputs[2])
        surface = mix.outputs[0]
    if role in ("bank", "ridge", "snow", "water", "forest"):
        path = node("LightPath")
        # Attenuate camera rays only. Reflections and bounce rays retain the real surface.
        dist = node("Math")
        dist.operation = "MULTIPLY"
        link(path.outputs["Ray Length"], dist.inputs[0])
        dist.inputs[1].default_value = -day["haze"] * (0.35 if role == "snow" else 0.68)
        exp = node("Math")
        exp.operation = "EXPONENT"
        link(dist.outputs[0], exp.inputs[0])
        amount = node("Math")
        amount.operation = "SUBTRACT"
        amount.inputs[0].default_value = 1
        link(exp.outputs[0], amount.inputs[1])
        visibility = node("Math")
        visibility.operation = "MULTIPLY"
        link(path.outputs["Is Camera Ray"], visibility.inputs[0])
        link(amount.outputs[0], visibility.inputs[1])
        haze = node("Emission")
        haze.inputs[0].default_value = (0.349, 0.549, 0.927, 1)
        haze.inputs[1].default_value = day["sky"]
        mix = node("MixShader")
        link(visibility.outputs[0], mix.inputs[0])
        link(surface, mix.inputs[1])
        link(haze.outputs[0], mix.inputs[2])
        surface = mix.outputs[0]
    link(surface, out.inputs[0])
    return mat


materials = {}
objects = []
wind = []


def mesh_for(r):
    geo = r["g"]
    attrs = r["surface"]
    name = r["name"]
    p = array(geo["pos"], 3)
    tri = (
        array(geo["indices"], 3, "<u4")
        if "indices" in geo
        else np.arange(len(p), dtype="i4").reshape((-1, 3))
    )
    normal = array(geo["normal"], 3) if "normal" in geo else None
    colors = (
        array(geo["color"], 3) * np.array(attrs["color"], dtype="f4")
        if r["vertex"] and "color" in geo
        else None
    )
    if "instances" in r:
        matrices = array(r["instances"], 16).reshape(-1, 4, 4).transpose(0, 2, 1)
        n = len(p)
        p = (
            np.einsum("ijk,nk->inj", matrices[:, :3, :3], p)
            + matrices[:, :3, 3][:, None, :]
        ).reshape((-1, 3))
        tri = (
            tri[None, :, :] + (n * np.arange(len(matrices), dtype="i4"))[:, None, None]
        ).reshape((-1, 3))
        if "tint" in r:
            base = (
                colors
                if colors is not None
                else np.tile(np.array(attrs["color"], dtype="f4"), (n, 1))
            )
            colors = (array(r["tint"], 3)[:, None, :] * base[None, :, :]).reshape(
                (-1, 3)
            )
        elif colors is not None:
            colors = np.tile(colors, (len(matrices), 1))
        normal = None
    g = bpy.data.meshes.new(name)
    g.vertices.add(len(p))
    g.vertices.foreach_set("co", p.ravel())
    g.loops.add(tri.size)
    g.loops.foreach_set("vertex_index", tri.astype("i4", copy=False).ravel())
    g.polygons.add(len(tri))
    g.polygons.foreach_set("loop_start", np.arange(0, tri.size, 3, dtype="i4"))
    g.polygons.foreach_set(
        "use_smooth", np.full(len(tri), not attrs["flat"], dtype=bool)
    )
    g.update()
    if (
        normal is not None
        and len(p) < 25000
        and not attrs["bend"]
        and not attrs["flat"]
        and not r["deformed"]
    ):
        g.normals_split_custom_set_from_vertices(normal.tolist())
    if colors is not None:
        layer = g.color_attributes.new(
            name="pigment", type="FLOAT_COLOR", domain="POINT"
        )
        rgba = np.ones((len(p), 4), dtype="f4")
        rgba[:, :3] = colors
        layer.data.foreach_set("color", rgba.ravel())
    if attrs["bend"] and day["wind"]:
        wind.append((g, p, array(geo["sway"]), attrs["bend"] * day["wind"]))
    return g, colors is not None


for r in cfg["records"]:
    attrs = r["surface"]
    role = attrs["role"]
    g, tinted = mesh_for(r)
    count = r["n"] if r["dynamic"] else 1
    batch = []
    for j in range(count):
        obj = bpy.data.objects.new(r["name"], g)
        sc.collection.objects.link(obj)
        if role == "sky":
            obj.visible_shadow = False
            obj.visible_diffuse = False
            obj.visible_transmission = False
            obj.visible_volume_scatter = False
        data = attrs
        if r["dynamic"] and "tint" in r:
            data = dict(
                attrs,
                color=(array(r["tint"], 3)[j] * np.array(attrs["color"])).tolist(),
            )
        key = (json.dumps(data), tinted)
        if key not in materials:
            materials[key] = material(data, tinted)
        if not g.materials:
            g.materials.append(materials[key])
        if r["dynamic"]:
            obj.material_slots[0].link = "OBJECT"
            obj.material_slots[0].material = materials[key]
        batch.append(obj)
    objects.append(batch)


def matrix(elements):
    return Matrix(np.asarray(elements).reshape((4, 4)).T.tolist())


previous = {}


def pose(view):
    cam.matrix_world = axis @ matrix(view["camera"])
    cam.data.lens = cam.data.sensor_height / (
        2 * math.tan(math.radians(view["fov"] / 2))
    )
    cam.data.dof.focus_distance = view["focus"]
    if cam.data.dof.use_dof:
        cam.data.dof.aperture_fstop = max(
            0.1, 0.001 * cam.data.lens / (2 * cfg["lens"]["aperture"])
        )
    for i, row in enumerate(array(view["transforms"], 16)):
        if str(i) not in view["instances"]:
            if i in previous and np.array_equal(previous[i], row):
                continue
            previous[i] = row
        base = axis @ matrix(row)
        if str(i) in view["instances"]:
            for obj, xf in zip(objects[i], array(view["instances"][str(i)], 16)):
                obj.matrix_world = base @ matrix(xf)
        else:
            objects[i][0].matrix_world = base
    # Rigid transforms can remain constant while a jaw, eyelid or elbow moves.
    for key, span in view["deformed"].items():
        g = objects[int(key)][0].data
        g.vertices.foreach_set("co", array(span))
        g.update()
    t = view["time"]
    for geo, rest, weights, amp in wind:
        x, y, z = rest.T
        v = np.sin(t * 2.13 - 0.94 * x + 1.74 * z) + 0.42 * np.sin(
            t * 4.16 + 3.5 * z + 1.23 * x
        )
        b = amp * (
            v * weights
            + 0.47 * np.sin(t * 1.03 - 0.33 * x + 0.46 * z) * np.clip(y - 0.45, 0, 3)
        )
        p = rest.copy()
        p[:, 0] += b
        p[:, 1] -= 0.16 * np.abs(b)
        p[:, 2] += 0.24 * b
        geo.vertices.foreach_set("co", p.ravel())
        geo.update()


def save_image(im, stem, linear):
    settings = sc.render.image_settings
    settings.file_format = "OPEN_EXR" if linear else "PNG"
    settings.color_depth = "16" if linear else "8"
    settings.color_mode = "RGB"
    im.save_render(str(folder / (stem + (".exr" if linear else ".png"))), scene=sc)


report = {
    "blender": bpy.app.version_string,
    "gpu": gpu,
    "device": dev,
    "frames": [],
    "materials": len(materials),
    "daylight": day,
}
last_poll = -100.0
report["telemetry"] = []


def check_heat():
    global last_poll
    if dev != "OPTIX" or time.monotonic() - last_poll < 5:
        return
    last_poll = time.monotonic()
    try:
        raw = subprocess.check_output(
            [
                "nvidia-smi",
                "--query-gpu=temperature.gpu,memory.used,clocks_event_reasons.sw_thermal_slowdown,clocks_event_reasons.hw_thermal_slowdown",
                "--format=csv,noheader,nounits",
            ],
            timeout=2,
            text=True,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        if len(raw.strip().splitlines()) != 1:
            return
        temp, vram, sw, hw = map(str.strip, raw.split(","))
        hot = "Active" in (sw, hw)
        report["telemetry"].append(
            dict(temperature=int(temp), usedMiB=int(vram), throttled=hot)
        )
        if hot:
            time.sleep(1.5)
    except (OSError, ValueError, subprocess.SubprocessError):
        return


for view in cfg["poses"]:
    if view["sub"] == 0:
        check_heat()
        start = time.perf_counter()
        update_seconds = render_seconds = 0
        name = str(view["output"]).zfill(6)
        if cfg["temporal"] > 1:
            acc = np.zeros(cfg["width"] * cfg["height"] * 4, dtype="f4")
    t0 = time.perf_counter()
    pose(view)
    t1 = time.perf_counter()
    update_seconds += t1 - t0
    result = bpy.ops.render.render(write_still=False)
    render_seconds += time.perf_counter() - t1
    if "FINISHED" not in result:
        raise RuntimeError("Render cancelled")
    im = bpy.data.images["Render Result"]
    if cfg["temporal"] > 1:
        save_image(im, "exposure", True)
        source = bpy.data.images.load(
            str(folder / "exposure.exr"), check_existing=False
        )
        pixels = np.empty_like(acc)
        source.pixels.foreach_get(pixels)
        bpy.data.images.remove(source)
        acc += pixels / cfg["temporal"]
        if view["sub"] + 1 < cfg["temporal"]:
            continue
        im = bpy.data.images.new(
            "Combined exposure",
            width=cfg["width"],
            height=cfg["height"],
            float_buffer=True,
        )
        im.pixels.foreach_set(acc)
        im.update()
    if cfg["exr"]:
        save_image(im, name, True)
    save_image(im, name, False)
    if cfg["temporal"] > 1:
        bpy.data.images.remove(im)
        (folder / "exposure.exr").unlink()
    elapsed = time.perf_counter() - start
    report["frames"].append(
        {
            "frame": view["output"],
            "seconds": elapsed,
            "update": update_seconds,
            "render": render_seconds,
            "finish": elapsed - update_seconds - render_seconds,
        }
    )
    (folder / "report.json").write_text(json.dumps(report, indent=2))
    print("Saved", name, round(elapsed, 3), "seconds", flush=True)

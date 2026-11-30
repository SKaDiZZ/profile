"""
Bake the loft's lighting and export it for the site.

Run after build_loft.py:  blender -b blender/loft.blend -P blender/bake_export.py -- [--samples N]

Bakes Cycles COMBINED light (diffuse + emission, no view-dependent gloss: the
'flat' look) into three atlases, swaps every baked object onto one unlit-ready
material per atlas, and exports public/models/loft.glb (compress it afterwards
with gltf-transform, then move the bakes to KTX2 with scripts/ktx-bakes.mjs; see README).
"""

import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(HERE, "out")
ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SAMPLES = int(ARGS[ARGS.index("--samples") + 1]) if "--samples" in ARGS else 384
ATLAS = {"ARCH": 4096, "FURN": 4096, "PROPS": 4096}

scn = bpy.context.scene


def gpu():
    scn.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for dev in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = dev
            prefs.get_devices()
            for d in prefs.devices:
                d.use = d.type != "CPU"
            scn.cycles.device = "GPU"
            print("bake device", dev)
            return
        except TypeError:
            continue


def objects_in(group):
    return [o for o in bpy.data.collections[group].objects if o.type == "MESH"]


def select_only(objs, active=None):
    bpy.ops.object.mode_set(mode="OBJECT") if bpy.context.object and bpy.context.object.mode != "OBJECT" else None
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or objs[0]


def apply_modifiers(objs):
    for o in objs:
        select_only([o])
        for m in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=m.name)


def join(objs, name):
    if not objs:
        return None
    select_only(objs, objs[0])
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    return o


def consolidate():
    # architecture: one shell, stair treads stay separate (they light up per career role)
    arch = objects_in("ARCH")
    join([o for o in arch if not o.name.startswith("STEP_")], "ARCH_shell")
    join(objects_in("FURN"), "FURN_all")
    # re-read the collection after every join: joined objects are removed
    join([o for o in objects_in("PROPS") if o.name.startswith(("car_", "PRJ_roarington"))], "PRJ_roarington")
    join([o for o in objects_in("PROPS") if o.name.startswith("PRJ_insurance")], "PRJ_insurance")
    join([o for o in objects_in("PROPS") if o.name.startswith("PRJ_weown")], "PRJ_weown")
    join([o for o in objects_in("PROPS") if o.name.startswith("JUKE_")], "JUKE_box")
    rest = [o for o in objects_in("PROPS") if not o.name.startswith(("PRJ_", "JUKE_"))]
    join(rest, "PROPS_decor")


def unwrap(group):
    objs = objects_in(group)
    for o in objs:
        me = o.data
        # keep the model's own UVs for its textures (render-active); bake into a new, active layer
        if not me.uv_layers:
            me.uv_layers.new(name="UVMap")
        render_uv = next((l for l in me.uv_layers if l.active_render), me.uv_layers[0])
        bake_uv = me.uv_layers.new(name="bake")
        me.uv_layers.active = bake_uv
        render_uv.active_render = True
    select_only(objs)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.0015, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(rotate=True, margin=0.0025)
    bpy.ops.object.mode_set(mode="OBJECT")


def bake(group):
    size = ATLAS[group]
    img = bpy.data.images.new(f"bake_{group}", size, size, alpha=False, float_buffer=True)
    objs = objects_in(group)
    for o in objs:
        for slot in o.material_slots:
            nt = slot.material.node_tree
            node = nt.nodes.new("ShaderNodeTexImage")
            node.name = "BAKE_TARGET"
            node.image = img
            for n in nt.nodes:
                n.select = False
            node.select = True
            nt.nodes.active = node
    select_only(objs)
    b = scn.render.bake
    b.use_pass_direct = True
    b.use_pass_indirect = True
    b.use_pass_diffuse = True
    b.use_pass_glossy = False
    b.use_pass_transmission = False
    b.use_pass_emit = True
    b.margin = 12
    b.margin_type = "EXTEND"
    print(f"baking {group} at {size}px, {SAMPLES} samples, {len(objs)} objects")
    bpy.ops.object.bake(type="COMBINED")
    # denoise the bake through the compositor
    img.filepath_raw = os.path.join(OUT, f"bake_{group}.exr")
    img.file_format = "OPEN_EXR"
    img.save()
    return img


def denoise_to_png(group):
    src = os.path.join(OUT, f"bake_{group}.exr")
    dst = os.path.join(OUT, f"bake_{group}.png")
    size = ATLAS[group]
    tmp = bpy.data.scenes.new(f"denoise_{group}")
    tmp.render.resolution_x = tmp.render.resolution_y = size
    tmp.render.resolution_percentage = 100
    tmp.view_settings.view_transform = scn.view_settings.view_transform
    tmp.view_settings.look = scn.view_settings.look
    tmp.view_settings.exposure = scn.view_settings.exposure
    tmp.render.image_settings.file_format = "PNG"
    tmp.render.image_settings.color_depth = "8"
    try:
        tree = bpy.data.node_groups.new(f"denoise_{group}", "CompositorNodeTree")
        tmp.compositing_node_group = tree
        nodes = tree.nodes
        i = nodes.new("CompositorNodeImage")
        i.image = bpy.data.images.load(src)
        dn = nodes.new("CompositorNodeDenoise")
        out = nodes.new("NodeGroupOutput")
        tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        tree.links.new(i.outputs["Image"], dn.inputs["Image"])
        tree.links.new(dn.outputs["Image"], out.inputs[0])
        tmp.render.use_compositing = True
        tmp.render.use_sequencer = False
        # a blank render pipeline: no camera needed for compositor-only output
        cam = bpy.data.objects.new(f"dncam_{group}", bpy.data.cameras.new(f"dncam_{group}"))
        tmp.collection.objects.link(cam)
        tmp.camera = cam
        tmp.render.engine = "BLENDER_WORKBENCH"
        tmp.render.filepath = dst
        bpy.ops.render.render(write_still=True, scene=tmp.name)
        print("denoised", dst)
    except Exception as e:
        print("denoise failed, saving raw bake:", e)
        img = bpy.data.images.load(src)
        scn.render.image_settings.file_format = "PNG"
        scn.render.image_settings.color_depth = "8"
        img.save_render(dst, scene=scn)  # applies the same view transform as the previews
    return dst


def swap_materials(group, png):
    img = bpy.data.images.load(png)
    mat = bpy.data.materials.new(f"BAKED_{group}")
    mat.use_nodes = True
    nt = mat.node_tree
    p = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = img
    nt.links.new(t.outputs["Color"], p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = 1.0
    for o in objects_in(group):
        o.data.materials.clear()
        o.data.materials.append(mat)
        # only the bake UVs ship
        me = o.data
        for layer in [l for l in me.uv_layers if l.name != "bake"]:
            me.uv_layers.remove(layer)
        me.uv_layers["bake"].active_render = True


def export():
    for o in list(bpy.data.collections["LIGHTS"].objects):
        bpy.data.objects.remove(o)
    path = os.path.join(ROOT, "public", "models", "loft.raw.glb")
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_image_format="WEBP",
        export_extras=True,
        export_apply=True,
        export_cameras=False,
        export_lights=False,
        export_texcoords=True,
        export_normals=False,
        export_materials="EXPORT",
    )
    print("exported", path)


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    gpu()
    scn.cycles.samples = SAMPLES
    scn.cycles.use_denoising = False
    for g in ("ARCH", "FURN", "PROPS"):
        apply_modifiers(objects_in(g))
    consolidate()
    for g in ("ARCH", "FURN", "PROPS"):
        unwrap(g)
        bake(g)
        png = denoise_to_png(g)
        swap_materials(g, png)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "loft_baked.blend"))
    export()

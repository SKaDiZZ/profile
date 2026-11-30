"""
Build Samir's night loft for the profile site.

Run headless:  blender -b -P blender/build_loft.py -- [--preview] [--bake] [--export]

Naming contract with the site (src/components/World.tsx):
  GLOW_*    emissive strips/bulbs: not baked, re-coloured as HDR so bloom catches them
  SCREEN_*  monitor faces: the site paints live canvases on them
  PIC_*     picture planes inside the gallery frames (origin story), clickable
  PRJ_*     project objects on the shelf wall, clickable
  STEP_*    stair treads, one per career role, light up on hover
  ANCHOR_*  empties where live content goes (avatar, splat cloud, CRT, city)
  CAM_n / LOOK_n  camera keyframes, one per page section
Everything else is baked (Cycles, combined light) into three atlases: ARCH, FURN, PROPS.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
TEX = os.path.join(HERE, "textures")
ROOT = os.path.dirname(HERE)
ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []

WARM = (1.0, 0.56, 0.26)  # ~2400K lamp light
ORANGE = (1.0, 0.30, 0.10)

# ----------------------------------------------------------------------------- setup


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scn = bpy.context.scene
    scn.unit_settings.system = "METRIC"
    world = bpy.data.worlds.new("Night")
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value = (0.010, 0.012, 0.022, 1)
    bg.inputs[1].default_value = 1.0
    scn.world = world
    return scn


def collection(name):
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


COLS = {}


def link(obj, group):
    for c in obj.users_collection:
        c.objects.unlink(obj)
    COLS[group].objects.link(obj)
    obj["bake_group"] = group
    return obj


# ----------------------------------------------------------------------------- materials

_img_cache = {}


def image(name):
    if name not in _img_cache:
        _img_cache[name] = bpy.data.images.load(os.path.join(TEX, name))
    return _img_cache[name]


def principled(mat):
    return next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def mat_color(name, color, rough=0.6, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = principled(m)
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    return m


def mat_tex(name, tex, scale=1.0, tint=(1, 1, 1), rough=0.6, normal=0.6):
    """Box-projected texture in object space, metres-based, so no UVs are needed for it."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = principled(m)
    coord = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (scale, scale, scale)
    nt.links.new(coord.outputs["Object"], mapping.inputs["Vector"])
    diff = nt.nodes.new("ShaderNodeTexImage")
    diff.image = image(f"{tex}_Diffuse.jpg")
    diff.projection = "BOX"
    diff.projection_blend = 0.25
    nt.links.new(mapping.outputs["Vector"], diff.inputs["Vector"])
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 1.0
    nt.links.new(diff.outputs["Color"], mix.inputs["A"])
    mix.inputs["B"].default_value = (*tint, 1)
    nt.links.new(mix.outputs["Result"], p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = rough
    try:
        nimg = nt.nodes.new("ShaderNodeTexImage")
        nimg.image = image(f"{tex}_nor_gl.jpg")
        nimg.image.colorspace_settings.name = "Non-Color"
        nimg.projection = "BOX"
        nimg.projection_blend = 0.25
        nt.links.new(mapping.outputs["Vector"], nimg.inputs["Vector"])
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal
        nt.links.new(nimg.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], p.inputs["Normal"])
    except Exception as e:  # normal map is a nicety
        print("normal map skipped", tex, e)
    return m


def mat_brick(name, scale=0.38, tint=(1, 1, 1)):
    """Brick with depth: colour multiplied by ambient occlusion (dark mortar), normal map plus a height-map
    bump on top. All of it ends up in the baked light, so it costs nothing at runtime."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = principled(m)
    coord = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (scale, scale, scale)
    nt.links.new(coord.outputs["Object"], mapping.inputs["Vector"])

    def tex(file, non_color=False):
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = image(file)
        if non_color:
            n.image.colorspace_settings.name = "Non-Color"
        n.projection = "BOX"
        n.projection_blend = 0.2
        nt.links.new(mapping.outputs["Vector"], n.inputs["Vector"])
        return n

    diff = tex("brick_wall_02_2k_Diffuse.jpg")
    ao = tex("brick_wall_02_AO.jpg", True)
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 0.85
    nt.links.new(diff.outputs["Color"], mix.inputs["A"])
    nt.links.new(ao.outputs["Color"], mix.inputs["B"])
    tint_mix = nt.nodes.new("ShaderNodeMix")
    tint_mix.data_type = "RGBA"
    tint_mix.blend_type = "MULTIPLY"
    tint_mix.inputs["Factor"].default_value = 1.0
    nt.links.new(mix.outputs["Result"], tint_mix.inputs["A"])
    tint_mix.inputs["B"].default_value = (*tint, 1)
    nt.links.new(tint_mix.outputs["Result"], p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = 0.92
    nor = tex("brick_wall_02_2k_nor_gl.jpg", True)
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 1.4
    nt.links.new(nor.outputs["Color"], nmap.inputs["Color"])
    disp = tex("brick_wall_02_Displacement.jpg", True)
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.65
    bump.inputs["Distance"].default_value = 0.03
    nt.links.new(disp.outputs["Color"], bump.inputs["Height"])
    nt.links.new(nmap.outputs["Normal"], bump.inputs["Normal"])
    nt.links.new(bump.outputs["Normal"], p.inputs["Normal"])
    return m


def mat_emit(name, color, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = principled(m)
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Emission Color"].default_value = (*color, 1)
    p.inputs["Emission Strength"].default_value = strength
    return m


# ----------------------------------------------------------------------------- geometry


def box(name, size, loc, mat, group, bevel=0.012, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        mod = o.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = "ANGLE"
    o.data.materials.append(mat)
    return link(o, group)


def cyl(name, r, h, loc, mat, group, verts=32, rot=(0, 0, 0), r2=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=h, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return link(o, group)


def sphere(name, r, loc, mat, group, subdiv=3):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=r, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return link(o, group)


def plane(name, size, loc, rot, mat, group):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = (size[0], size[1], 1)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(mat)
    return link(o, group)


def empty(name, loc):
    o = bpy.data.objects.new(name, None)
    o.location = loc
    o.empty_display_size = 0.2
    COLS["MARKERS"].objects.link(o)
    return o


def point(name, loc, power, color=WARM, radius=0.06):
    d = bpy.data.lights.new(name, "POINT")
    d.energy = power
    d.color = color
    d.shadow_soft_size = radius
    o = bpy.data.objects.new(name, d)
    o.location = loc
    COLS["LIGHTS"].objects.link(o)
    return o


def spot(name, loc, target, power, angle=50, color=WARM, radius=0.05, blend=0.6):
    d = bpy.data.lights.new(name, "SPOT")
    d.energy = power
    d.color = color
    d.spot_size = math.radians(angle)
    d.spot_blend = blend
    d.shadow_soft_size = radius
    o = bpy.data.objects.new(name, d)
    o.location = loc
    direction = Vector(target) - Vector(loc)
    o.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    COLS["LIGHTS"].objects.link(o)
    return o


def area(name, loc, target, power, size, color):
    d = bpy.data.lights.new(name, "AREA")
    d.energy = power
    d.color = color
    d.shape = "RECTANGLE"
    d.size = size[0]
    d.size_y = size[1]
    o = bpy.data.objects.new(name, d)
    o.location = loc
    direction = Vector(target) - Vector(loc)
    o.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    COLS["LIGHTS"].objects.link(o)
    return o


# ----------------------------------------------------------------------------- the loft

W, D, H = 12.0, 8.0, 6.0  # x -6..6, y -4..4 (front open at y=-4), z 0..6
MEZ_Z = 2.9
GLAZE_X, GLAZE_Z = -2.6, 1.9  # slanted factory glazing: from (x=-6, z=1.9) up to (x=-2.6, z=H)
MODELS = os.path.join(HERE, "models")


# ----------------------------------------------------------------------------- imported models


def import_model(path, name, group, loc, rot_z=0.0, size=None, height=None, scale=None, keep=None, drop=None, decimate=None, offset=None, keep_mat=None):
    """Import a glTF, keep/drop meshes by name (or material), join into one object, size it and place it on loc
    (base centre). With offset=(x, y, z) the model keeps its own origin and is only translated, so parts imported
    separately stay where they were relative to each other."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = []
    for o in new:
        if o.type != "MESH":
            continue
        label = f"{o.name} {o.parent.name if o.parent else ''}"
        if keep and not any(k in label for k in keep):
            continue
        if drop and any(d in label for d in drop):
            continue
        mats = [m.name for m in o.data.materials if m]
        if keep_mat and not any(k in mn for k in keep_mat for mn in mats):
            continue
        if drop and any(d in mn for d in drop for mn in mats):
            continue
        meshes.append(o)
    new_names = [o.name for o in new]
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    keep_name = obj.name
    for n in new_names:  # joined objects are already gone; drop the leftovers (empties, unused meshes)
        if n != keep_name and n in bpy.data.objects:
            bpy.data.objects.remove(bpy.data.objects[n])
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if decimate:
        mod = obj.modifiers.new("decimate", "DECIMATE")
        mod.ratio = decimate
        bpy.ops.object.modifier_apply(modifier=mod.name)
    dims = obj.dimensions
    k = scale or (size / max(dims.x, dims.y, dims.z) if size else (height / dims.z if height else 1.0))
    obj.scale = (k, k, k)
    obj.rotation_mode = "XYZ"  # the glTF importer leaves objects in quaternion mode, which ignores rotation_euler
    obj.rotation_euler = (0, 0, rot_z)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if offset is not None:
        obj.location = offset
    else:
        bb = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
        cx = (min(v.x for v in bb) + max(v.x for v in bb)) / 2
        cy = (min(v.y for v in bb) + max(v.y for v in bb)) / 2
        minz = min(v.z for v in bb)
        obj.location = (obj.location.x - cx + loc[0], obj.location.y - cy + loc[1], obj.location.z - minz + loc[2])
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
    obj.name = name
    tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    print(f"imported {name}: {tris} tris, size {tuple(round(x, 2) for x in obj.dimensions)}")
    return link(obj, group)


def glb_images(path):
    """Extract a GLB's embedded images (by image index) to files next to it; returns their paths."""
    import json, struct
    data = open(path, "rb").read()
    jlen = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20 : 20 + jlen])
    bin_start = 20 + jlen + 8
    out_dir = os.path.splitext(path)[0] + "_tex"
    os.makedirs(out_dir, exist_ok=True)
    paths = []
    for i, img in enumerate(gltf.get("images", [])):
        bv = gltf["bufferViews"][img["bufferView"]]
        blob = data[bin_start + bv.get("byteOffset", 0) : bin_start + bv.get("byteOffset", 0) + bv["byteLength"]]
        p = os.path.join(out_dir, f"image_{i}.png")
        open(p, "wb").write(blob)
        paths.append(p)
    return gltf, paths


def repaint_unlit(obj, path):
    """Models exported 'unlit' keep their colour in emissiveTexture, which Blender's importer drops:
    rebuild each material as a lit Principled BSDF with that texture as base colour, so baking lights it."""
    gltf, paths = glb_images(path)
    by_name = {m["name"]: m for m in gltf.get("materials", [])}
    for slot in obj.material_slots:
        m = slot.material
        src = by_name.get(m.name)
        tex = src and (src.get("emissiveTexture") or src.get("pbrMetallicRoughness", {}).get("baseColorTexture"))
        if not tex:
            continue
        image_index = gltf["textures"][tex["index"]]["source"]
        nt = m.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        img = nt.nodes.new("ShaderNodeTexImage")
        img.image = bpy.data.images.load(paths[image_index])
        nt.links.new(img.outputs["Color"], bsdf.inputs["Base Color"])
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        bsdf.inputs["Roughness"].default_value = 0.45
        m.surface_render_method = "DITHERED"
        print("repainted", m.name, "with image", image_index)


def railing(prefix, p0, p1, mat, height=1.0, spacing=0.11, post_every=1.2):
    """Posts, top rail, bottom rail and vertical bars between two base points (x, y, z); follows a slope."""
    a, b = Vector(p0), Vector(p1)
    run = b - a
    length = run.length
    flat = Vector((run.x, run.y, 0))
    yaw = math.atan2(flat.y, flat.x)
    pitch = math.atan2(run.z, flat.length)

    def rail(name, z_off, thick):
        mid = (a + b) / 2 + Vector((0, 0, z_off))
        bpy.ops.mesh.primitive_cube_add(size=1, location=mid)
        o = bpy.context.active_object
        o.name = name
        o.scale = (length, thick, thick)
        o.rotation_euler = (0, -pitch, yaw)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        o.data.materials.append(mat)
        link(o, "ARCH")

    rail(f"{prefix}_top", height, 0.045)
    rail(f"{prefix}_bottom", 0.1, 0.022)
    n_bars = max(2, int(length / spacing))
    for i in range(n_bars + 1):
        t = i / n_bars
        base = a + run * t
        box(f"{prefix}_bar_{i}", (0.012, 0.012, height - 0.1), (base.x, base.y, base.z + 0.1 + (height - 0.1) / 2), mat, "ARCH", bevel=0)
    n_posts = max(1, int(length / post_every))
    for i in range(n_posts + 1):
        t = i / n_posts
        base = a + run * t
        box(f"{prefix}_post_{i}", (0.04, 0.04, height + 0.02), (base.x, base.y, base.z + (height + 0.02) / 2), mat, "ARCH", bevel=0)


def recolor_leather(obj, color=(0.6, 0.3, 0.14), lift=10.0):
    """Turn a dark leather model into cognac leather: brighten its own texture (keeps the grain and creases),
    drop its saturation, then tint it."""
    for slot in obj.material_slots:
        m = slot.material
        nt = m.node_tree
        p = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not p or not p.inputs["Base Color"].is_linked:
            continue
        src = p.inputs["Base Color"].links[0].from_socket
        hsv = nt.nodes.new("ShaderNodeHueSaturation")
        hsv.inputs["Saturation"].default_value = 0.0
        hsv.inputs["Value"].default_value = lift
        nt.links.new(src, hsv.inputs["Color"])
        mul = nt.nodes.new("ShaderNodeMix")
        mul.data_type = "RGBA"
        mul.blend_type = "MULTIPLY"
        mul.inputs["Factor"].default_value = 1.0
        nt.links.new(hsv.outputs["Color"], mul.inputs["A"])
        mul.inputs["B"].default_value = (*color, 1)
        nt.links.new(mul.outputs["Result"], p.inputs["Base Color"])
        print("recoloured", m.name)


_BOOKS = []
SPINE_YAW = 0.0  # the set's books stand with thickness on x; 0 or pi decides which edge faces the room


def book_templates():
    """Append the Poly Haven book set once; every book is a template we copy into rows."""
    if not _BOOKS:
        path = os.path.join(MODELS, "ph", "decorative_book_set_01", "decorative_book_set_01.blend")
        with bpy.data.libraries.load(path) as (src, dst):
            dst.objects = [n for n in src.objects if n.startswith("book_")]
        for o in dst.objects:
            if o and o.type == "MESH":
                _BOOKS.append(o)
    return _BOOKS


def book_row(name, x0, x1, y, z, seed=0, group="PROPS", stack=True):
    """A shelf row of real books between x0 and x1, spines to the room, with an occasional flat stack."""
    books = book_templates()
    rnd = (seed * 7919 + 17) % 1000
    parts = []
    x = x0
    i = 0
    while x < x1 - 0.05:
        t = books[(rnd + i * 13) % len(books)]
        if stack and i == 4 + seed % 3:  # a short flat stack in the middle of the row
            h = 0.0
            for k in range(3):
                b = t.copy()
                b.data = t.data
                bpy.context.scene.collection.objects.link(b)
                b.rotation_euler = (0, math.pi / 2, math.radians(90 + (k * 7) % 11))
                b.location = (x + 0.12, y, z + h + 0.02)
                h += 0.035
                parts.append(b)
                t = books[(rnd + i * 13 + k + 1) % len(books)]
            x += 0.27
        else:
            b = t.copy()
            b.data = t.data
            bpy.context.scene.collection.objects.link(b)
            thick = t.dimensions.x
            lean = math.radians(8) if (i + seed) % 9 == 8 else 0.0
            b.rotation_euler = (0, lean, SPINE_YAW)  # thickness along the row, spine to the room
            b.location = (x + thick / 2, y, z)
            x += thick + 0.003
            parts.append(b)
        i += 1
    bpy.ops.object.select_all(action="DESELECT")
    for b in parts:
        b.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.make_single_user(object=True, obdata=True)
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    dec = o.modifiers.new("decimate", "DECIMATE")
    dec.ratio = 0.12  # books are boxes with cover art; the texture carries the detail
    bpy.ops.object.modifier_apply(modifier=dec.name)
    return link(o, group)


def jukebox(cx, cy, G):
    """A 50s-style jukebox: lacquered cabinet with an arched top, neon tubes round the arch and down
    the sides, a porthole record window with chrome ring, chrome-barred speaker grille, button strip.
    Cabinet parts are JUKE_* (baked, clickable); the tubes are GLOW_juke_* so the site can pulse them."""
    g = "PROPS"
    wood = mat_tex("PROPS_juke_wood", "oak_wood_planks", scale=2.5, tint=(0.6, 0.28, 0.13), rough=0.3)
    chrome = mat_color("PROPS_juke_chrome", (0.85, 0.85, 0.88), rough=0.12, metal=1.0)
    grille = mat_color("PROPS_juke_grille", (0.05, 0.04, 0.035), rough=0.9)
    glass = mat_color("PROPS_juke_glass", (0.06, 0.05, 0.05), rough=0.05)
    cream = mat_color("PROPS_juke_cream", (0.9, 0.84, 0.72), rough=0.5)
    wj, dj, hb = 0.86, 0.56, 0.95
    r = wj / 2
    front = cy - dj / 2
    box("JUKE_plinth", (wj + 0.05, dj + 0.05, 0.06), (cx, cy, 0.03), chrome, g, bevel=0.01)
    box("JUKE_body", (wj, dj, hb), (cx, cy, 0.06 + hb / 2), wood, g, bevel=0.03)
    cyl("JUKE_arch", r, dj, (cx, cy, 0.06 + hb), wood, g, verts=64, rot=(math.pi / 2, 0, 0))
    top = 0.06 + hb
    # porthole record window with a chrome ring and a record behind the glass
    cyl("JUKE_window", 0.27, 0.02, (cx, front - 0.005, top - 0.02), glass, g, verts=48, rot=(math.pi / 2, 0, 0))
    cyl("JUKE_record", 0.16, 0.005, (cx, front - 0.017, top - 0.02), grille, g, verts=40, rot=(math.pi / 2, 0, 0))
    cyl("JUKE_label", 0.05, 0.006, (cx, front - 0.02, top - 0.02), cream, g, verts=24, rot=(math.pi / 2, 0, 0))

    def ring(name, radius, minor, z, mat, group, half=False):
        bpy.ops.mesh.primitive_torus_add(major_radius=radius, minor_radius=minor, major_segments=64, minor_segments=10,
                                         location=(cx, front - 0.012, z), rotation=(math.pi / 2, 0, 0))
        o = bpy.context.active_object
        o.name = name
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
        if half:  # keep only the arch above the cabinet line
            bm = bmesh.new()
            bm.from_mesh(o.data)
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.001], context="VERTS")
            bm.to_mesh(o.data)
            bm.free()
        o.data.materials.append(mat)
        bpy.ops.object.shade_smooth()
        return link(o, group)

    ring("JUKE_window_ring", 0.28, 0.012, top - 0.02, chrome, g)
    ring("GLOW_juke_0", r - 0.02, 0.022, top, G["orange"], "GLOW", half=True)
    ring("GLOW_juke_1", r - 0.09, 0.016, top, G["led"], "GLOW", half=True)
    for i, sx in enumerate((-1, 1)):  # side tubes
        cyl(f"GLOW_juke_{2 + i}", 0.02, hb - 0.12, (cx + sx * (r - 0.02), front - 0.012, 0.06 + hb / 2), G["orange"], "GLOW", verts=12)
    # button strip and speaker grille with chrome bars
    box("JUKE_buttons", (0.6, 0.03, 0.07), (cx, front - 0.012, 0.64), cream, g, bevel=0.01)
    for i in range(8):
        cyl(f"JUKE_button_{i}", 0.012, 0.02, (cx - 0.245 + i * 0.07, front - 0.03, 0.64), chrome, g, verts=10, rot=(math.pi / 2, 0, 0))
    box("JUKE_grille", (0.62, 0.02, 0.4), (cx, front - 0.008, 0.36), grille, g, bevel=0.02)
    for i in range(7):
        box(f"JUKE_bar_{i}", (0.6, 0.012, 0.012), (cx, front - 0.02, 0.2 + i * 0.054), chrome, g, bevel=0)
    point("L_jukebox", (cx, front - 0.45, 1.0), 45, (1.0, 0.45, 0.18), radius=0.25)


def ph(asset):
    return os.path.join(MODELS, "ph", asset, f"{asset}.gltf")


def wall_poly(name, pts, mat, group):
    """A flat wall from a polygon of (x, y, z) points, facing into the room."""
    me = bpy.data.meshes.new(name)
    me.from_pydata(pts, [], [list(range(len(pts)))])
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.data.materials.append(mat)
    return link(o, group)


# ----------------------------------------------------------------------------- the loft


def build():
    M = {
        "floor": mat_tex("ARCH_oak", "oak_wood_planks", scale=0.4, tint=(0.95, 0.78, 0.6), rough=0.5, normal=0.4),
        "brick": mat_brick("ARCH_brick", scale=0.38, tint=(0.95, 0.8, 0.7)),
        "ceil": mat_tex("ARCH_planks", "brown_planks_03", scale=0.5, tint=(0.55, 0.45, 0.36), rough=0.9, normal=0.4),
        "tread": mat_tex("ARCH_tread", "oak_wood_planks", scale=1.2, tint=(1.0, 0.82, 0.62), rough=0.5),
        "steel": mat_color("ARCH_steel", (0.035, 0.033, 0.032), rough=0.45, metal=0.85),
        "slab": mat_color("ARCH_slab", (0.16, 0.15, 0.14), rough=0.8),
    }
    F = {
        "walnut": mat_tex("FURN_oak", "oak_wood_planks", scale=1.6, tint=(0.9, 0.72, 0.55), rough=0.45),
        "metal": mat_color("FURN_metal", (0.03, 0.03, 0.032), rough=0.4, metal=0.9),
        "rug": mat_tex("FURN_rug", "poly_wool_herringbone", scale=3.0, tint=(0.32, 0.3, 0.29), rough=1.0, normal=0.3),
        "black": mat_color("FURN_black", (0.03, 0.03, 0.032), rough=0.5),
        "linen": mat_color("FURN_linen", (0.86, 0.78, 0.66), rough=0.9),
        "paper": mat_color("FURN_paper", (0.9, 0.86, 0.78), rough=0.9),
        "backpanel": mat_color("FURN_backpanel", (0.05, 0.045, 0.04), 0.8),
    }
    P = {
        "card": [mat_color(f"PROPS_card{i}", c, rough=0.6) for i, c in enumerate(
            [(0.92, 0.9, 0.86), (1.0, 0.3, 0.1), (0.2, 0.22, 0.26), (0.85, 0.7, 0.45), (0.5, 0.55, 0.6), (0.95, 0.5, 0.3), (0.12, 0.12, 0.12)])],
        "block": mat_color("PROPS_block", (0.1, 0.16, 0.42), rough=0.3),
        "chrome": mat_color("PROPS_chrome", (0.8, 0.8, 0.82), rough=0.15, metal=1.0),
        "book": [mat_color(f"PROPS_book{i}", c, rough=0.8) for i, c in enumerate(
            [(0.45, 0.12, 0.08), (0.15, 0.2, 0.3), (0.78, 0.7, 0.55), (0.2, 0.28, 0.2), (0.75, 0.4, 0.18), (0.1, 0.1, 0.1), (0.62, 0.58, 0.52)])],
        "sleeve": [mat_color(f"PROPS_sleeve{i}", c, rough=0.7) for i, c in enumerate([(0.95, 0.4, 0.15), (0.85, 0.82, 0.75), (0.15, 0.25, 0.45)])],
        "ceramic": mat_color("PROPS_ceramic", (0.86, 0.82, 0.76), rough=0.4),
        "pedestal": mat_color("PROPS_pedestal", (0.08, 0.08, 0.085), rough=0.4),
    }
    G = {
        "led": mat_emit("GLOW_led", (1.0, 0.62, 0.32), 14),
        "orange": mat_emit("GLOW_orange", ORANGE, 12),
        "screen": mat_emit("SCREEN_mat", (0.55, 0.68, 1.0), 3.5),
        "bulb": mat_emit("GLOW_bulb", (1.0, 0.75, 0.5), 40),
    }

    # --- shell: plank floor, brick walls, slanted glazing on the left, timber ceiling
    plane("floor", (W, D), (0, 0, 0), (0, 0, 0), M["floor"], "ARCH")
    ceil_w = W / 2 - GLAZE_X
    plane("ceiling", (ceil_w, D), (GLAZE_X + ceil_w / 2, 0, H), (math.pi, 0, 0), M["ceil"], "ARCH")
    y0, y1 = -D / 2, D / 2
    wall_poly("wall_back", [(-W / 2, y1, 0), (W / 2, y1, 0), (W / 2, y1, H), (GLAZE_X, y1, H), (-W / 2, y1, GLAZE_Z)], M["brick"], "ARCH")
    wall_poly("wall_right", [(W / 2, y1, 0), (W / 2, y0, 0), (W / 2, y0, H), (W / 2, y1, H)], M["brick"], "ARCH")
    wall_poly("wall_left_low", [(-W / 2, y0, 0), (-W / 2, y1, 0), (-W / 2, y1, GLAZE_Z), (-W / 2, y0, GLAZE_Z)], M["brick"], "ARCH")
    # glazing frame: rafters up the slope, transoms across
    slope = math.atan2(H - GLAZE_Z, GLAZE_X + W / 2)
    length = math.hypot(GLAZE_X + W / 2, H - GLAZE_Z)
    mid = ((-W / 2 + GLAZE_X) / 2, 0, (GLAZE_Z + H) / 2)
    for i, yy in enumerate([y0 + 0.05 + k * (D - 0.1) / 6 for k in range(7)]):
        box(f"rafter_{i}", (length, 0.09, 0.14), (mid[0], yy, mid[2]), M["steel"], "ARCH", bevel=0.004, rot=(0, -slope, 0))
    for j in range(1, 5):
        t = j / 5
        x = -W / 2 + t * (GLAZE_X + W / 2)
        z = GLAZE_Z + t * (H - GLAZE_Z)
        box(f"transom_{j}", (0.07, D, 0.07), (x, 0, z), M["steel"], "ARCH", bevel=0.003)
    box("glaze_sill", (0.3, D, 0.12), (-W / 2 + 0.12, 0, GLAZE_Z), M["steel"], "ARCH", bevel=0.004)
    # timber/steel ceiling grid
    for i in range(6):
        x = GLAZE_X + 0.4 + i * (W / 2 - GLAZE_X - 0.6) / 5
        box(f"ceil_beam_x{i}", (0.16, D, 0.24), (x, 0, H - 0.12), M["steel"], "ARCH", bevel=0.003)
    for i in range(4):
        box(f"ceil_beam_y{i}", (W / 2 - GLAZE_X, 0.12, 0.16), ((GLAZE_X + W / 2) / 2, y0 + 1 + i * 2, H - 0.08), M["steel"], "ARCH", bevel=0.003)

    # --- steel mezzanine across the back (x -0.5..6, y 1.0..4)
    mx0, mx1, my0 = -0.5, W / 2, 1.0
    mw, md = mx1 - mx0, y1 - my0
    box("mezz_slab", (mw, md, 0.14), ((mx0 + mx1) / 2, (my0 + y1) / 2, MEZ_Z - 0.07), M["slab"], "ARCH", bevel=0.004)
    box("mezz_floor", (mw, md, 0.03), ((mx0 + mx1) / 2, (my0 + y1) / 2, MEZ_Z + 0.015), M["floor"], "ARCH", bevel=0)
    box("mezz_beam_front", (mw, 0.16, 0.34), ((mx0 + mx1) / 2, my0, MEZ_Z - 0.17), M["steel"], "ARCH", bevel=0.004)
    box("mezz_beam_side", (0.16, md, 0.34), (mx0, (my0 + y1) / 2, MEZ_Z - 0.17), M["steel"], "ARCH", bevel=0.004)
    for i in range(1, 4):
        box(f"mezz_joist_{i}", (0.1, md, 0.22), (mx0 + i * mw / 4, (my0 + y1) / 2, MEZ_Z - 0.25), M["steel"], "ARCH", bevel=0.003)
    for i, x in enumerate([mx0 + 0.08, 2.6]):
        box(f"column_web_{i}", (0.03, 0.2, MEZ_Z - 0.34), (x, my0 + 0.08, (MEZ_Z - 0.34) / 2), M["steel"], "ARCH", bevel=0)
        for s in (-1, 1):
            box(f"column_flange_{i}_{s}", (0.2, 0.025, MEZ_Z - 0.34), (x, my0 + 0.08 + s * 0.1, (MEZ_Z - 0.34) / 2), M["steel"], "ARCH", bevel=0)
    # railing: the same build on every run (front edge, open side, and down the stair)
    stair_top_x = 5.45 - 0.5
    railing("rail_front", (mx0, my0 + 0.02, MEZ_Z), (stair_top_x - 0.05, my0 + 0.02, MEZ_Z), M["steel"])
    railing("rail_side", (mx0 + 0.02, my0, MEZ_Z), (mx0 + 0.02, y1 - 0.05, MEZ_Z), M["steel"])
    box("GLOW_mezz_under", (mw - 0.4, 0.015, 0.012), ((mx0 + mx1) / 2, my0 + 0.1, MEZ_Z - 0.36), G["led"], "GLOW", bevel=0)

    # --- open steel stair along the right wall: 15 floating oak treads (~19 cm rise, a human step);
    #     the 7 career roles live on every other tread (STEP_0..6), all treads carry an LED strip
    sx, run_total, n_treads = 5.45, 4.2, 15
    rise = MEZ_Z / n_treads
    run = run_total / n_treads
    sy0 = my0 - run_total
    career = {1 + 2 * k: k for k in range(7)}  # tread index -> career role
    for i in range(n_treads):
        top = rise * (i + 1)
        ys = sy0 + i * run
        name = f"STEP_{career[i]}" if i in career else f"tread_{i}"
        led = f"GLOW_step_{career[i]}" if i in career else f"GLOW_tread_{i}"
        box(name, (0.95, run * 0.92, 0.05), (sx, ys + run * 0.5, top - 0.025), M["tread"], "ARCH", bevel=0.005)
        box(led, (0.9, 0.012, 0.01), (sx, ys + run * 0.04 + 0.01, top - 0.055), G["led"], "GLOW", bevel=0)
    stringer_len = math.hypot(run_total, MEZ_Z)
    ang = math.atan2(MEZ_Z, run_total)
    for i, xo in enumerate([-0.5, 0.5]):
        box(f"stringer_{i}", (0.03, stringer_len, 0.24), (sx + xo, sy0 + run_total / 2, MEZ_Z / 2 - 0.06), M["steel"], "ARCH", bevel=0, rot=(ang, 0, 0))
    # career wall: framed logos of the companies, climbing the brick in step with the stair
    #   (Toni Digital, OVRLAY, Roarington, WeOwn, Definity, Findustrial: bottom to top, like the career
    #   treads; each frame also steps up with the stair, so neighbours clear each other)
    logo_sizes = [(0.6, 0.45), (0.48, 0.48), (0.6, 0.45), (0.48, 0.48), (0.6, 0.45), (0.6, 0.45)]
    for k, (lw, lh) in enumerate(logo_sizes):
        ly = sy0 + 0.7 + k * 0.62
        lz = (ly - sy0) / run_total * MEZ_Z + 1.55
        box(f"logo_frame_{k}", (0.035, lw, lh), (W / 2 - 0.02, ly, lz), F["black"] if k % 2 else F["walnut"], "FURN", bevel=0.004)
        plane(f"LOGO_{k}", (lw - 0.06, lh - 0.06), (W / 2 - 0.041, ly, lz), (math.radians(90), 0, math.radians(-90)), mat_color(f"LOGO_mat_{k}", (0.1, 0.1, 0.1), 0.8), "GLOW")
    spot("L_logo_wash", (4.0, -1.2, 5.4), (W / 2, -1.2, 2.9), 260, angle=95, radius=0.3, blend=1.0)

    # same railing as the mezzanine, following the stair's slope on its open side
    railing("rail_stair", (sx - 0.5, sy0 + run * 0.5, rise), (sx - 0.5, my0 - run * 0.5, MEZ_Z), M["steel"])

    # --- living: rug, chesterfield, coffee table, ottoman, pillows, lounge chair, floor lamp, plants
    box("rug", (3.6, 2.6, 0.012), (0.3, -1.0, 0.006), F["rug"], "FURN", bevel=0.003)
    sofa = import_model(ph("sofa_02"), "sofa", "FURN", (0.3, -0.05, 0), size=2.3)
    recolor_leather(sofa)
    import_model(ph("throw_pillows_01"), "pillows", "FURN", (0.3, 0.05, 0.42), size=1.2, decimate=0.4)
    # modern coffee table at its real size (1.2 x 0.6 m, 0.39 m high: just under the sofa seat)
    import_model(ph("modern_coffee_table_01"), "coffee_table", "FURN", (0.3, -1.3, 0), rot_z=math.pi / 2, scale=1.0)
    ottoman = import_model(ph("Ottoman_01"), "ottoman", "FURN", (-1.25, -1.9, 0), size=0.75)
    recolor_leather(ottoman, color=(0.36, 0.2, 0.12), lift=7.0)
    import_model(ph("mid_century_lounge_chair"), "lounge_chair", "FURN", (-2.3, -0.7, 0), size=1.1)
    import_model(ph("potted_plant_02"), "plant_big", "FURN", (-3.2, -0.1, 0), size=1.35, decimate=0.08)
    import_model(ph("potted_plant_02"), "plant_stairs", "FURN", (4.2, -3.2, 0), size=1.15, decimate=0.08)
    # tall floor lamp by the lounge chair
    lx, ly = -2.95, -1.6
    cyl("lamp_base", 0.17, 0.03, (lx, ly, 0.015), F["metal"], "FURN")
    cyl("lamp_pole", 0.014, 1.55, (lx, ly, 0.8), F["metal"], "FURN", verts=12)
    cyl("lamp_shade", 0.07, 0.24, (lx + 0.04, ly + 0.04, 1.62), F["metal"], "FURN", verts=32, r2=0.22)
    sphere("GLOW_lamp_bulb", 0.045, (lx + 0.04, ly + 0.04, 1.56), G["bulb"], "GLOW", subdiv=2)
    point("L_floor_lamp", (lx + 0.04, ly + 0.04, 1.5), 200, WARM, radius=0.12)
    # industrial pendants over the living area
    for i, (px, py) in enumerate([(-0.5, -0.9), (1.2, -0.6)]):
        import_model(ph("hanging_industrial_lamp"), f"pendant_{i}", "FURN", (px, py, H - 1.55), size=1.45, decimate=0.25)
        sphere(f"GLOW_pendant_{i}", 0.05, (px, py, H - 1.48), G["bulb"], "GLOW", subdiv=2)
        spot(f"L_pendant_{i}", (px, py, H - 1.5), (px, py, 0), 800, angle=100, radius=0.1, blend=1.0)
    # key light for the living area: warm, soft, from the front ceiling onto sofa and coffee table
    spot("L_living_key", (0.9, -3.4, H - 0.4), (0.3, -0.7, 0.45), 900, angle=62, radius=0.5, blend=0.9)
    point("L_living_fill", (0.4, -2.6, 0.9), 35, (1.0, 0.62, 0.36), radius=0.6)
    # wall sconce over the stair

    # --- work desk under the mezzanine (Computer Workspace Pack by Manix3D)
    ws = os.path.join(MODELS, "workspace.glb")
    ws_off = (1.4 + 0.32, y1 - 0.62 - 0.22, 0)  # table centre (-0.32, 0.22) lands at (1.4, back wall - 0.62)
    import_model(ws, "desk", "FURN", None, scale=1.0, offset=ws_off,
                 keep=["Table", "Light", "Monitor", "Tastatura", "Mouse", "PC"], drop=["Screen_Final"], decimate=0.2)
    import_model(ws, "desk_chair", "FURN", None, scale=1.0, offset=ws_off, keep=["Chair"], decimate=0.09)
    # the monitor's own display mesh becomes the live screen
    scr = import_model(ws, "SCREEN_0", "GLOW", None, scale=1.0, offset=ws_off, keep_mat=["Screen_Final"])
    scr.data.materials.clear()
    scr.data.materials.append(G["screen"])
    jukebox(4.35, y1 - 0.42, G)
    import_model(ph("potted_plant_04"), "desk_plant", "PROPS", (2.35, y1 - 0.45, 0.76), size=0.3, decimate=0.25)
    box("GLOW_pc_strip", (0.012, 0.3, 0.01), (1.72, y1 - 0.25, 0.9), G["orange"], "GLOW", bevel=0)
    spot("L_desk", (1.2, y1 - 1.0, MEZ_Z - 0.4), (1.2, y1 - 0.5, 0.8), 140, angle=90, radius=0.2)

    # --- shelf wall on the back-left: black steel frame, oak boards, LED under every board
    sx0, sx1, sh_d = -5.6, -1.0, 0.42
    sy_ = y1 - sh_d / 2
    cols, rows = 4, 4
    cw = (sx1 - sx0) / cols
    rh = 0.8
    # the slanted glazing comes down over the left column: it stops at the third board (LOW_ROWS cubbies tall),
    # the rest of the frame stands a column in, so nothing runs up through the glass
    LOW_ROWS = 2
    sx0_hi = sx0 + cw

    def left_of(r):
        return sx0 if r <= LOW_ROWS else sx0_hi

    for r in range(rows + 1):
        z = 0.15 + r * rh
        bx0 = left_of(r)
        box(f"shelf_board_{r}", (sx1 - bx0, sh_d, 0.035), ((bx0 + sx1) / 2, sy_, z), F["walnut"], "FURN", bevel=0.003)
        if r > 0:
            box(f"GLOW_shelf_{r}", (sx1 - bx0 - 0.1, 0.012, 0.01), ((bx0 + sx1) / 2, sy_ - sh_d / 2 + 0.04, z - 0.028), G["led"], "GLOW", bevel=0)
    for c in range(cols + 1):
        x = sx0 + c * cw
        ph_ = (LOW_ROWS if c == 0 else rows) * rh + 0.2
        for yy in (sy_ - sh_d / 2 + 0.02, sy_ + sh_d / 2 - 0.02):
            box(f"shelf_post_{c}_{yy:.2f}", (0.03, 0.03, ph_), (x, yy, 0.1 + ph_ / 2), F["metal"], "FURN", bevel=0)
    low_h, hi_h = LOW_ROWS * rh, (rows - LOW_ROWS) * rh
    box("shelf_backpanel", (sx1 - sx0, 0.02, low_h), ((sx0 + sx1) / 2, y1 - 0.012, 0.15 + low_h / 2), F["backpanel"], "FURN", bevel=0)
    box("shelf_backpanel_top", (sx1 - sx0_hi, 0.02, hi_h), ((sx0_hi + sx1) / 2, y1 - 0.012, 0.15 + low_h + hi_h / 2), F["backpanel"], "FURN", bevel=0)

    def cubby(c, r):
        return sx0 + (c + 0.5) * cw, sy_, 0.15 + r * rh + 0.02

    # eye-level row: real books where the splat figurine and the card fan used to be
    x, y, z = cubby(0, 2)
    book_row("books_eye_0", x - cw / 2 + 0.08, x + cw / 2 - 0.08, y + 0.03, z, seed=21)
    x, y, z = cubby(1, 2)
    book_row("books_eye_1", x - cw / 2 + 0.08, x + 0.1, y + 0.03, z, seed=27, stack=False)
    import_model(ph("potted_plant_04"), "succulent_eye", "PROPS", (x + 0.32, y, z), size=0.26, decimate=0.1)
    x, y, z = cubby(2, 2)
    beetle = os.path.join(MODELS, "beetle.glb")
    car_obj = import_model(beetle, "PRJ_roarington", "PROPS", (x, y, z), size=0.78, drop=["Ground"])
    repaint_unlit(car_obj, beetle)
    x, y, z = cubby(3, 2)
    for i in range(3):  # WeOwn: a chain of blocks
        box(f"PRJ_weown_{i}", (0.15, 0.15, 0.15), (x - 0.19 + i * 0.19, y, z + 0.075), P["block"], "PROPS", bevel=0.01, rot=(0, 0, math.radians(i * 12)))
        if i < 2:
            cyl(f"PRJ_weown_link_{i}", 0.011, 0.06, (x - 0.095 + i * 0.19, y, z + 0.075), P["chrome"], "PROPS", rot=(0, math.pi / 2, 0), verts=8)
    for c in range(cols):
        for r in (0, 1, 3):
            if c == 0 and r > LOW_ROWS:
                continue  # no cubby there: under the glazing
            x, y, z = cubby(c, r)
            kind = (c + r) % 3
            if kind == 0:
                book_row(f"books_{c}_{r}", x - cw / 2 + 0.08, x + cw / 2 - 0.08, y + 0.03, z, seed=c * 4 + r)
            elif kind == 1:
                book_row(f"books_half_{c}_{r}", x + 0.05, x + cw / 2 - 0.08, y + 0.03, z, seed=c * 5 + r + 2, stack=False)
                for i in range(3):
                    box(f"sleeve_{c}_{r}_{i}", (0.31, 0.01, 0.31), (x - 0.38 + i * 0.03, y + 0.1 - i * 0.03, z + 0.155), P["sleeve"][i], "PROPS", bevel=0.002, rot=(math.radians(-8), 0, 0))
            else:
                import_model(ph("potted_plant_04"), f"succulent_{c}_{r}", "PROPS", (x - 0.2, y, z), size=0.26, decimate=0.1)
                sphere(f"orb_{c}_{r}", 0.06, (x + 0.25, y, z + 0.06), P["chrome"], "PROPS")

    # --- mezzanine: a low platform bed under the gallery wall
    bx, bw, bl = 2.75, 1.8, 2.15
    by = y1 - 0.06 - bl / 2
    fz = MEZ_Z + 0.03
    linen = mat_color("FURN_linen_white", (0.86, 0.83, 0.78), rough=0.95)
    duvet = mat_color("FURN_duvet", (0.8, 0.76, 0.7), rough=1.0)
    throw = mat_tex("FURN_throw", "poly_wool_herringbone", scale=4.0, tint=(0.62, 0.32, 0.16), rough=1.0, normal=0.4)
    box("bed_base", (bw, bl, 0.26), (bx, by, fz + 0.13), F["walnut"], "FURN", bevel=0.02)
    box("bed_headboard", (bw + 0.12, 0.08, 1.0), (bx, y1 - 0.05, fz + 0.5), F["walnut"], "FURN", bevel=0.02)
    box("bed_mattress", (bw - 0.08, bl - 0.08, 0.22), (bx, by + 0.02, fz + 0.37), linen, "FURN", bevel=0.07)
    d = box("bed_duvet", (bw + 0.02, bl * 0.72, 0.1), (bx, by - bl * 0.12, fz + 0.5), duvet, "FURN", bevel=0.05)
    sub_mod = d.modifiers.new("soft", "SUBSURF")
    sub_mod.levels = 2
    disp = d.modifiers.new("folds", "DISPLACE")
    tex = bpy.data.textures.new("folds", "CLOUDS")
    tex.noise_scale = 0.35
    disp.texture = tex
    disp.strength = 0.03
    box("bed_throw", (bw + 0.06, 0.42, 0.07), (bx, by - bl * 0.36, fz + 0.57), throw, "FURN", bevel=0.03)
    for i, px in enumerate([-0.42, 0.42]):
        box(f"bed_pillow_{i}", (0.68, 0.36, 0.17), (bx + px, y1 - 0.32, fz + 0.6), linen, "FURN", bevel=0.075, rot=(math.radians(-18), 0, 0))
    for i, sxn in enumerate([-1, 1]):
        nx = bx + sxn * (bw / 2 + 0.36)
        box(f"nightstand_{i}", (0.46, 0.4, 0.5), (nx, y1 - 0.26, fz + 0.25), F["walnut"], "FURN", bevel=0.012)
        cyl(f"bedlamp_base_{i}", 0.06, 0.24, (nx, y1 - 0.26, fz + 0.62), F["metal"], "FURN", verts=16)
        cyl(f"bedlamp_shade_{i}", 0.13, 0.17, (nx, y1 - 0.26, fz + 0.82), F["linen"], "FURN", verts=32, r2=0.1)
        sphere(f"GLOW_bedlamp_{i}", 0.03, (nx, y1 - 0.26, fz + 0.78), G["bulb"], "GLOW", subdiv=2)
        point(f"L_bedlamp_{i}", (nx, y1 - 0.26, fz + 0.8), 35, WARM, radius=0.08)
    book_row("books_nightstand", bx + bw / 2 + 0.18, bx + bw / 2 + 0.52, y1 - 0.18, fz + 0.5, seed=11, group="FURN", stack=False)
    box("mezz_rug", (2.8, 2.0, 0.012), (bx, by - 0.5, fz + 0.006), F["rug"], "FURN", bevel=0.003)
    import_model(ph("potted_plant_02"), "plant_mezz", "FURN", (5.55, 3.5, fz), size=1.0, decimate=0.08)

    # --- gallery above the headboard: two neat rows, alternating portrait / landscape, even gaps
    gap = 0.14
    portrait, landscape = (0.46, 0.6), (0.62, 0.46)
    rows_spec = [(5.18, [portrait, landscape] * 3), (4.48, [landscape, portrait] * 3)]
    frames = []
    for zc, sizes in rows_spec:
        total = sum(w for w, _ in sizes) + gap * (len(sizes) - 1)
        x = bx - total / 2
        for w, h in sizes:
            frames.append((x + w / 2, zc, w, h))
            x += w + gap
    for i, (fx, fz_, fw, fh) in enumerate(frames):
        fy = y1 - 0.03
        box(f"frame_{i}", (fw, 0.035, fh), (fx, fy, fz_), F["walnut"] if i % 3 else F["black"], "FURN", bevel=0.004)
        plane(f"mat_{i}", (fw - 0.05, fh - 0.05), (fx, fy - 0.019, fz_), (math.radians(90), 0, 0), F["paper"], "FURN")
        plane(f"PIC_{i}", (fw - 0.14, fh - 0.14), (fx, fy - 0.021, fz_), (math.radians(90), 0, 0), mat_color(f"PIC_mat_{i}", (0.5, 0.5, 0.5), 0.8), "GLOW")
    for i, gx in enumerate([bx - 1.3, bx, bx + 1.3]):
        box(f"picture_light_{i}", (0.5, 0.06, 0.04), (gx, y1 - 0.12, 5.66), F["metal"], "FURN", bevel=0.005)
        spot(f"L_gallery_{i}", (gx, y1 - 0.4, 5.6), (gx, y1, 4.6), 110, angle=85, radius=0.1)

    # --- night lighting: warm pools inside, cool moon + city glow through the glazing
    area("L_moon", (-9, 0, 9), (-3, 0, 2), 380, (6, 8), (0.5, 0.62, 1.0))
    area("L_city_glow", (-9.5, 0, 1.2), (-3, 0, 3.5), 160, (6, 2.5), (1.0, 0.55, 0.3))
    area("L_bounce", (1.5, 0, H - 0.3), (1.5, 0, 0), 130, (8, 6), (1.0, 0.66, 0.42))
    area("L_under_mezz", (2.7, 2.5, MEZ_Z - 0.45), (2.7, 2.5, 0), 60, (5, 2.4), (1.0, 0.64, 0.4))
    area("L_mezz", (2.7, 2.5, H - 0.4), (2.7, 2.5, MEZ_Z), 40, (5, 2.4), (1.0, 0.7, 0.48))
    point("L_fill", (0.5, -3.6, 3.2), 45, (1.0, 0.66, 0.42), radius=1.2)

    # --- live content anchors and camera keyframes (Blender coordinates, Z up)
    empty("ANCHOR_avatar", (2.05, -1.85, 0))
    empty("ANCHOR_city", (-20, 0, 0))
    keys = [
        ((0.7, -6.4, 1.65), (0.9, 0.2, 1.45)),    # 0 hero: the loft, Samir by the sofa
        ((0.0, -0.9, 1.8), (1.25, 3.7, 1.0)),     # 1 about: desk monitor right of the panel, jukebox at the edge
        ((-1.2, -0.9, 1.7), (-4.6, 4.0, 1.5)),    # 2 work: shelf wall
        ((0.75, -5.0, 2.4), (6.0, 2.25, 2.3)),    # 3 career: deep along the stair wall, logos right of the panel
        ((3.4, -3.6, 5.1), (-1.6, 1.6, 0.6)),     # 4 toolkit: over the whole loft from up front
        ((2.9, -1.6, 4.5), (1.35, 4.0, 4.55)),    # 5 origin: gallery over the bed
        ((-4.3, -0.6, 2.6), (-14.0, 0.4, 1.7)),   # 6 contact: at the glass, looking down at the city
    ]
    for i, (cpos, lpos) in enumerate(keys):
        empty(f"CAM_{i}", cpos)
        empty(f"LOOK_{i}", lpos)


# ----------------------------------------------------------------------------- render setup


def cycles(samples=64):
    scn = bpy.context.scene
    scn.render.engine = "CYCLES"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for dev in ("OPTIX", "CUDA"):
            try:
                prefs.compute_device_type = dev
                prefs.get_devices()
                for d in prefs.devices:
                    d.use = d.type != "CPU"
                scn.cycles.device = "GPU"
                print("cycles device", dev)
                break
            except TypeError:
                continue
    except Exception as e:
        print("GPU setup failed, CPU", e)
    scn.cycles.samples = samples
    scn.cycles.use_denoising = True
    scn.view_settings.view_transform = "AgX"
    scn.view_settings.exposure = 0.15
    scn.view_settings.look = "AgX - Base Contrast" if "AgX - Base Contrast" in [i.identifier for i in scn.view_settings.bl_rna.properties["look"].enum_items] else "None"


def preview(out_dir):
    scn = bpy.context.scene
    cycles(48)
    scn.render.resolution_x, scn.render.resolution_y = 960, 600
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 28
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    scn.collection.objects.link(cam)
    scn.camera = cam
    for i in range(32):
        c = bpy.data.objects.get(f"CAM_{i}")
        l = bpy.data.objects.get(f"LOOK_{i}")
        if not c or not l:
            break
        cam.location = c.location
        cam.rotation_euler = (l.location - c.location).to_track_quat("-Z", "Y").to_euler()
        scn.render.filepath = os.path.join(out_dir, f"key_{i}.png")
        bpy.ops.render.render(write_still=True)
        print("rendered", scn.render.filepath)


if __name__ == "__main__":
    scn = reset()
    for name in ("ARCH", "FURN", "PROPS", "GLOW", "LIGHTS", "MARKERS"):
        COLS[name] = collection(name)
    build()
    os.makedirs(os.path.join(HERE, "out"), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "loft.blend"))
    print("saved loft.blend")
    if "--preview" in ARGS:
        preview(os.path.join(HERE, "out"))

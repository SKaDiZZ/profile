"""Download the Poly Haven assets (CC0) the loft is built from: models into blender/models/ph/<id>/
(glTF, or .blend where no glTF exists) and textures into blender/textures/. Run with plain python3.

The two Sketchfab models are not downloadable by script (Sketchfab Standard license, login required):
put them in blender/models/ yourself as workspace.glb ("Computer Workspace Pack - FREE" by Manix3D) and
beetle.glb ("Stylized Car" by Split Studios)."""
import json, os, sys, urllib.request

ASSETS = sys.argv[1:] or [
    "sofa_02", "Ottoman_01", "industrial_coffee_table", "mid_century_lounge_chair", "throw_pillows_01",
    "hanging_industrial_lamp", "steel_frame_shelves_03", "potted_plant_02", "potted_plant_04",
    "book_encyclopedia_set_01",
]
BLEND_ONLY = ["decorative_book_set_01"]
# (texture id, maps, resolution); saved as <id>_<map>.jpg, or <id>_2k_<map>.jpg for 2k
TEXTURES = [
    ("oak_wood_planks", ["Diffuse", "nor_gl"], "1k"),
    ("brown_planks_03", ["Diffuse", "nor_gl"], "1k"),
    ("poly_wool_herringbone", ["Diffuse", "nor_gl"], "1k"),
    ("brick_wall_02", ["Diffuse", "nor_gl"], "2k"),
    ("brick_wall_02", ["AO", "Displacement"], "2k-plain"),
]
HERE = os.path.dirname(os.path.abspath(__file__))
UA = {"User-Agent": "profile-site-build"}

def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read()

def fetch_model(a, fmt):
    out = os.path.join(HERE, "models", "ph", a)
    os.makedirs(out, exist_ok=True)
    files = json.loads(get(f"https://api.polyhaven.com/files/{a}"))
    g = files[fmt]["1k"][fmt]
    open(os.path.join(out, f"{a}.{fmt}"), "wb").write(get(g["url"]))
    for rel, info in g.get("include", {}).items():
        p = os.path.join(out, rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        open(p, "wb").write(get(info["url"]))
    print("ok", a, fmt, len(g.get("include", {})), "files")


for a in ASSETS:
    fetch_model(a, "gltf")
if not sys.argv[1:]:
    for a in BLEND_ONLY:
        fetch_model(a, "blend")
    tex_dir = os.path.join(HERE, "textures")
    os.makedirs(tex_dir, exist_ok=True)
    for tid, maps, res in TEXTURES:
        files = json.loads(get(f"https://api.polyhaven.com/files/{tid}"))
        for m in maps:
            size = "2k" if res.startswith("2k") else res
            url = files[m][size]["jpg"]["url"]
            name = f"{tid}_2k_{m}.jpg" if res == "2k" else f"{tid}_{m}.jpg"
            open(os.path.join(tex_dir, name), "wb").write(get(url))
            print("ok texture", name)

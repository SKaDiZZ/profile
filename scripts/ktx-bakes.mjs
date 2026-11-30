// Encodes the loft's baked lighting as KTX2 (Basis ETC1S), at two sizes, and takes the bakes out of loft.glb.
// Run after every loft export, once loft.glb is optimized:   node scripts/ktx-bakes.mjs
//
// In:  blender/out/bake_{ARCH,FURN,PROPS}.png  (the lossless bakes, written by blender/bake_export.py)
//      public/models/loft.glb
// Out: public/models/bake_<GROUP>.ktx2       4096 px, for desktops
//      public/models/bake_<GROUP>-2k.ktx2    2048 px, for phones and low-memory devices
//      public/models/loft.glb                the same scene with its BAKED_* materials untextured; loft.tsx
//                                            loads the KTX2 set that suits the device and puts it back on
//
// Why: as WebP inside the GLB each 4096 atlas decodes to 64 MB of RGBA on the GPU (~270 MB for the three, with
// mipmaps), and uploads in one long hitch. ETC1S stays block-compressed on the GPU (BC1/BC7/ETC/ASTC, 8-21 MB
// each), ships its mipmaps, and measured closer to the lossless bake than the WebP did (41.2 vs 37.7 dB PSNR).
// UASTC measured higher still (43 dB) but is ~6 MB a texture: too much to download for a portfolio.
// Needs basisu (Basis Universal 2.x: `pacman -S basis-universal`).

import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";

const GLB = "public/models/loft.glb";
const BAKES = "blender/out";
const OUT = "public/models";
const GROUPS = ["ARCH", "FURN", "PROPS"];
const SIZES = [
  { suffix: "", px: 4096 },
  { suffix: "-2k", px: 2048 },
];

for (const g of GROUPS) {
  if (!existsSync(join(BAKES, `bake_${g}.png`))) throw new Error(`missing ${BAKES}/bake_${g}.png: run the bake first`);
}

for (const g of GROUPS) {
  for (const { suffix, px } of SIZES) {
    const out = join(OUT, `bake_${g}${suffix}.ktx2`);
    // ETC1S at its highest quality, sRGB, with a full mip chain (so nothing is generated at runtime)
    execFileSync(
      "basisu",
      ["-ktx2", "-q", "255", "-comp_level", "2", "-mipmap", "-srgb", "-resample", String(px), String(px),
       "-file", join(BAKES, `bake_${g}.png`), "-output_file", out],
      { stdio: ["ignore", "ignore", "inherit"] },
    );
    console.log(`${out}  ${(statSync(out).size / 1e6).toFixed(2)} MB`);
  }
}

// the GLB keeps its geometry and material names; the baked textures come off
await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
const doc = await io.read(GLB);
const before = statSync(GLB).size;
for (const mat of doc.getRoot().listMaterials()) {
  if (mat.getName().startsWith("BAKED_")) mat.setBaseColorTexture(null);
}
for (const tex of doc.getRoot().listTextures()) {
  if (tex.listParents().every((p) => p === doc.getRoot())) tex.dispose(); // nothing uses it any more
}
// drop extensions nothing needs now (EXT_texture_webp, once its textures are gone)
for (const ext of doc.getRoot().listExtensionsUsed()) {
  if (ext.extensionName === "EXT_texture_webp" && doc.getRoot().listTextures().length === 0) ext.dispose();
}
await io.write(GLB, doc);
console.log(`${GLB}  ${(before / 1e6).toFixed(2)} MB -> ${(statSync(GLB).size / 1e6).toFixed(2)} MB`);

// Builds public/models/loft-lines.bin: the loft's feature edges as line segments, shown (and traced in)
// while the full scene loads.  Run after every loft export:  node scripts/make-lines.mjs
//
// Format (little endian): float32 min[3], float32 max[3], uint32 count, then count * 6 uint16 (two
// endpoints, quantized over min..max). Segments are sorted so they grow out from the hero view's focus.

import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import * as THREE from "three";
import { writeFileSync } from "node:fs";

const SRC = "public/models/loft.glb";
const OUT = "public/models/loft-lines.bin";
const THRESHOLD_DEG = 40; // crease angle for an edge to count as a feature
const MIN_LEN = 0.05; // drop tiny segments (book pages, leaves)
const FOCUS = new THREE.Vector3(0.9, 1.45, -0.2); // LOOK_0: lines grow outward from here
const SKIP = /^(ANCHOR_|CAM_|LOOK_)/;

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(SRC);

const segs = [];
let meshes = 0;
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh || SKIP.test(node.getName())) continue;
  const m = new THREE.Matrix4().fromArray(node.getWorldMatrix());
  for (const prim of mesh.listPrimitives()) {
    const posA = prim.getAttribute("POSITION");
    if (!posA) continue;
    // positions may be quantized (normalized ints): getElement decodes them
    const n = posA.getCount();
    const xyz = new Float32Array(n * 3);
    const v = [0, 0, 0];
    for (let i = 0; i < n; i++) xyz.set(posA.getElement(i, v), i * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(xyz, 3));
    const idx = prim.getIndices();
    if (idx) g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx.getArray()), 1));
    g.applyMatrix4(m);
    const edges = new THREE.EdgesGeometry(g, THRESHOLD_DEG).getAttribute("position").array;
    for (let i = 0; i < edges.length; i += 6) {
      const a = [edges[i], edges[i + 1], edges[i + 2]];
      const b = [edges[i + 3], edges[i + 4], edges[i + 5]];
      if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < MIN_LEN) continue;
      segs.push([...a, ...b]);
    }
    meshes++;
  }
}

// grow outward from the focus, with a little jitter so it doesn't read as a perfect sphere
const dist = (s) => {
  const mx = (s[0] + s[3]) / 2, my = (s[1] + s[4]) / 2, mz = (s[2] + s[5]) / 2;
  return Math.hypot(mx - FOCUS.x, (my - FOCUS.y) * 1.4, mz - FOCUS.z);
};
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const keyed = segs.map((s) => [dist(s) + rnd() * 0.8, s]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);

const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
for (const s of keyed) for (let k = 0; k < 6; k++) {
  min[k % 3] = Math.min(min[k % 3], s[k]);
  max[k % 3] = Math.max(max[k % 3], s[k]);
}
const head = Buffer.alloc(28);
[...min, ...max].forEach((v, i) => head.writeFloatLE(v, i * 4));
head.writeUInt32LE(keyed.length, 24);
const body = new Uint16Array(keyed.length * 6);
keyed.forEach((s, i) => {
  for (let k = 0; k < 6; k++) {
    const a = k % 3;
    body[i * 6 + k] = Math.round(((s[k] - min[a]) / (max[a] - min[a] || 1)) * 65535);
  }
});
writeFileSync(OUT, Buffer.concat([head, Buffer.from(body.buffer)]));
console.log(`${meshes} primitives -> ${keyed.length} segments, ${(28 + body.byteLength) / 1024 | 0} KB -> ${OUT}`);

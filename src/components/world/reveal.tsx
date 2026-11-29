import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useProgress } from "@react-three/drei";
import { Effect } from "postprocessing";
import * as THREE from "three";
import { stage } from "../../lib/stage";
import { loftKeys } from "./loft";

/**
 * The intro. While the loft downloads, its outline (public/models/loft-lines.bin, made by
 * scripts/make-lines.mjs) traces itself in, growing out from the hero view with an orange leading edge.
 * When the scene is ready, RevealEffect swaps lines for the real render cell by cell: each 64 px cell
 * pops in coarse and sharpens 32 -> 16 -> 8 -> 4 -> 2 -> 1 px, sweeping out from the centre.
 */

const BASE = import.meta.env.BASE_URL.replace(/\/?$/, "/");
const TRACE_MIN = 1.3; // s: the lines never trace faster than this, even from cache
const REVEAL = 1.8; // s

const revealFrag = /* glsl */ `
  uniform sampler2D uLines;
  uniform float uP;
  uniform float uCell;

  float rnd(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  // 0 = still lines, 0..1 = resolving, 1 = the scene, for the cell holding this pixel
  float cellP(vec2 px) {
    vec2 cell = floor(px / uCell);
    vec2 c = (cell + 0.5) * uCell / resolution - 0.5;
    float d = length(c * vec2(resolution.x / resolution.y, 1.0));
    float start = rnd(cell) * 0.42 + d * 0.38;
    return clamp((uP * 1.3 - start) / 0.5, 0.0, 1.0);
  }

  void mainUv(inout vec2 uv) {
    vec2 px = uv * resolution;
    float l = cellP(px);
    if (l > 0.0 && l < 1.0) {
      float s = exp2(floor((1.0 - l) * 5.99)); // 32, 16, 8, 4, 2, 1
      uv = (floor(px / s) + 0.5) * s / resolution;
    }
  }

  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    float l = cellP(vUv * resolution);
    vec3 lines = texture2D(uLines, vUv).rgb;
    float shown = step(0.0001, l);
    // a just-revealed cell starts a touch hot, with its lines still on top, and settles
    vec3 scene = inputColor.rgb * (1.0 + (1.0 - l) * 0.45) + lines * (1.0 - l) * 0.7;
    outputColor = vec4(mix(lines, scene, shown), inputColor.a);
  }
`;

export class RevealEffect extends Effect {
  constructor() {
    super("RevealEffect", revealFrag, {
      uniforms: new Map<string, THREE.Uniform>([
        ["uLines", new THREE.Uniform(null)],
        ["uP", new THREE.Uniform(0)],
        ["uCell", new THREE.Uniform(64)],
      ]),
    });
  }
  set p(v: number) {
    this.uniforms.get("uP")!.value = v;
  }
  set lines(t: THREE.Texture | null) {
    this.uniforms.get("uLines")!.value = t;
  }
  set cell(px: number) {
    this.uniforms.get("uCell")!.value = px;
  }
}

const lineVert = /* glsl */ `
  attribute float aOrder;
  varying float vOrder;
  varying float vDepth;
  void main() {
    vOrder = aOrder;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
const lineFrag = /* glsl */ `
  uniform float uDrawn;
  uniform vec3 uBase;
  uniform vec3 uHead;
  varying float vOrder;
  varying float vDepth;
  void main() {
    if (vOrder > uDrawn) discard;
    float head = smoothstep(uDrawn - 0.06, uDrawn, vOrder) * step(uDrawn, 0.999);
    float near = clamp(1.45 - vDepth / 12.0, 0.22, 1.0); // far lines recede
    gl_FragColor = vec4(mix(uBase * near, uHead, head), 1.0);
  }
`;

async function loadLines(): Promise<THREE.BufferGeometry> {
  const buf = await (await fetch(`${BASE}models/loft-lines.bin`)).arrayBuffer();
  const head = new DataView(buf, 0, 28);
  const min = [0, 1, 2].map((i) => head.getFloat32(i * 4, true));
  const max = [3, 4, 5].map((i) => head.getFloat32(i * 4, true));
  const count = head.getUint32(24, true);
  const q = new Uint16Array(buf, 28, count * 6);
  const pos = new Float32Array(count * 6);
  const order = new Float32Array(count * 2);
  for (let i = 0; i < count * 6; i++) {
    const a = i % 3;
    pos[i] = min[a] + (q[i] / 65535) * (max[a] - min[a]);
  }
  for (let s = 0; s < count; s++) order[s * 2] = order[s * 2 + 1] = s / count;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aOrder", new THREE.BufferAttribute(order, 1));
  return g;
}

/** Draws the lines into an offscreen target for RevealEffect and runs the intro's clock. */
export function IntroLines({ fx, onDone }: { fx: RevealEffect; onDone: () => void }) {
  const { gl, camera, size } = useThree();
  // read the loader directly: a "world:ready" event can fire before this component listens (cache)
  const { progress, active } = useProgress();
  const reduced = stage().reduced;
  const st = useRef({ drawn: reduced ? 1 : 0, ready: false, readyAt: 0, p: 0, finished: false, hurry: false });

  const lines = useMemo(() => {
    const scene = new THREE.Scene();
    const mat = new THREE.ShaderMaterial({
      vertexShader: lineVert,
      fragmentShader: lineFrag,
      uniforms: {
        uDrawn: { value: st.current.drawn },
        uBase: { value: new THREE.Color(0.62, 0.56, 0.48) },
        uHead: { value: new THREE.Color("#ff4d1a").multiplyScalar(1.3) },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const rt = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType });
    return { scene, mat, rt };
  }, []);

  useEffect(() => {
    let dead = false;
    let seg: THREE.LineSegments | null = null;
    loadLines()
      .then((g) => {
        if (dead) return g.dispose();
        seg = new THREE.LineSegments(g, lines.mat);
        seg.frustumCulled = false;
        lines.scene.add(seg);
      })
      .catch((err) => console.warn("[intro] no lines", err));
    // the visitor has stepped in: don't make them wait on the rest of the show
    const hurry = () => (st.current.hurry = true);
    window.addEventListener("world:entered", hurry);
    fx.lines = lines.rt.texture;
    fx.p = 0;
    return () => {
      dead = true;
      window.removeEventListener("world:entered", hurry);
      if (seg) seg.geometry.dispose();
      lines.mat.dispose();
      lines.rt.dispose();
      fx.lines = null;
    };
  }, [fx, lines]);

  useEffect(() => {
    const dpr = gl.getPixelRatio();
    lines.rt.setSize(Math.round(size.width * dpr), Math.round(size.height * dpr));
    fx.cell = Math.round(64 * Math.min(2, dpr));
  }, [gl, size, lines, fx]);

  useFrame(({ clock }, dt) => {
    const s = st.current;
    if (s.finished) return;
    if (!s.ready && !active && progress >= 100 && loftKeys.length > 0) s.ready = true;
    // trace with the download, never faster than TRACE_MIN
    if (reduced || (s.hurry && s.ready)) s.drawn = 1;
    else {
      const target = s.ready ? 1 : 0.12 + 0.88 * (progress / 100);
      s.drawn = Math.max(s.drawn, Math.min(target, s.drawn + Math.min(dt, 0.1) / TRACE_MIN));
    }
    lines.mat.uniforms.uDrawn.value = s.drawn;

    // once loaded and fully traced: pixel in the scene
    if (s.ready && s.drawn >= 0.999) {
      if (!s.readyAt) s.readyAt = clock.elapsedTime + (s.hurry ? 0.05 : 0.25); // let the texture uploads pass
      if (clock.elapsedTime > s.readyAt) {
        s.p = Math.min(1, s.p + Math.min(dt, 0.1) / (reduced ? 0.35 : s.hurry ? 0.6 : REVEAL));
        fx.p = s.p;
        if (s.p >= 1) {
          s.finished = true;
          onDone();
          return;
        }
      }
    }

    gl.setRenderTarget(lines.rt);
    gl.setClearColor(0x000000, 1);
    gl.clear();
    gl.render(lines.scene, camera);
    gl.setRenderTarget(null);
  });

  return null;
}

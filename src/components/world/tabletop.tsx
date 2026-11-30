import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { stage } from "../../lib/stage";
import { ORANGE, radialTexture } from "./util";

/**
 * Work in progress on the coffee table, so the sofa reads as where he's been working: an open laptop
 * facing his seat (stickers on the lid for the room to see), a notebook open on a sketch with a pen on
 * it, and an orange mug of coffee with steam curling off it. Live geometry on the baked table, lit by a
 * fixed warm key light that matches the living-area spot. Reduced motion: the steam holds still.
 */

const TOP = 0.39; // the table top (three.js coords: x -0.3..0.9, z 1.0..1.6)
const KEY = new THREE.Vector3(0.25, 0.85, 0.55).normalize(); // the living-area spot, front and above
const WARM = new THREE.Color(1.0, 0.86, 0.72);
const MONO = "'Geist Mono Variable', 'Geist Mono', ui-monospace, monospace";

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Shaded by the fixed key light, so small props read solid without adding lights to the scene. */
function lit(color: THREE.ColorRepresentation, map?: THREE.Texture, gloss = 0) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uMap: { value: map ?? null },
      uUseMap: { value: map ? 1 : 0 },
      uKey: { value: KEY },
      uWarm: { value: WARM },
      uGloss: { value: gloss },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vView;
      void main() {
        vUv = uv;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vView = normalize(cameraPosition - w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform sampler2D uMap;
      uniform float uUseMap;
      uniform vec3 uKey;
      uniform vec3 uWarm;
      uniform float uGloss;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vView;
      void main() {
        vec3 base = uUseMap > 0.5 ? texture2D(uMap, vUv).rgb : uColor;
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        float key = max(dot(n, uKey), 0.0);
        float spec = pow(max(dot(reflect(-uKey, n), normalize(vView)), 0.0), 40.0) * uGloss;
        gl_FragColor = vec4((base * (0.26 + 0.74 * key) + spec) * uWarm, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/* ------------------------------------------------------------------ textures */

function screenTexture() {
  // an editor, dark theme: line numbers, code in a few colours, the cursor's line lit
  return canvasTex(512, 330, (g) => {
    g.fillStyle = "#101114";
    g.fillRect(0, 0, 512, 330);
    g.fillStyle = "#17181c";
    g.fillRect(0, 0, 512, 22);
    ["#ff5f57", "#febc2e", "#28c840"].forEach((c, i) => {
      g.fillStyle = c;
      g.beginPath();
      g.arc(14 + i * 16, 11, 4.5, 0, Math.PI * 2);
      g.fill();
    });
    g.fillStyle = "#14151a";
    g.fillRect(0, 22, 92, 308);
    g.font = `500 10px ${MONO}`;
    g.fillStyle = "#5c606b";
    ["src", "  components", "    World.tsx", "    world", "      errands.ts", "      tabletop.tsx", "  lib", "    stage.ts"].forEach((t, i) =>
      g.fillText(t, 8, 44 + i * 15),
    );
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const colors = ["#c8ccd4", "#7aa2f7", "#e0af68", "#9ece6a", ORANGE, "#bb9af7"];
    for (let i = 0; i < 19; i++) {
      const y = 40 + i * 15;
      if (i === 8) {
        g.fillStyle = "#1c1e25";
        g.fillRect(92, y - 11, 420, 15);
      }
      g.fillStyle = "#3f434d";
      g.fillText(String(i + 1).padStart(2, " "), 98, y);
      let x = 126 + (i % 5 === 0 ? 0 : 14 * (1 + (i % 3)));
      const words = i % 6 === 5 ? 0 : 2 + Math.floor(rnd() * 4);
      for (let w = 0; w < words; w++) {
        const len = 18 + rnd() * 60;
        g.fillStyle = colors[Math.floor(rnd() * colors.length)];
        g.globalAlpha = 0.85;
        g.fillRect(x, y - 7, len, 6);
        x += len + 7;
      }
      g.globalAlpha = 1;
      if (i === 8) {
        g.fillStyle = "#e8e8e8";
        g.fillRect(x + 2, y - 10, 2, 13); // the cursor
      }
    }
  });
}

function keyboardTexture() {
  return canvasTex(512, 300, (g) => {
    g.fillStyle = "#26272a";
    g.fillRect(0, 0, 512, 300);
    g.fillStyle = "#111214";
    const rows = [14, 14, 13, 12, 11];
    rows.forEach((n, r) => {
      const kw = (480 - (n - 1) * 5) / n;
      for (let k = 0; k < n; k++) g.fillRect(16 + k * (kw + 5), 14 + r * 30, kw, 25);
    });
    g.fillRect(150, 164, 212, 25); // space bar
    g.fillStyle = "#2f3034";
    g.fillRect(156, 202, 200, 88); // trackpad
  });
}

function lidTexture() {
  // the lid's back, the side the room sees: brushed dark aluminium and a few stickers
  return canvasTex(512, 330, (g) => {
    const grd = g.createLinearGradient(0, 0, 512, 330);
    grd.addColorStop(0, "#4a4c51");
    grd.addColorStop(1, "#3a3c40");
    g.fillStyle = grd;
    g.fillRect(0, 0, 512, 330);
    g.fillStyle = ORANGE;
    g.beginPath();
    g.arc(118, 92, 34, 0, Math.PI * 2);
    g.fill();
    g.save();
    g.translate(350, 210);
    g.rotate(-0.12);
    g.fillStyle = "#ece7df";
    g.fillRect(-74, -26, 148, 52);
    g.fillStyle = "#151515";
    g.font = `600 30px ${MONO}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("</>", 0, 2);
    g.restore();
    g.save();
    g.translate(170, 240);
    g.rotate(0.2);
    g.fillStyle = "#151515";
    g.fillRect(-46, -46, 92, 92);
    g.strokeStyle = "#ece7df";
    g.lineWidth = 6;
    g.strokeRect(-30, -30, 60, 60);
    g.restore();
  });
}

function notebookTexture() {
  // an open spread: ruled pages, notes and a ticked list on the left, a boxes-and-arrows sketch on the right
  const W = 1024;
  const H = 712;
  return canvasTex(W, H, (g) => {
    g.fillStyle = "#efe8da";
    g.fillRect(0, 0, W, H);
    const gutter = g.createLinearGradient(W / 2 - 60, 0, W / 2 + 60, 0);
    gutter.addColorStop(0, "rgba(0,0,0,0)");
    gutter.addColorStop(0.5, "rgba(60,40,20,0.22)");
    gutter.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gutter;
    g.fillRect(W / 2 - 60, 0, 120, H);
    g.strokeStyle = "rgba(90,110,140,0.25)";
    g.lineWidth = 2;
    for (let y = 90; y < H - 30; y += 34) {
      g.beginPath();
      g.moveTo(28, y);
      g.lineTo(W / 2 - 24, y);
      g.moveTo(W / 2 + 24, y);
      g.lineTo(W - 28, y);
      g.stroke();
    }
    let seed = 3;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // handwriting: loopy strokes along the lines
    const scribble = (x0: number, y: number, len: number) => {
      g.beginPath();
      g.moveTo(x0, y);
      let x = x0;
      while (x < x0 + len) {
        const w = 7 + rnd() * 9;
        g.bezierCurveTo(x + w * 0.3, y - 14 - rnd() * 8, x + w * 0.8, y - 12 - rnd() * 6, x + w, y - rnd() * 3);
        x += w;
        if (rnd() < 0.16) {
          x += 12;
          g.moveTo(x, y);
        }
      }
      g.stroke();
    };
    g.strokeStyle = "#1e2430";
    g.lineWidth = 2.6;
    g.lineCap = "round";
    scribble(52, 82, 220);
    g.lineWidth = 2;
    for (let i = 0; i < 4; i++) scribble(52, 150 + i * 34, 200 + rnd() * 200);
    // a short list, three of four ticked
    for (let i = 0; i < 4; i++) {
      const y = 320 + i * 34;
      g.strokeRect(54, y - 20, 18, 18);
      if (i < 3) {
        g.beginPath();
        g.moveTo(57, y - 11);
        g.lineTo(63, y - 4);
        g.lineTo(76, y - 26);
        g.stroke();
      }
      scribble(88, y - 2, 140 + rnd() * 170);
    }
    g.strokeStyle = ORANGE;
    g.globalAlpha = 0.55;
    g.lineWidth = 16;
    g.beginPath();
    g.moveTo(48, 92);
    g.lineTo(276, 88);
    g.stroke();
    g.globalAlpha = 1;
    // the sketch: three boxes and arrows
    g.strokeStyle = "#1e2430";
    g.lineWidth = 2.6;
    const box = (x: number, y: number, w: number, h: number) => {
      g.beginPath();
      g.moveTo(x, y + 2);
      g.lineTo(x + w + 2, y);
      g.lineTo(x + w, y + h + 2);
      g.lineTo(x - 2, y + h);
      g.closePath();
      g.stroke();
    };
    const arrow = (x0: number, y0: number, x1: number, y1: number) => {
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo((x0 + x1) / 2 + 10, (y0 + y1) / 2 - 12, x1, y1);
      const a = Math.atan2(y1 - y0, x1 - x0);
      g.moveTo(x1, y1);
      g.lineTo(x1 - 14 * Math.cos(a - 0.45), y1 - 14 * Math.sin(a - 0.45));
      g.moveTo(x1, y1);
      g.lineTo(x1 - 14 * Math.cos(a + 0.45), y1 - 14 * Math.sin(a + 0.45));
      g.stroke();
    };
    box(600, 120, 150, 80);
    box(820, 260, 140, 80);
    box(600, 400, 150, 80);
    arrow(752, 165, 820, 280);
    arrow(820, 320, 752, 440);
    arrow(672, 205, 672, 396);
    g.lineWidth = 2;
    scribble(620, 165, 100);
    scribble(838, 305, 90);
    scribble(620, 445, 100);
    for (let i = 0; i < 3; i++) scribble(590, 560 + i * 34, 220 + rnd() * 140);
    g.strokeStyle = ORANGE;
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(895, 300, 92, 58, -0.08, 0, Math.PI * 2);
    g.stroke();
  });
}

/* ------------------------------------------------------------------ steam */

const steamVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const steamFrag = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; }
    return v;
  }
  void main() {
    float y = vUv.y;
    float t = uTime + uSeed * 10.0;
    // the column leans and curls more the higher it gets
    float sway = (fbm(vec2(y * 1.6 - t * 0.22, uSeed)) - 0.5) * 0.9 * y;
    float x = vUv.x - 0.5 - sway;
    float width = mix(0.16, 0.3, y);
    float column = exp(-(x * x) / (width * width));
    // wisps: noise stretched upward and scrolling up, thinning as it rises
    float n = fbm(vec2(x * 5.0 / (0.6 + y), y * 3.2 - t * 0.6));
    float wisp = smoothstep(0.44 + 0.12 * y, 0.8, n) * column;
    float a = wisp * smoothstep(0.0, 0.12, y) * (1.0 - smoothstep(0.3, 0.92, y)) * 0.4;
    gl_FragColor = vec4(vec3(0.93, 0.91, 0.88), a);
  }
`;

function Steam({ position }: { position: THREE.Vector3Tuple }) {
  const planes = useRef<THREE.Group>(null);
  const mats = useMemo(
    () =>
      [0, 1].map(
        (seed) =>
          new THREE.ShaderMaterial({
            vertexShader: steamVert,
            fragmentShader: steamFrag,
            uniforms: { uTime: { value: 3 }, uSeed: { value: seed * 0.61 } },
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
      ),
    [],
  );
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats]);
  useFrame(({ camera }, dt) => {
    const g = planes.current;
    if (!g) return;
    // turn to the camera about the vertical, so the column always shows its width
    g.rotation.y = Math.atan2(camera.position.x - position[0], camera.position.z - position[2]);
    if (stage().reduced) return;
    for (const m of mats) m.uniforms.uTime.value += dt;
  });
  return (
    <group ref={planes} position={position}>
      {mats.map((m, i) => (
        <mesh key={i} material={m} position={[i ? 0.012 : -0.008, 0.16, i ? -0.004 : 0.004]} raycast={() => null}>
          <planeGeometry args={[0.15, 0.34]} />
        </mesh>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ props */

function useDisposable<T extends { dispose(): void }>(make: () => T[]) {
  const items = useMemo(make, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => items.forEach((i) => i.dispose()), [items]);
  return items;
}

function Laptop() {
  const [screen, keys, lid] = useDisposable(() => [screenTexture(), keyboardTexture(), lidTexture()]);
  const [shell, deck, back] = useDisposable(() => [lit("#3d3f44", undefined, 0.25), lit("#ffffff", keys), lit("#ffffff", lid, 0.2)]);
  const W = 0.31;
  const D = 0.215;
  const OPEN = THREE.MathUtils.degToRad(112);
  // local frame: the keyboard toward +z (the person using it), the hinge at -z
  return (
    <group position={[0.6, TOP, 1.22]} rotation-y={Math.PI + 0.38}>
      <mesh position-y={0.0065} material={shell} raycast={() => null}>
        <boxGeometry args={[W, 0.013, D]} />
      </mesh>
      <mesh position-y={0.0132} rotation-x={-Math.PI / 2} material={deck} raycast={() => null}>
        <planeGeometry args={[W - 0.012, D - 0.012]} />
      </mesh>
      <group position={[0, 0.013, -D / 2]} rotation-x={-(OPEN - Math.PI / 2)}>
        <mesh position={[0, D / 2, -0.0035]} material={shell} raycast={() => null}>
          <boxGeometry args={[W, D, 0.006]} />
        </mesh>
        {/* the display, toward the sofa */}
        <mesh position={[0, D / 2, 0.0002]} raycast={() => null}>
          <planeGeometry args={[W - 0.016, D - 0.02]} />
          <meshBasicMaterial map={screen} color={[0.95, 0.95, 0.95]} toneMapped={false} />
        </mesh>
        {/* the back of the lid, toward the room */}
        <mesh position={[0, D / 2, -0.0068]} rotation-y={Math.PI} material={back} raycast={() => null}>
          <planeGeometry args={[W - 0.004, D - 0.004]} />
        </mesh>
      </group>
      {/* the screen's glow on the table in front of it */}
      <mesh position={[0, 0.0005, 0.12]} rotation-x={-Math.PI / 2} raycast={() => null}>
        <planeGeometry args={[0.5, 0.3]} />
        <meshBasicMaterial map={screenGlow()} color={[0.35, 0.42, 0.6]} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
    </group>
  );
}

let glowTex: THREE.Texture | null = null;
function screenGlow() {
  glowTex ??= radialTexture("rgba(255,255,255,0.5)", "rgba(255,255,255,0.12)");
  return glowTex;
}

function Mug() {
  const [ceramic, coffee] = useDisposable(() => [lit(ORANGE, undefined, 0.5), lit("#2b170c", undefined, 0.6)]);
  const body = useMemo(() => {
    // outer wall, rim, inner wall, a floor inside
    const pts = [
      [0.0, 0.0],
      [0.037, 0.0],
      [0.04, 0.004],
      [0.042, 0.096],
      [0.0385, 0.097],
      [0.0365, 0.012],
      [0.0, 0.012],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const g = new THREE.LatheGeometry(pts, 40);
    g.computeVertexNormals();
    return g;
  }, []);
  const handle = useMemo(() => new THREE.TorusGeometry(0.027, 0.0065, 10, 24, Math.PI), []);
  useEffect(() => () => [body, handle].forEach((g) => g.dispose()), [body, handle]);
  const at: THREE.Vector3Tuple = [0.84, TOP, 1.45];
  return (
    <>
      <group position={at} rotation-y={-0.75}>
        <mesh geometry={body} material={ceramic} raycast={() => null} />
        <mesh position-y={0.078} rotation-x={-Math.PI / 2} material={coffee} raycast={() => null}>
          <circleGeometry args={[0.0372, 32]} />
        </mesh>
        <mesh geometry={handle} material={ceramic} position={[0.04, 0.05, 0]} rotation-z={-Math.PI / 2} raycast={() => null} />
      </group>
      <Steam position={[at[0], at[1] + 0.085, at[2]]} />
    </>
  );
}

function Notebook() {
  const [spread] = useDisposable(() => [notebookTexture()]);
  const [cover, pages, paper, ink, steel] = useDisposable(() => [lit("#17181a"), lit("#ded6c6"), lit("#ffffff", spread), lit("#151619", undefined, 0.6), lit("#b9bcc1", undefined, 0.9)]);
  const W = 0.29;
  const D = 0.2;
  return (
    <group position={[0.1, TOP, 1.34]} rotation-y={0.22}>
      <mesh position-y={0.002} material={cover} raycast={() => null}>
        <boxGeometry args={[W + 0.008, 0.004, D + 0.008]} />
      </mesh>
      <mesh position-y={0.0075} material={pages} raycast={() => null}>
        <boxGeometry args={[W, 0.007, D]} />
      </mesh>
      <mesh position-y={0.0112} rotation-x={-Math.PI / 2} material={paper} raycast={() => null}>
        <planeGeometry args={[W, D]} />
      </mesh>
      {/* the pen, across the right-hand page */}
      <group position={[0.07, 0.0158, 0.02]} rotation-y={0.6}>
        <mesh rotation-z={Math.PI / 2} material={ink} raycast={() => null}>
          <cylinderGeometry args={[0.0045, 0.0045, 0.13, 14]} />
        </mesh>
        <mesh position-x={0.072} rotation-z={-Math.PI / 2} material={steel} raycast={() => null}>
          <coneGeometry args={[0.0042, 0.014, 14]} />
        </mesh>
        <mesh position={[-0.045, 0.004, 0]} material={steel} raycast={() => null}>
          <boxGeometry args={[0.04, 0.0015, 0.0025]} />
        </mesh>
      </group>
    </group>
  );
}

/** Soft contact shadows on the table top, under each thing. */
function Shadows() {
  const tex = useMemo(() => radialTexture("rgba(0,0,0,0.6)", "rgba(0,0,0,0.25)"), []);
  useEffect(() => () => tex.dispose(), [tex]);
  const spots: [number, number, number, number, number][] = [
    // x, z, width, depth, yaw
    [0.6, 1.22, 0.42, 0.3, Math.PI + 0.38],
    [0.84, 1.45, 0.13, 0.13, 0],
    [0.1, 1.34, 0.36, 0.26, 0.22],
  ];
  return (
    <>
      {spots.map(([x, z, w, d, yaw], i) => (
        <mesh key={i} position={[x, TOP + 0.0004, z]} rotation={[-Math.PI / 2, 0, yaw]} raycast={() => null}>
          <planeGeometry args={[w, d]} />
          <meshBasicMaterial map={tex} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
    </>
  );
}

export function Tabletop() {
  return (
    <group>
      <Shadows />
      <Laptop />
      <Notebook />
      <Mug />
    </group>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { stage } from "../../lib/stage";
import { sound } from "../../lib/sound";
import { BULB_GLOW, GLOW, WARM_GLOW } from "./util";
import { HoverBox, boundsOf, type HoverTarget } from "./hover";

export type FrameCard = { year: string; title: string; image?: string };
/** A company logo framed on the stair wall; `job` is its index in the career list. */
export type LogoCard = { image: string; job: number };
export type LoftKey = { p: THREE.Vector3; l: THREE.Vector3 };

/** Camera keyframes authored in Blender (CAM_n / LOOK_n), filled once the loft loads. */
export const loftKeys: LoftKey[] = [];
/** Anchors for live content, in world space. */
export const loftAnchors = new Map<string, THREE.Vector3>();

const PAPER = "#e9e1d2";
const INK = "#1d1a17";

function codeScreen() {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 400;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false; // glTF UVs: v runs top-down
  const lines = [
    ["k", "export const "], ["f", "configure"], ["p", " = (client: Client) => ({"],
    ["p", "  pricing: "], ["f", "usePricing"], ["p", "(client.rules),"],
    ["p", "  policies: "], ["f", "policiesFor"], ["p", "(client.id),"],
    ["p", "  theme: client.brand,"],
    ["p", "});"],
    ["c", "// 7 clients, one codebase"],
    ["k", "for "], ["p", "(const c of clients) "], ["f", "deploy"], ["p", "(c);"],
    ["k", "const "], ["p", "scene = "], ["k", "new "], ["f", "Splat"], ["p", "(photos);"],
    ["k", "await "], ["p", "scene."], ["f", "reconstruct"], ["p", "();"],
    ["c", "// idea -> production"],
  ];
  // group tokens into rows (a row ends after a token ending with ';', '{', ',', ')' or a comment)
  const rows: [string, string][][] = [];
  let row: [string, string][] = [];
  for (const t of lines as [string, string][]) {
    row.push(t);
    if (t[0] === "c" || /[;{,]$|\)$/.test(t[1])) {
      rows.push(row);
      row = [];
    }
  }
  const colors: Record<string, string> = { k: "#ff4d1a", f: "#f2d3a8", p: "#c9c4bc", c: "#6f6a63" };
  const draw = (t: number) => {
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#0d0c0b";
    g.fillRect(0, 0, 640, 400);
    g.fillStyle = "#161412";
    g.fillRect(0, 0, 640, 26);
    g.fillStyle = "#ff4d1a";
    g.fillRect(14, 10, 6, 6);
    g.font = '15px "Geist Mono Variable", ui-monospace, monospace';
    g.fillStyle = "#8a8a8a";
    g.fillText("loft.tsx — profile", 30, 18);
    const lh = 24;
    const offset = (t * 18) % (rows.length * lh);
    for (let i = 0; i < rows.length * 2 + 2; i++) {
      const r = rows[i % rows.length];
      const y = 54 + i * lh - offset;
      if (y < 34 || y > 396) continue;
      g.fillStyle = "#4a4540";
      g.fillText(String((i % rows.length) + 1).padStart(2, " "), 14, y);
      let x = 52;
      for (const [k, txt] of r) {
        g.fillStyle = colors[k];
        g.fillText(txt, x, y);
        x += g.measureText(txt).width;
      }
    }
    if (Math.floor(t * 2) % 2 === 0) {
      g.fillStyle = "#ff4d1a";
      g.fillRect(52, 384, 9, 3);
    }
    tex.needsUpdate = true;
  };
  return { tex, draw };
}

function frameTexture(card: FrameCard, aspect: number, onLoad: () => void) {
  const h = 512;
  const w = Math.round(h * aspect);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d")!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false; // glTF UVs: v runs top-down
  const base = () => {
    g.fillStyle = PAPER;
    g.fillRect(0, 0, w, h);
  };
  const caption = () => {
    g.fillStyle = INK;
    g.font = `500 ${Math.round(h * 0.11)}px "Geist Variable", sans-serif`;
    g.fillText(card.year, w * 0.08, h * 0.2);
    g.font = `400 ${Math.round(h * 0.05)}px "Geist Variable", sans-serif`;
    // wrap the title
    const words = card.title.split(" ");
    let line = "";
    let y = h * 0.74;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (g.measureText(test).width > w * 0.84) {
        g.fillText(line, w * 0.08, y);
        line = word;
        y += h * 0.065;
      } else line = test;
    }
    g.fillText(line, w * 0.08, y);
    g.fillStyle = "#ff4d1a";
    g.fillRect(w * 0.08, h * 0.27, w * 0.12, h * 0.012);
  };
  base();
  if (card.image) {
    const img = new Image();
    img.onload = () => {
      base();
      const pad = 0.08;
      const bw = w * (1 - pad * 2);
      const bh = h * (1 - pad * 2);
      const s = Math.min(bw / img.width, bh / img.height);
      const dw = img.width * s;
      const dh = img.height * s;
      g.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      tex.needsUpdate = true;
      onLoad();
    };
    img.src = card.image;
  } else {
    const paint = () => {
      base();
      caption();
      tex.needsUpdate = true;
    };
    paint();
    if ("fonts" in document) document.fonts.ready.then(paint);
  }
  return tex;
}

const tagOf = (o: THREE.Object3D | null): string | null => {
  for (let n: THREE.Object3D | null = o; n; n = n.parent) {
    if (/^(PRJ_|PIC_|STEP_|LOGO_|JUKE_)/.test(n.name)) return n.name;
  }
  return null;
};

type LoftProps = { src: string; frames: FrameCard[]; logos: LogoCard[]; labels: Record<string, string> };

export function Loft({ src, frames, logos, labels }: LoftProps) {
  const { scene } = useGLTF(src, false, true);
  const { gl } = useThree();
  const hovered = useRef<string | null>(null);
  const [target, setTarget] = useState<HoverTarget>(null);

  // what the cursor label says for each kind of clickable thing
  const labelFor = (tag: string) => {
    const [kind, id] = [tag.split("_")[0], tag.slice(tag.indexOf("_") + 1)];
    if (kind === "PIC") {
      const f = frames[Number(id)];
      return f ? `Read · ${f.year} ${f.title}` : "Read more";
    }
    if (kind === "PRJ") return `Open · ${labels[tag] ?? "project"}`;
    if (kind === "JUKE") return "Play · Jukebox";
    return `Career · ${labels[tag] ?? "role"}`;
  };

  const parts = useMemo(() => {
    scene.updateMatrixWorld(true);
    const aniso = Math.min(8, gl.capabilities.getMaxAnisotropy());
    const screens: THREE.Mesh[] = [];
    const steps: { tread: THREE.Mesh; led?: THREE.Mesh }[] = [];
    const pickables = new Map<string, THREE.Mesh[]>();
    const leds: THREE.Mesh[] = [];
    const jukeTubes: THREE.Mesh[] = [];
    const code = codeScreen();

    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      const name = m.name;
      if (mat.name.startsWith("BAKED_")) {
        if (mat.map) mat.map.anisotropy = aniso;
        m.material = new THREE.MeshBasicMaterial({ map: mat.map, toneMapped: false, side: THREE.DoubleSide });
      } else if (name.startsWith("SCREEN_")) {
        m.material = new THREE.MeshBasicMaterial({ map: code.tex, color: new THREE.Color(1.25, 1.25, 1.25), toneMapped: false });
        screens.push(m);
      } else if (name.startsWith("PIC_")) {
        // placeholder until the frame texture paints
        m.material = new THREE.MeshBasicMaterial({ color: PAPER, toneMapped: false });
      } else if (mat.name.startsWith("GLOW_")) {
        const c = mat.name === "GLOW_bulb" ? BULB_GLOW : mat.name === "GLOW_orange" ? GLOW : WARM_GLOW;
        m.material = new THREE.MeshBasicMaterial({ color: c.clone(), toneMapped: false });
        if (name.startsWith("GLOW_step_")) leds.push(m);
        if (name.startsWith("GLOW_juke_")) jukeTubes.push(m);
      }
      const tag = tagOf(m);
      if (tag) {
        const list = pickables.get(tag) ?? [];
        list.push(m);
        pickables.set(tag, list);
      }
    });

    for (let i = 0; i < 7; i++) {
      const tread = scene.getObjectByName(`STEP_${i}`) as THREE.Mesh | undefined;
      const led = scene.getObjectByName(`GLOW_step_${i}`) as THREE.Mesh | undefined;
      if (tread) steps.push({ tread, led });
    }

    // gallery frames: one origin moment per picture
    frames.forEach((card, i) => {
      const pic = scene.getObjectByName(`PIC_${i}`) as THREE.Mesh | undefined;
      if (!pic) return;
      const box = new THREE.Box3().setFromObject(pic);
      const size = box.getSize(new THREE.Vector3());
      const aspect = Math.max(size.x, size.z) / Math.max(0.001, size.y);
      const tex = frameTexture(card, aspect, () => {});
      (pic.material as THREE.MeshBasicMaterial).map = tex;
      (pic.material as THREE.MeshBasicMaterial).color.set("#ffffff");
      (pic.material as THREE.MeshBasicMaterial).needsUpdate = true;
    });

    // company logos up the stair wall
    const logoMeshes: { mesh: THREE.Mesh; job: number }[] = [];
    const loader = new THREE.TextureLoader();
    logos.forEach((logo, k) => {
      const mesh = scene.getObjectByName(`LOGO_${k}`) as THREE.Mesh | undefined;
      if (!mesh) return;
      const tex = loader.load(logo.image);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = false;
      tex.anisotropy = aniso;
      mesh.material = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
      logoMeshes.push({ mesh, job: logo.job });
    });

    // camera keyframes and anchors authored in Blender
    loftKeys.length = 0;
    // stops reframed since the last bake, in three.js coords (also updated in build_loft.py)
    const REFRAMED: Record<number, [THREE.Vector3Tuple, THREE.Vector3Tuple]> = {
      3: [[-0.2, 3.0, 6.6], [6.0, 2.7, 3.4]],
    };
    for (let i = 0; ; i++) {
      const c = scene.getObjectByName(`CAM_${i}`);
      const l = scene.getObjectByName(`LOOK_${i}`);
      if (!c || !l) break;
      loftKeys.push({ p: c.getWorldPosition(new THREE.Vector3()), l: l.getWorldPosition(new THREE.Vector3()) });
    }
    for (const [i, [p, l]] of Object.entries(REFRAMED)) {
      const k = loftKeys[Number(i)];
      if (k) {
        k.p.set(...p);
        k.l.set(...l);
      }
    }

    scene.traverse((o) => {
      if (o.name.startsWith("ANCHOR_")) loftAnchors.set(o.name.slice(7), o.getWorldPosition(new THREE.Vector3()));
    });
    window.dispatchEvent(new Event("loft:ready"));
    return { screens, steps, pickables, leds, code, logoMeshes, jukeTubes };
  }, [scene, gl, frames, logos]);

  // brighten whatever the pointer is over
  const setHighlight = (tag: string | null, on: boolean) => {
    if (!tag) return;
    parts.pickables.get(tag)?.forEach((m) => {
      const mat = m.material as THREE.MeshBasicMaterial;
      if (!mat.userData.base) mat.userData.base = mat.color.clone();
      mat.color.copy(mat.userData.base).multiplyScalar(on ? 1.45 : 1);
    });
  };

  // Hover is resolved on every pointer move against the nearest hit: the loft fills the
  // screen, so "pointer over" fires only once for the whole scene and can't be relied on.
  const enter = (tag: string) => {
    hovered.current = tag;
    setHighlight(tag, true);
    const meshes = parts.pickables.get(tag);
    if (meshes?.length) setTarget({ box: boundsOf(meshes), label: labelFor(tag) });
    document.body.style.cursor = "pointer";
    sound.tick();
    if (tag.startsWith("STEP_")) stage().hoverNode = Number(tag.slice(5));
    if (tag.startsWith("LOGO_")) stage().hoverNode = logos[Number(tag.slice(5))]?.job ?? -1;
  };
  const leave = () => {
    const tag = hovered.current;
    if (!tag) return;
    setHighlight(tag, false);
    hovered.current = null;
    document.body.style.cursor = "";
    setTarget(null);
    if (tag.startsWith("STEP_") || tag.startsWith("LOGO_")) stage().hoverNode = -1;
  };
  const move = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation(); // only the nearest hit counts
    const tag = tagOf(e.object);
    if (tag === hovered.current) return;
    leave();
    if (tag) enter(tag);
  };
  const click = (e: ThreeEvent<MouseEvent>) => {
    const tag = tagOf(e.object);
    if (!tag) return;
    e.stopPropagation();
    sound.click();
    const [kind, ...rest] = tag.split("_");
    const id = rest.join("_");
    window.dispatchEvent(
      new CustomEvent("detail:open", {
        detail:
          kind === "JUKE"
            ? { kind: "jukebox" }
            : kind === "PRJ"
            ? { kind: "project", id }
            : kind === "PIC"
              ? { kind: "origin", index: Number(id) }
              : kind === "LOGO"
                ? { kind: "career", index: logos[Number(id)]?.job ?? 0 }
                : { kind: "career", index: Number(id) },
      }),
    );
  };

  useEffect(() => () => void (document.body.style.cursor = ""), []);

  const last = useRef(0);
  useFrame(({ clock }, dt) => {
    const s = stage();
    // monitors: live code, only redrawn while you're near the desk
    if (Math.abs(s.key - 1) < 1.2 && clock.elapsedTime - last.current > 0.08) {
      last.current = clock.elapsedTime;
      parts.code.draw(s.reduced ? 0 : clock.elapsedTime);
    }
    // jukebox neon breathes with the music (and idles softly when it's quiet)
    const lvl = sound.level();
    const pulse = s.reduced ? 1 : 0.75 + lvl * 1.6 + (lvl ? 0 : 0.08 * Math.sin(clock.elapsedTime * 1.6));
    parts.jukeTubes.forEach((m, i) => {
      const mat = m.material as THREE.MeshBasicMaterial;
      if (!mat.userData.base) mat.userData.base = mat.color.clone();
      const k = mat.userData.k ?? 1;
      const next = k + (pulse * (i % 2 ? 1.1 : 1) - k) * Math.min(1, dt * 12);
      mat.userData.k = next;
      mat.color.copy(mat.userData.base).multiplyScalar(next);
    });
    // stair LEDs: the hovered career role burns brighter
    parts.steps.forEach(({ tread, led }, i) => {
      const lit = s.hoverNode === i;
      if (led) {
        const mat = led.material as THREE.MeshBasicMaterial;
        const target = lit ? 4.5 : 1;
        mat.userData.k = (mat.userData.k ?? 1) + (target - (mat.userData.k ?? 1)) * Math.min(1, dt * 8);
        mat.color.copy(WARM_GLOW).multiplyScalar(mat.userData.k);
      }
      // its logo on the wall glows a little too
      parts.logoMeshes.forEach(({ mesh, job }) => {
        if (job !== i || hovered.current === mesh.name) return;
        (mesh.material as THREE.MeshBasicMaterial).color.setScalar(lit ? 1.45 : 1);
      });
      const tm = tread.material as THREE.MeshBasicMaterial;
      if (!tm.userData.base) tm.userData.base = tm.color.clone();
      if (hovered.current !== tread.name) tm.color.copy(tm.userData.base).multiplyScalar(lit ? 1.35 : 1);
    });
  });

  return (
    <>
      <primitive object={scene} onPointerMove={move} onPointerLeave={leave} onClick={click} />
      <HoverBox target={target} />
    </>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useLoader, useThree, type ThreeEvent } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { stage } from "../../lib/stage";
import { sound } from "../../lib/sound";
import { BULB_GLOW, GLOW, WARM_GLOW } from "./util";
import { HoverBox, boundsOf, padBox, type HoverTarget } from "./hover";
import { JukeboxLights } from "./jukebox";
import { DeskScreen, SCREEN_VIDEO_TITLE, screenPlane } from "./screen";

export type FrameCard = { year: string; title: string; image?: string };
/** A company logo framed on the stair wall; `job` is its index in the career list. */
export type LogoCard = { image: string; job: number };
/** `portrait`: a pose of its own for tall screens, used instead of the rig's generic step back. */
export type LoftKey = { p: THREE.Vector3; l: THREE.Vector3; portrait?: { p: THREE.Vector3; l: THREE.Vector3 } };

/** Camera keyframes authored in Blender (CAM_n / LOOK_n), filled once the loft loads. */
export const loftKeys: LoftKey[] = [];
/** Anchors for live content, in world space. */
export const loftAnchors = new Map<string, THREE.Vector3>();

const PAPER = "#e9e1d2";
const INK = "#1d1a17";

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
    if (/^(PRJ_|PIC_|STEP_|LOGO_|JUKE_|SCREEN_)/.test(n.name)) return n.name;
  }
  return null;
};

/*
 * The baked lighting, one atlas per material group, as KTX2 (Basis ETC1S, made by scripts/ktx-bakes.mjs):
 * it stays block-compressed on the GPU (~8-21 MB an atlas, not 64 MB of RGBA) and brings its own mipmaps.
 * Phones and low-memory devices get the 2048 px set; everything else the 4096 px one. The transcoder
 * (public/basis/) is copied from the three package, so the two always match.
 */
const BASE = import.meta.env.BASE_URL.replace(/\/?$/, "/");
const BAKE_GROUPS = ["ARCH", "FURN", "PROPS"] as const;
const BAKE_SET = (() => {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return coarse || (memory !== undefined && memory <= 4) ? "-2k" : "";
})();
const BAKE_URLS = BAKE_GROUPS.map((g) => `${BASE}models/bake_${g}${BAKE_SET}.ktx2`);

type LoftProps = { src: string; frames: FrameCard[]; logos: LogoCard[]; labels: Record<string, string> };

export function Loft({ src, frames, logos, labels }: LoftProps) {
  const { scene } = useGLTF(src, false, true);
  const { gl } = useThree();
  const bakes = useLoader(KTX2Loader, BAKE_URLS, (loader) => {
    loader.setTranscoderPath(`${BASE}basis/`);
    loader.detectSupport(gl); // (it already skips the ETC/ASTC that Mesa emulates on desktop Linux)
  });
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
    if (kind === "SCREEN") return `Watch · ${SCREEN_VIDEO_TITLE}`;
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

    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      const name = m.name;
      if (mat.name.startsWith("BAKED_")) {
        const map = bakes[BAKE_GROUPS.indexOf(mat.name.slice(6) as (typeof BAKE_GROUPS)[number])] ?? null;
        if (map) {
          map.anisotropy = aniso;
          map.colorSpace = THREE.SRGBColorSpace;
          map.flipY = false; // glTF UVs: v runs top-down, as the atlas rows are stored
        }
        m.material = new THREE.MeshBasicMaterial({ map, toneMapped: false, side: THREE.DoubleSide });
      } else if (name.startsWith("SCREEN_")) {
        // DeskScreen (screen.tsx) puts the video on it
        m.material = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false });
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
    // tall screens: stops with a pose of their own instead of the rig's generic step back (three.js coords)
    // career: a tighter look at the stair and logos, above the text, with the wall's open end out of frame
    const PORTRAIT: Record<number, [THREE.Vector3Tuple, THREE.Vector3Tuple]> = {
      3: [[-2.0, 2.75, 5.5], [6.0, 1.4, 1.0]],
    };
    for (let i = 0; ; i++) {
      const c = scene.getObjectByName(`CAM_${i}`);
      const l = scene.getObjectByName(`LOOK_${i}`);
      if (!c || !l) break;
      const pose = PORTRAIT[i];
      loftKeys.push({
        p: c.getWorldPosition(new THREE.Vector3()),
        l: l.getWorldPosition(new THREE.Vector3()),
        portrait: pose && { p: new THREE.Vector3(...pose[0]), l: new THREE.Vector3(...pose[1]) },
      });
    }

    scene.traverse((o) => {
      if (o.name.startsWith("ANCHOR_")) loftAnchors.set(o.name.slice(7), o.getWorldPosition(new THREE.Vector3()));
    });
    window.dispatchEvent(new Event("loft:ready"));
    const jukeParts = pickables.get("JUKE_box");
    const jukeBox = jukeParts?.length ? boundsOf(jukeParts, 0, 0) : null;
    // hover boxes that shouldn't wrap the whole mesh: the monitor's screen mesh also holds the phone
    const hoverBoxes = new Map<string, THREE.Box3>();
    if (screens[0]) hoverBoxes.set(screens[0].name, padBox(new THREE.Box3().setFromPoints(screenPlane(screens[0]).corners), 0.03, 0.1));
    return { screens, steps, pickables, leds, logoMeshes, jukeTubes, jukeBox, hoverBoxes };
  }, [scene, gl, bakes, frames, logos]);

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
    const box = parts.hoverBoxes.get(tag)?.clone() ?? (meshes?.length ? boundsOf(meshes) : null);
    if (box) setTarget({ box, label: labelFor(tag) });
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
    if (kind === "SCREEN") {
      leave();
      window.dispatchEvent(new Event("screen:open"));
      return;
    }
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

  useFrame((_, dt) => {
    const s = stage();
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
      <JukeboxLights tubes={parts.jukeTubes} box={parts.jukeBox} />
      {parts.screens[0] && <DeskScreen mesh={parts.screens[0]} />}
    </>
  );
}

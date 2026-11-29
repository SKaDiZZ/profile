import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame, useGraph, useThree } from "@react-three/fiber";
import { useAnimations, useGLTF, useProgress } from "@react-three/drei";
import { Bloom, EffectComposer, Noise, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { stage, stationOf } from "../lib/stage";
import { sound } from "../lib/sound";
import { Loft, loftAnchors, loftKeys, type FrameCard, type LogoCard } from "./world/loft";
import { radialTexture, smooth } from "./world/util";

/* ------------------------------------------------------------------ camera */

// Fallback key (three.js coords) until the loft's own CAM_n / LOOK_n load.
const FALLBACK = [{ p: new THREE.Vector3(0.6, 1.55, 7.4), l: new THREE.Vector3(1.5, 1.15, 1.2) }];

function CameraRig() {
  const { camera, size } = useThree();
  const pos = useRef(new THREE.Vector3().copy(FALLBACK[0].p));
  const look = useRef(new THREE.Vector3().copy(FALLBACK[0].l));
  const tp = useMemo(() => new THREE.Vector3(), []);
  const tl = useMemo(() => new THREE.Vector3(), []);
  const away = useMemo(() => new THREE.Vector3(), []);
  const snapped = useRef(false);

  useFrame((_, dt) => {
    const s = stage();
    const keys = loftKeys.length ? loftKeys : FALLBACK;
    const k = Math.min(keys.length - 1, Math.max(0, s.key));
    const i = Math.floor(k);
    const j = Math.min(keys.length - 1, i + 1);
    const f = smooth(0, 1, k - i);
    tp.lerpVectors(keys[i].p, keys[j].p, f);
    tl.lerpVectors(keys[i].l, keys[j].l, f);
    // portrait screens: step back so the subject fits above the text
    if (size.width < size.height) {
      away.copy(tp).sub(tl).normalize();
      tp.addScaledVector(away, 1.1);
      tl.y -= 0.35;
    }
    if (!s.reduced) {
      tp.x += s.pointer.x * 0.18;
      tp.y += s.pointer.y * 0.1;
    }
    let damp = s.reduced ? 1 : 1 - Math.exp(-dt * 2.6);
    if (loftKeys.length && !snapped.current) {
      snapped.current = true;
      damp = 1;
    }
    pos.current.lerp(tp, damp);
    look.current.lerp(tl, damp);
    camera.position.copy(pos.current);
    camera.lookAt(look.current);
  });
  return null;
}

/* ------------------------------------------------------------------ avatar */

function useAnchor(name: string) {
  const [p, setP] = useState<THREE.Vector3 | null>(() => loftAnchors.get(name) ?? null);
  useEffect(() => {
    const on = () => setP(loftAnchors.get(name) ?? null);
    window.addEventListener("loft:ready", on);
    on();
    return () => window.removeEventListener("loft:ready", on);
  }, [name]);
  return p;
}

function Avatar({ src }: { src: string }) {
  const group = useRef<THREE.Group>(null);
  const { scene, animations } = useGLTF(src, false, true);
  const clone = useMemo(() => SkeletonUtils.clone(scene), [scene]);
  const { nodes } = useGraph(clone);
  const { actions } = useAnimations(animations, group);
  const at = useAnchor("avatar");
  const shadow = useMemo(() => radialTexture("rgba(0,0,0,0.7)", "rgba(0,0,0,0.28)"), []);

  useEffect(() => {
    const idle = actions["IdleV4.2(maya_head)"] ?? Object.values(actions)[0];
    if (!idle) return;
    idle.play();
    if (stage().reduced) idle.paused = true;
  }, [actions]);
  useFrame((_, dt) => {
    if (!group.current) return;
    const s = stage();
    const target = -0.25 + (s.reduced ? 0 : s.pointer.x * 0.4);
    group.current.rotation.y += (target - group.current.rotation.y) * Math.min(1, dt * 2.5);
  });
  if (!at) return null;
  return (
    <group position={at}>
      <mesh rotation-x={-Math.PI / 2} position-y={0.012}>
        <planeGeometry args={[1.1, 1.1]} />
        <meshBasicMaterial map={shadow} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <group ref={group} dispose={null}>
        <primitive object={nodes.Hips} />
        {(["avaturn_body", "avaturn_hair_0", "avaturn_shoes_0", "avaturn_look_0"] as const).map((name) => {
          const m = nodes[name] as THREE.SkinnedMesh | undefined;
          if (!m) return null;
          return <skinnedMesh key={name} geometry={m.geometry} material={m.material} skeleton={m.skeleton} frustumCulled={false} />;
        })}
      </group>
    </group>
  );
}

/** Lights for the live (non-baked) things, placed where the baked lamps are. */
function LiveLights() {
  return (
    <>
      <hemisphereLight args={["#ffcf9e", "#2a1a10", 0.55]} />
      {/* floor lamp by the lounge chair, the two industrial pendants */}
      <pointLight position={[-2.9, 1.5, 1.56]} color="#ffb070" intensity={6} distance={6} decay={1.6} />
      <pointLight position={[-0.5, 4.4, 0.9]} color="#ffc48a" intensity={7} distance={8} decay={1.5} />
      <pointLight position={[1.2, 4.4, 0.6]} color="#ffc48a" intensity={7} distance={8} decay={1.5} />
      {/* moonlight through the slanted glazing */}
      <directionalLight position={[-8, 8, 0]} color="#8fa2ff" intensity={0.45} />
      {/* shelf LEDs, under-mezzanine strip, gallery */}
      <pointLight position={[-3.3, 1.8, -3.4]} color="#ffa060" intensity={3} distance={4} />
      <pointLight position={[2.4, 2.3, -2.6]} color="#ffb070" intensity={2.5} distance={4} />
      <pointLight position={[2.0, 5.2, -3.3]} color="#ffc48a" intensity={3} distance={5} />
    </>
  );
}

function LiveProps() {
  const city = useAnchor("city");
  return city ? <SarajevoView /> : null;
}

/** Outside the window: a real photograph of Sarajevo at blue hour, from Bijela Tabija
 *  (Julian Nyča, Wikimedia Commons, CC BY-SA 3.0). */
function SarajevoView() {
  const tex = useMemo(() => {
    const t = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL.replace(/\/?$/, "/")}images/sarajevo-night.webp`);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  return (
    <mesh position={[-19, 5.5, 0.5]} rotation-y={Math.PI / 2}>
      <planeGeometry args={[33, 22]} />
      <meshBasicMaterial map={tex} color={[0.9, 0.9, 0.95]} toneMapped={false} depthWrite={false} />
    </mesh>
  );
}

/* ------------------------------------------------------------ the world */

function Progress() {
  const { progress, active } = useProgress();
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("world:progress", { detail: progress }));
    if (!active && progress >= 100) window.dispatchEvent(new Event("world:ready"));
  }, [progress, active]);
  return null;
}

function StationSound() {
  const last = useRef(-1);
  useFrame(() => {
    const st = stationOf(stage().key);
    if (st !== last.current) {
      last.current = st;
      sound.retune(st);
    }
  });
  return null;
}

/** If the 3D world ever fails, say so instead of leaving a silent black page. */
class WorldBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.error("[world] 3D scene failed:", err);
    window.dispatchEvent(new Event("world:ready"));
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <p className="world-error mono" role="status">
        The 3D scene couldn't start in this browser. Everything else works. <a href="">Reload</a>
      </p>
    );
  }
}

type WorldProps = { avatar: string; loft: string; frames: FrameCard[]; logos: LogoCard[]; labels: Record<string, string> };

export default function World(props: WorldProps) {
  return (
    <WorldBoundary>
      <WorldCanvas {...props} />
    </WorldBoundary>
  );
}

function WorldCanvas({ avatar, loft, frames, logos, labels }: WorldProps) {
  const [ok] = useState(() => {
    try {
      const c = document.createElement("canvas");
      return !!(c.getContext("webgl2") || c.getContext("webgl"));
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (!ok) window.dispatchEvent(new Event("world:ready"));
  }, [ok]);
  if (!ok) return null;
  const mobile = window.innerWidth < 760;
  return (
    <Canvas
      className="world-canvas"
      dpr={[1, mobile ? 1.5 : 1.75]}
      camera={{ position: FALLBACK[0].p.toArray(), fov: 42, near: 0.05, far: 160 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ scene }) => {
        scene.background = new THREE.Color("#050403");
      }}
      aria-hidden="true"
    >
      <Progress />
      <CameraRig />
      <StationSound />
      <LiveLights />
      <Suspense fallback={null}>
        <Loft src={loft} frames={frames} logos={logos} labels={labels} />
        <Avatar src={avatar} />
        <LiveProps />
      </Suspense>
      <EffectComposer multisampling={mobile ? 0 : 4}>
        <Bloom mipmapBlur luminanceThreshold={1} luminanceSmoothing={0.2} intensity={mobile ? 0.7 : 0.95} radius={0.7} />
        <Noise premultiply opacity={0.3} />
        <Vignette offset={0.3} darkness={0.7} />
      </EffectComposer>
    </Canvas>
  );
}

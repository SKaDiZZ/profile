import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { stage } from "../../lib/stage";
import { sound } from "../../lib/sound";
import { HoverBox, type HoverTarget } from "./hover";
import { ORANGE } from "./util";

/**
 * A wall clock over the desk, on Sarajevo time (like the header). The second hand ticks like a quartz
 * movement, with a small overshoot on each tick. Click it and the hands spin once round before settling
 * back on the time. Reduced motion: the hands simply step.
 */

const ZONE = "Europe/Sarajevo";
// three.js coords: back wall at z = -4, centred over the monitor, under the mezzanine joists
const CENTER = new THREE.Vector3(1.51, 2.05, -4 + 0.035);
const R = 0.21;
const PAPER = "#e6ddcd";
const INK = "#141210";

/** Milliseconds to add to Date.now() to read Sarajevo wall-clock time from a UTC date. */
function zoneOffset(): number {
  const now = new Date();
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: ZONE,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const wall = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return wall - Math.floor(now.getTime() / 1000) * 1000;
}

function faceTexture() {
  const S = 512;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const r = S / 2;
  g.fillStyle = PAPER;
  g.beginPath();
  g.arc(r, r, r, 0, Math.PI * 2);
  g.fill();
  // minute ticks, heavier on the hours, heaviest on 12/3/6/9
  g.translate(r, r);
  for (let i = 0; i < 60; i++) {
    const hour = i % 5 === 0;
    const quarter = i % 15 === 0;
    g.save();
    g.rotate((i / 60) * Math.PI * 2);
    g.fillStyle = INK;
    const w = quarter ? 14 : hour ? 8 : 3;
    const l = quarter ? 46 : hour ? 34 : 14;
    g.fillRect(-w / 2, -r + 22, w, l);
    g.restore();
  }
  g.fillStyle = "rgba(20,18,16,0.55)";
  g.font = "500 22px 'Geist Mono Variable', 'Geist Mono', ui-monospace, monospace";
  g.textAlign = "center";
  g.fillText("SARAJEVO", 0, r * 0.42);
  g.font = "500 16px 'Geist Mono Variable', 'Geist Mono', ui-monospace, monospace";
  g.fillText("43.86° N", 0, r * 0.42 + 24);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** A hand: a thin bar from a little behind the pivot out to `len`, pointing up (12 o'clock) at rest. */
function Hand({ len, tail, width, color, z, handRef }: { len: number; tail: number; width: number; color: THREE.ColorRepresentation; z: number; handRef: React.RefObject<THREE.Group | null> }) {
  return (
    <group ref={handRef} position-z={z}>
      <mesh position-y={(len - tail) / 2} raycast={() => null}>
        <planeGeometry args={[width, len + tail]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
    </group>
  );
}

export function WallClock() {
  const reduced = stage().reduced;
  const face = useMemo(faceTexture, []);
  const shade = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(64, 64, 20, 64, 64, 64);
    grad.addColorStop(0, "rgba(0,0,0,0.75)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }, []);
  const hourH = useRef<THREE.Group>(null);
  const minH = useRef<THREE.Group>(null);
  const secH = useRef<THREE.Group>(null);
  const st = useRef({ offset: zoneOffset(), nextSync: 0, spin: -1 });
  const [hover, setHover] = useState<HoverTarget>(null);
  const [label, setLabel] = useState("");

  useEffect(() => () => [face, shade].forEach((t) => t.dispose()), [face, shade]);

  const hitBox = useMemo(
    () => new THREE.Box3(new THREE.Vector3(CENTER.x - R - 0.03, CENTER.y - R - 0.03, CENTER.z - 0.05), new THREE.Vector3(CENTER.x + R + 0.03, CENTER.y + R + 0.03, CENTER.z + 0.06)),
    [],
  );
  const timeLabel = () =>
    new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());

  useFrame(({ clock }, dt) => {
    const s = st.current;
    // re-read the zone offset now and then (DST changes, a sleeping laptop)
    if (clock.elapsedTime > s.nextSync) {
      s.offset = zoneOffset();
      s.nextSync = clock.elapsedTime + 60;
    }
    const t = Date.now() + s.offset; // Sarajevo wall time, as if it were UTC
    const ms = ((t % 86400000) + 86400000) % 86400000;
    const sec = Math.floor(ms / 1000) % 60;
    const frac = (ms % 1000) / 1000;
    // quartz tick: the hand jumps in the first ~120 ms of each second, overshoots a hair, settles
    let tick = 1;
    if (!reduced && frac < 0.16) {
      const p = frac / 0.16;
      tick = 1 + Math.sin(p * Math.PI) * 0.18 * (1 - p) + (Math.min(1, p * 1.6) - 1);
    }
    const secA = ((sec - 1 + tick) / 60) * Math.PI * 2;
    const minA = ((ms / 60000) % 60) / 60 * Math.PI * 2;
    const hourA = ((ms / 3600000) % 12) / 12 * Math.PI * 2;

    // the click spin: one extra turn on the hour and minute hands, eased out
    let extra = 0;
    if (s.spin >= 0) {
      s.spin += dt / 1.4;
      const p = Math.min(1, s.spin);
      extra = (1 - Math.pow(1 - p, 3)) * Math.PI * 2;
      if (p >= 1) s.spin = -1;
    }
    if (hourH.current) hourH.current.rotation.z = -(hourA + extra);
    if (minH.current) minH.current.rotation.z = -(minA + extra * 2);
    if (secH.current) secH.current.rotation.z = -(secA + extra * 3);
  });

  const move = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (hover) return;
    document.body.style.cursor = "pointer";
    sound.tick();
    const l = `Sarajevo · ${timeLabel()}`;
    setLabel(l);
    setHover({ box: hitBox, label: l });
  };
  const leave = () => {
    document.body.style.cursor = "";
    setHover(null);
  };
  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    // a soft two-note chime
    sound.blip(1568, 0.55, 0.05);
    setTimeout(() => sound.blip(1175, 0.8, 0.05), 160);
    if (!reduced && st.current.spin < 0) st.current.spin = 0;
    const l = `Sarajevo · ${timeLabel()}`;
    if (l !== label) {
      setLabel(l);
      setHover({ box: hitBox, label: l });
    }
  };

  return (
    <>
      <group position={CENTER}>
        {/* soft shadow on the brick, a little low (the light comes from above) */}
        <mesh position={[0.01, -0.035, -0.03]} raycast={() => null}>
          <planeGeometry args={[R * 2.9, R * 2.9]} />
          <meshBasicMaterial map={shade} transparent depthWrite={false} toneMapped={false} />
        </mesh>
        {/* steel rim and back */}
        <mesh rotation-x={Math.PI / 2} onPointerMove={move} onPointerLeave={leave} onClick={click}>
          <cylinderGeometry args={[R + 0.018, R + 0.018, 0.05, 64, 1, false]} />
          <meshBasicMaterial color="#0b0b0c" toneMapped={false} />
        </mesh>
        <mesh position-z={0.026} raycast={() => null}>
          <ringGeometry args={[R, R + 0.018, 64]} />
          <meshBasicMaterial color="#1c1b1a" toneMapped={false} />
        </mesh>
        {/* face, dimmed to sit in the baked light */}
        <mesh position-z={0.0255} raycast={() => null}>
          <circleGeometry args={[R, 64]} />
          <meshBasicMaterial map={face} color={[0.62, 0.58, 0.52]} toneMapped={false} />
        </mesh>
        <Hand handRef={hourH} len={R * 0.52} tail={R * 0.12} width={0.016} color={INK} z={0.027} />
        <Hand handRef={minH} len={R * 0.8} tail={R * 0.14} width={0.011} color={INK} z={0.028} />
        <Hand handRef={secH} len={R * 0.86} tail={R * 0.24} width={0.004} color={new THREE.Color(ORANGE).multiplyScalar(0.85)} z={0.029} />
        <mesh position-z={0.0295} raycast={() => null}>
          <circleGeometry args={[0.009, 24]} />
          <meshBasicMaterial color={new THREE.Color(ORANGE).multiplyScalar(0.85)} toneMapped={false} />
        </mesh>
      </group>
      <HoverBox target={hover} />
    </>
  );
}

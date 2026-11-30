import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { stage } from "../../lib/stage";
import { sound } from "../../lib/sound";
import { HoverBox, type HoverTarget } from "./hover";
import { ORANGE } from "./util";
import { announceResult, makeGameHud, readNumber, saveNumber, sayCallout, swingTracker, type GameHud } from "./minigame";

/**
 * Hoops: a mini basketball hoop on the right wall, under the mezzanine near the darts corner. Click it and you step back to
 * a free-throw spot with the ball in your hands; press, pull back and flick up to shoot (flick speed is the
 * distance, sideways motion pulls it off line; Space shoots a clean one). The ball is simulated: gravity,
 * backboard, rim (it can rattle in), floor. Made, streak and best streak (kept in this browser).
 * Reduced motion: the shot is simulated instantly and the ball shown where it ends up.
 */

// three.js coords: right wall at x = 6; the hoop hangs under the mezzanine, toward the darts corner, where the
// hero camera always has it in frame; the free-throw lane in front of it stays clear of the jukebox (z < -3.26)
const WALL_X = 6;
const HOOP_Z = -2.75;
const BOARD_FRONT = WALL_X - 0.07;
const BOARD = { w: 0.62, h: 0.42, bottom: 1.72, t: 0.02 };
const RIM_R = 0.12;
const TUBE = 0.008;
const RIM = new THREE.Vector3(BOARD_FRONT - 0.035 - RIM_R, 1.8, HOOP_Z);
const BALL_R = 0.075;
const G = 9.8;
const LAUNCH = THREE.MathUtils.degToRad(50);
const IDEAL_FLICK = 2.4;
const BEST_KEY = "sk-hoops-best";
const REST = new THREE.Vector3(WALL_X - 0.45, BALL_R, HOOP_Z + 0.42); // the ball on the floor when idle

function ballTexture() {
  const W = 512, H = 256;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#c8561f";
  g.fillRect(0, 0, W, H);
  // pebbled leather
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = Math.random() < 0.5 ? "rgba(0,0,0,0.08)" : "rgba(255,200,150,0.06)";
    g.fillRect(Math.random() * W, Math.random() * H, 2, 2);
  }
  g.strokeStyle = "#1a0f08";
  g.lineWidth = 5;
  const line = (pts: [number, number][]) => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  };
  line([[0, H / 2], [W, H / 2]]); // the equator seam
  line([[W / 4, 0], [W / 4, H]]); // two meridians
  line([[(3 * W) / 4, 0], [(3 * W) / 4, H]]);
  // the two curved seams
  for (const off of [0, W / 2]) {
    const pts: [number, number][] = [];
    for (let x = 0; x <= W / 2; x += 4) pts.push([off + x, H / 2 + Math.sin((x / (W / 2)) * Math.PI) * H * 0.36 * (off ? 1 : -1)]);
    line(pts);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The ball is lit by a fixed warm key light so it reads round, without adding lights to the scene. */
function ballMaterial(map: THREE.Texture) {
  return new THREE.ShaderMaterial({
    uniforms: { uMap: { value: map } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vN;
      void main() {
        vUv = uv;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying vec3 vN;
      void main() {
        vec3 base = texture2D(uMap, vUv).rgb;
        float key = max(dot(normalize(vN), normalize(vec3(-0.5, 0.9, 0.35))), 0.0);
        float rim = pow(1.0 - abs(normalize(vN).y), 3.0) * 0.08;
        gl_FragColor = vec4(base * (0.32 + 0.72 * key) + rim, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

function boardTexture() {
  const c = document.createElement("canvas");
  c.width = 620;
  c.height = 420;
  const g = c.getContext("2d")!;
  g.fillStyle = "#e9e6e0";
  g.fillRect(0, 0, 620, 420);
  g.strokeStyle = ORANGE;
  g.lineWidth = 14;
  g.strokeRect(12, 12, 596, 396);
  // the shooter's square, its bottom edge level with the rim
  g.lineWidth = 10;
  const rimFromTop = ((BOARD.bottom + BOARD.h - RIM.y) / BOARD.h) * 420;
  g.strokeRect(310 - 120, rimFromTop - 180, 240, 180);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A diamond-mesh net hanging from the rim; returns its geometry and a function that re-shapes it. */
function makeNet() {
  const N = 14;
  const K = 5;
  const len = 0.27;
  const pos = new Float32Array((K + 1) * N * 3);
  const idx: number[] = [];
  const at = (k: number, i: number) => k * N + (((i % N) + N) % N);
  for (let k = 0; k < K; k++)
    for (let i = 0; i < N; i++) {
      idx.push(at(k, i), at(k + 1, i));
      idx.push(at(k, i), at(k + 1, i + (k % 2 ? 1 : -1)));
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  const shape = (bulge: number, sway: number) => {
    for (let k = 0; k <= K; k++) {
      const f = k / K;
      const r = THREE.MathUtils.lerp(RIM_R, 0.07, f) * (1 + bulge * 0.4 * Math.sin(f * Math.PI));
      for (let i = 0; i < N; i++) {
        const a = ((i + (k % 2) * 0.5) / N) * Math.PI * 2;
        const j = at(k, i) * 3;
        pos[j] = Math.cos(a) * r + sway * f * 0.02;
        pos[j + 1] = -f * len * (1 + bulge * 0.12);
        pos[j + 2] = Math.sin(a) * r;
      }
    }
    g.attributes.position.needsUpdate = true;
  };
  shape(0, 0);
  return { geometry: g, shape };
}

type Shot = {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  t: number;
  made: boolean;
  madeAt: number;
  rim: boolean;
  board: boolean;
  floor: boolean;
  lastClang: number;
};

export function Hoops() {
  const { camera } = useThree();
  const reduced = stage().reduced;
  const ballTex = useMemo(ballTexture, []);
  const ballMat = useMemo(() => ballMaterial(ballTex), [ballTex]);
  const boardTex = useMemo(boardTexture, []);
  const net = useMemo(makeNet, []);
  const shade = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(64, 64, 10, 64, 64, 64);
    grad.addColorStop(0, "rgba(0,0,0,0.65)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }, []);
  const ball = useRef<THREE.Mesh>(null);
  const ballShadow = useRef<THREE.Mesh>(null);
  const [hover, setHover] = useState<HoverTarget>(null);
  const [playing, setPlaying] = useState(false);
  const shot = useRef<Shot>({ active: false, pos: REST.clone(), vel: new THREE.Vector3(), t: 0, made: false, madeAt: 0, rim: false, board: false, floor: false, lastClang: 0 });
  const st = useRef({
    holding: false,
    pressing: false,
    pull: 0,
    reloadAt: -1,
    made: 0,
    shots: 0,
    streak: 0,
    best: readNumber(BEST_KEY),
    bulge: 0,
    hud: null as GameHud | null,
  });

  useEffect(
    () => () => {
      [ballTex, boardTex, shade].forEach((t) => t.dispose());
      ballMat.dispose();
      net.geometry.dispose();
    },
    [ballTex, boardTex, shade, ballMat, net],
  );

  const hitBox = useMemo(
    () => new THREE.Box3(new THREE.Vector3(RIM.x - RIM_R - 0.05, RIM.y - 0.3, HOOP_Z - BOARD.w / 2 - 0.03), new THREE.Vector3(WALL_X, BOARD.bottom + BOARD.h + 0.03, HOOP_Z + BOARD.w / 2 + 0.03)),
    [],
  );

  const focusPose = (): NonNullable<ReturnType<typeof stage>["focus"]> => ({
    p: [RIM.x - 2.25, 1.6, HOOP_Z],
    l: [RIM.x + 0.08, RIM.y + 0.16, HOOP_Z],
  });

  const updateHud = () => {
    const s = st.current;
    if (!s.hud) return;
    s.hud.fields.made.textContent = `${s.made}/${s.shots}`;
    s.hud.fields.streak.textContent = String(s.streak);
    s.hud.fields.best.textContent = String(s.best);
  };
  const say = (text: string, ms = 1200) => st.current.hud && sayCallout(st.current.hud, text, ms);

  const hand = useMemo(() => ({ right: new THREE.Vector3(), up: new THREE.Vector3(), fwd: new THREE.Vector3(), at: new THREE.Vector3() }), []);
  const handPos = (pull: number, out: THREE.Vector3) => {
    const cam = camera as THREE.PerspectiveCamera;
    hand.right.setFromMatrixColumn(cam.matrixWorld, 0);
    hand.up.setFromMatrixColumn(cam.matrixWorld, 1);
    cam.getWorldDirection(hand.fwd);
    return out
      .copy(cam.position)
      .addScaledVector(hand.right, 0.15 - pull * 0.02)
      .addScaledVector(hand.up, -0.14 - pull * 0.035)
      .addScaledVector(hand.fwd, 0.62 - pull * 0.07);
  };

  /** One physics step for the ball. */
  const step = (b: Shot, h: number) => {
    const prevY = b.pos.y;
    b.vel.y -= G * h;
    b.pos.addScaledVector(b.vel, h);
    // floor
    if (b.pos.y < BALL_R) {
      b.pos.y = BALL_R;
      if (b.vel.y < 0) {
        if (b.vel.y < -0.8) sound.blip(110, 0.08, Math.min(0.12, -b.vel.y * 0.03), "sine", 60);
        b.vel.y = -b.vel.y * 0.6;
        if (b.vel.y < 0.25) b.vel.y = 0;
        b.vel.x *= 0.86;
        b.vel.z *= 0.86;
        b.floor = true;
      }
    }
    // the room
    if (b.pos.x > WALL_X - BALL_R) ((b.pos.x = WALL_X - BALL_R), (b.vel.x = -Math.abs(b.vel.x) * 0.5));
    if (b.pos.x < -6 + BALL_R) ((b.pos.x = -6 + BALL_R), (b.vel.x = Math.abs(b.vel.x) * 0.5));
    if (b.pos.z < -4 + BALL_R) ((b.pos.z = -4 + BALL_R), (b.vel.z = Math.abs(b.vel.z) * 0.5));
    if (b.pos.z > 4 - BALL_R) ((b.pos.z = 4 - BALL_R), (b.vel.z = -Math.abs(b.vel.z) * 0.5));
    // backboard
    if (
      b.vel.x > 0 &&
      b.pos.x + BALL_R > BOARD_FRONT &&
      b.pos.x < BOARD_FRONT + BOARD.t + BALL_R &&
      Math.abs(b.pos.z - HOOP_Z) < BOARD.w / 2 &&
      b.pos.y > BOARD.bottom - BALL_R * 0.5 &&
      b.pos.y < BOARD.bottom + BOARD.h + BALL_R * 0.5
    ) {
      b.pos.x = BOARD_FRONT - BALL_R;
      if (b.vel.x > 0.6) sound.blip(190, 0.06, 0.1, "triangle", 120);
      b.vel.x = -b.vel.x * 0.55;
      b.vel.y *= 0.92;
      b.vel.z *= 0.92;
      b.board = true;
    }
    // rim: the closest point on the ring, then a sphere-tube contact
    let dx = b.pos.x - RIM.x;
    let dz = b.pos.z - RIM.z;
    let hd = Math.hypot(dx, dz);
    if (hd < 1e-5) ((dx = 1), (dz = 0), (hd = 1));
    const qx = RIM.x + (dx / hd) * RIM_R;
    const qz = RIM.z + (dz / hd) * RIM_R;
    const nx = b.pos.x - qx;
    const ny = b.pos.y - RIM.y;
    const nz = b.pos.z - qz;
    const dist = Math.hypot(nx, ny, nz);
    const reach = BALL_R + TUBE;
    if (dist < reach && dist > 1e-6) {
      const ux = nx / dist, uy = ny / dist, uz = nz / dist;
      b.pos.set(qx + ux * reach, RIM.y + uy * reach, qz + uz * reach);
      const vn = b.vel.x * ux + b.vel.y * uy + b.vel.z * uz;
      if (vn < 0) {
        b.vel.x -= 1.5 * vn * ux;
        b.vel.y -= 1.5 * vn * uy;
        b.vel.z -= 1.5 * vn * uz;
        b.vel.multiplyScalar(0.9);
        const now = performance.now();
        if (-vn > 0.35 && now - b.lastClang > 90) {
          sound.blip(680, 0.09, Math.min(0.1, -vn * 0.04), "square", 520);
          b.lastClang = now;
        }
      }
      b.rim = true;
    }
    // through the hoop, from above
    if (!b.made && prevY >= RIM.y && b.pos.y < RIM.y && b.vel.y < 0 && Math.hypot(b.pos.x - RIM.x, b.pos.z - RIM.z) < RIM_R - BALL_R * 0.3) {
      b.made = true;
      b.madeAt = b.t;
      st.current.bulge = 1;
      sound.blip(2600, 0.12, 0.03, "sine", 1800); // swish
    }
    b.t += h;
  };

  const finishShot = () => {
    const s = st.current;
    const b = shot.current;
    b.active = false;
    s.shots++;
    if (b.made) {
      s.made++;
      s.streak++;
      if (s.streak > s.best) {
        s.best = s.streak;
        saveNumber(BEST_KEY, s.best);
      }
      const kind = !b.rim && !b.board ? "Swish!" : b.board && !b.rim ? "Bank shot!" : "In!";
      say(s.streak >= 3 ? `${kind} ${s.streak} in a row` : kind, 1400);
      if (s.streak >= 3) [0, 120].forEach((ms, i) => setTimeout(() => sound.blip(988 * (i ? 1.5 : 1), 0.4, 0.05), ms));
    } else {
      s.streak = 0;
      say(!b.rim && !b.board ? "Air ball" : b.rim ? "Off the rim" : "Off the board", 1100);
    }
    updateHud();
    s.reloadAt = performance.now() + 700;
  };

  /** Shoot from the hands. power 1 is on target; side pulls it left/right (radians of heading). */
  const shoot = (power = 1, side = 0) => {
    const s = st.current;
    if (!s.holding) return;
    s.holding = false;
    const b = shot.current;
    handPos(0, b.pos);
    // the speed that drops it through the middle of the rim at this launch angle
    const dxz = Math.hypot(RIM.x - b.pos.x, RIM.z - b.pos.z);
    const h = RIM.y + 0.02 - b.pos.y;
    const v = Math.sqrt((G * dxz * dxz) / (2 * Math.cos(LAUNCH) ** 2 * Math.max(0.05, dxz * Math.tan(LAUNCH) - h)));
    const k = power < 0.42 ? 0.72 : 1 + (power - 1) * 0.2;
    const speed = v * k * (1 + (Math.random() - 0.5) * 0.012);
    const heading = Math.atan2(RIM.z - b.pos.z, RIM.x - b.pos.x) + side;
    b.vel.set(Math.cos(heading) * Math.cos(LAUNCH) * speed, Math.sin(LAUNCH) * speed, Math.sin(heading) * Math.cos(LAUNCH) * speed);
    Object.assign(b, { active: true, t: 0, made: false, madeAt: 0, rim: false, board: false, floor: false });
    sound.whoosh();
    if (reduced) {
      // play it out at once
      for (let i = 0; i < 240 * 6 && !done(b); i++) step(b, 1 / 240);
      finishShot();
    }
  };
  const done = (b: Shot) => {
    const resting = b.floor && b.vel.lengthSq() < 0.04;
    return resting || b.t > 5 || (b.made && b.t - b.madeAt > 1.1) || (b.floor && b.t > 2.8);
  };

  // start / end a game
  useEffect(() => {
    if (!playing) return;
    const s = stage();
    const g = st.current;
    const html = document.documentElement;
    const stop = () => setPlaying(false);
    const touch = matchMedia("(hover: none)").matches;
    s.focus = focusPose();
    html.classList.add("is-zoomed");
    g.hud = makeGameHud({
      name: "Hoops",
      catcherLabel: "Hoop: press, pull back and flick up to shoot, or press Space",
      hint: touch ? "Drag down, flick up to shoot" : "Press, pull back, flick up to shoot",
      fields: [
        { key: "made", label: "Made", initial: "0/0", live: true },
        { key: "streak", label: "Streak" },
        { key: "best", label: "Best streak" },
      ],
      onBack: stop,
    });
    Object.assign(g, { made: 0, shots: 0, streak: 0, holding: true, reloadAt: -1, pressing: false, pull: 0 });
    shot.current.active = false;
    updateHud();
    const h = g.hud;
    const swing = swingTracker();
    const onDown = (e: PointerEvent) => {
      if (!g.holding) return;
      g.pressing = true;
      g.pull = 0;
      swing.start(e);
      h.catcher.setPointerCapture?.(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (g.pressing) g.pull = swing.move(e);
    };
    const onUp = (e: PointerEvent) => {
      if (!g.pressing) return;
      g.pressing = false;
      h.catcher.releasePointerCapture?.(e.pointerId);
      const r = swing.release(e);
      g.pull = 0;
      if (r.vy < 0.3 || r.travelled < 12) {
        say(touch ? "Drag down, then flick up" : "Pull back, then flick up", 1100);
        return;
      }
      shoot(r.vy / IDEAL_FLICK, THREE.MathUtils.clamp(r.vx * 0.06, -0.12, 0.12));
    };
    h.catcher.addEventListener("pointerdown", onDown);
    h.catcher.addEventListener("pointermove", onMove);
    h.catcher.addEventListener("pointerup", onUp);
    h.catcher.addEventListener("pointercancel", () => ((g.pressing = false), (g.pull = 0)));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") stop();
      if ((e.key === " " || e.key === "Enter") && document.activeElement !== h.back) {
        if (e.repeat) return;
        e.preventDefault();
        shoot(1, 0);
      }
    };
    let wheel = 0;
    const onWheel = (e: WheelEvent) => {
      wheel += Math.abs(e.deltaY);
      if (wheel > 60) stop();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("wheel", onWheel, { passive: true });
    const focusIn = setTimeout(() => h.catcher.focus({ preventScroll: true }), 300);
    return () => {
      clearTimeout(focusIn);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("wheel", onWheel);
      h.root.remove();
      g.hud = null;
      g.holding = false;
      s.focus = null;
      html.classList.remove("is-zoomed");
      if (g.shots) announceResult(g.made / g.shots >= 0.4 ? "good" : "meh");
      // the ball goes back on the floor under the hoop
      shot.current.active = false;
      shot.current.pos.copy(REST);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  useEffect(() => {
    const open = () => setPlaying(true);
    window.addEventListener("hoops:open", open);
    return () => window.removeEventListener("hoops:open", open);
  }, []);

  const spinAxis = useMemo(() => new THREE.Vector3(), []);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }, dt) => {
    const s = st.current;
    const b = shot.current;
    const m = ball.current;
    if (!m) return;
    const frame = Math.min(dt, 0.05);

    if (b.active && !reduced) {
      const n = Math.max(1, Math.round(frame * 240));
      for (let i = 0; i < n; i++) step(b, frame / n);
      if (done(b)) finishShot();
    }
    if (playing && s.reloadAt > 0 && performance.now() > s.reloadAt) {
      s.reloadAt = -1;
      s.holding = true;
    }

    if (playing && s.holding) {
      // in your hands, drawn back as you pull, with a little breathing bob
      handPos(s.pressing ? s.pull : 0, tmp);
      tmp.y += reduced ? 0 : Math.sin(clock.elapsedTime * 2.2) * 0.004;
      m.position.lerp(tmp, Math.min(1, dt * 18));
    } else {
      m.position.copy(b.pos);
      // rolling / spinning look: about the axis square to its travel
      const speed = Math.hypot(b.vel.x, b.vel.z);
      if (b.active && speed > 0.01) {
        spinAxis.set(b.vel.z, 0, -b.vel.x).normalize();
        m.rotateOnWorldAxis(spinAxis, (speed / BALL_R) * frame * (b.floor ? 1 : -0.35));
      }
    }
    // its shadow on the floor
    if (ballShadow.current) {
      const hgt = Math.max(0, m.position.y - BALL_R);
      ballShadow.current.position.set(m.position.x, 0.004, m.position.z);
      ballShadow.current.scale.setScalar(1 + hgt * 0.6);
      (ballShadow.current.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.7 - hgt * 0.35);
      ballShadow.current.visible = !(playing && s.holding);
    }
    // the net: swishes when a shot drops, then settles
    if (s.bulge > 0.001) {
      s.bulge *= Math.exp(-frame * 4);
      net.shape(s.bulge, Math.sin(clock.elapsedTime * 18) * s.bulge);
    } else if (s.bulge > 0) {
      s.bulge = 0;
      net.shape(0, 0);
    }
  });

  const move = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (playing || hover) return;
    document.body.style.cursor = "pointer";
    sound.tick();
    const best = st.current.best;
    setHover({ box: hitBox, label: best ? `Play · Hoops (best streak ${best})` : "Play · Hoops" });
  };
  const leave = () => {
    document.body.style.cursor = "";
    setHover(null);
  };
  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (playing) return;
    leave();
    sound.click();
    sound.whoosh();
    setPlaying(true);
  };
  const handlers = { onPointerMove: move, onPointerLeave: leave, onClick: click };
  const rimColor = useMemo(() => new THREE.Color(ORANGE).multiplyScalar(0.9), []);

  return (
    <>
      {/* backboard on its wall bracket, facing into the room (-x) */}
      <group position={[BOARD_FRONT + BOARD.t / 2, BOARD.bottom + BOARD.h / 2, HOOP_Z]} rotation-y={-Math.PI / 2}>
        <mesh position-z={-(WALL_X - BOARD_FRONT) + 0.012} raycast={() => null}>
          <planeGeometry args={[BOARD.w * 1.5, BOARD.h * 1.6]} />
          <meshBasicMaterial map={shade} transparent depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh {...handlers}>
          <boxGeometry args={[BOARD.w, BOARD.h, BOARD.t]} />
          <meshBasicMaterial color="#111" toneMapped={false} />
        </mesh>
        <mesh position-z={BOARD.t / 2 + 0.0008} raycast={() => null}>
          <planeGeometry args={[BOARD.w - 0.02, BOARD.h - 0.02]} />
          <meshBasicMaterial map={boardTex} color={[0.72, 0.7, 0.67]} toneMapped={false} />
        </mesh>
        {/* bracket arms to the wall */}
        {[-0.18, 0.18].map((z) => (
          <mesh key={z} position={[z, 0, -(WALL_X - BOARD_FRONT) / 2]} raycast={() => null}>
            <boxGeometry args={[0.03, 0.03, WALL_X - BOARD_FRONT]} />
            <meshBasicMaterial color="#1c1c1c" toneMapped={false} />
          </mesh>
        ))}
      </group>
      {/* rim, its plate, and the net */}
      <mesh position={RIM} rotation-x={Math.PI / 2} {...handlers}>
        <torusGeometry args={[RIM_R, TUBE, 10, 48]} />
        <meshBasicMaterial color={rimColor} toneMapped={false} />
      </mesh>
      <mesh position={[(RIM.x + RIM_R + BOARD_FRONT) / 2, RIM.y - 0.012, HOOP_Z]} raycast={() => null}>
        <boxGeometry args={[BOARD_FRONT - (RIM.x + RIM_R) + 0.01, 0.024, 0.1]} />
        <meshBasicMaterial color={rimColor} toneMapped={false} />
      </mesh>
      <lineSegments geometry={net.geometry} position={RIM} raycast={() => null}>
        <lineBasicMaterial color="#d8d3ca" transparent opacity={0.85} toneMapped={false} />
      </lineSegments>
      {/* the ball */}
      <mesh ref={ball} position={REST} material={ballMat} raycast={() => null}>
        <sphereGeometry args={[BALL_R, 32, 20]} />
      </mesh>
      <mesh ref={ballShadow} rotation-x={-Math.PI / 2} raycast={() => null}>
        <planeGeometry args={[BALL_R * 3, BALL_R * 3]} />
        <meshBasicMaterial map={shade} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <HoverBox target={hover} />
    </>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { stage } from "../../lib/stage";
import { sound } from "../../lib/sound";
import { HoverBox, type HoverTarget } from "./hover";
import { ORANGE } from "./util";

/**
 * Darts, for fun. A regulation board on the back wall right of the jukebox (bull at 1.73 m). Click it and
 * the camera steps up to the line, with the next dart in your hand. Point at the target, press, pull back and
 * flick up to throw: the flick's speed is the power (soft lands low or falls short, hard flies high) and any
 * sideways motion pulls it off line; the hand sways a little too. Space throws a clean dart (keyboard).
 * Real scoring (20-1-18 order, doubles, trebles, 25, bull), three darts a round, best round kept in this
 * browser. Darts that miss the board bounce off the wall and drop. Esc, the back button or a scroll ends
 * the game. Reduced motion: no sway, no flight, darts land straight away.
 */

// three.js coords: back wall at z = -4
const BOARD_R = 0.2255; // whole board, numbers ring included (m)
const CENTER = new THREE.Vector3(5.35, 1.73, -4 + 0.02);
const FACE_Z = CENTER.z + 0.0185; // the sisal face
const WALL_Z = -4;
const SECTORS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
// ring radii in mm
const R_BULL = 6.35, R_25 = 15.9, R_T0 = 99, R_T1 = 107, R_D0 = 162, R_D1 = 170;
const BEST_KEY = "sk-darts-best";
const DARTS_PER_ROUND = 3;
const IDEAL_FLICK = 2.4; // upward release speed (viewport heights per second) that lands where you aimed

type Hit = { label: string; points: number; onBoard: boolean };

/** Score a hit at (x, y) metres from the bull, x to the right, y up. */
function score(x: number, y: number): Hit {
  const r = Math.hypot(x, y) * 1000;
  if (r > BOARD_R * 1000) return { label: "Miss", points: 0, onBoard: false };
  if (r <= R_BULL) return { label: "Bull", points: 50, onBoard: true };
  if (r <= R_25) return { label: "25", points: 25, onBoard: true };
  if (r > R_D1) return { label: "Miss", points: 0, onBoard: true };
  const deg = (Math.atan2(x, y) * 180) / Math.PI; // clockwise from 12 o'clock
  const n = SECTORS[Math.floor((((deg + 9) % 360) + 360) % 360 / 18)];
  if (r >= R_D0) return { label: `D${n}`, points: n * 2, onBoard: true };
  if (r >= R_T0 && r <= R_T1) return { label: `T${n}`, points: n * 3, onBoard: true };
  return { label: String(n), points: n, onBoard: true };
}

function boardTexture() {
  const S = 1024;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const px = S / 2 / (BOARD_R * 1000); // px per mm
  g.translate(S / 2, S / 2);
  g.fillStyle = "#121110";
  g.beginPath();
  g.arc(0, 0, S / 2, 0, Math.PI * 2);
  g.fill();
  const ring = (r0: number, r1: number, a0: number, a1: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(0, 0, r1 * px, a0, a1);
    g.arc(0, 0, r0 * px, a1, a0, true);
    g.closePath();
    g.fill();
  };
  const step = (Math.PI * 2) / 20;
  for (let i = 0; i < 20; i++) {
    const a0 = -Math.PI / 2 - step / 2 + i * step;
    const a1 = a0 + step;
    const dark = i % 2 === 0;
    const single = dark ? "#1b1a18" : "#e4d6b6";
    const scoring = dark ? "#b8332a" : "#2c7046";
    ring(R_D0, R_D1, a0, a1, scoring);
    ring(R_T1, R_D0, a0, a1, single);
    ring(R_T0, R_T1, a0, a1, scoring);
    ring(R_25, R_T0, a0, a1, single);
  }
  g.fillStyle = "#2c7046";
  g.beginPath();
  g.arc(0, 0, R_25 * px, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#b8332a";
  g.beginPath();
  g.arc(0, 0, R_BULL * px, 0, Math.PI * 2);
  g.fill();
  // the wire spider
  g.strokeStyle = "rgba(190,190,185,0.75)";
  g.lineWidth = 2;
  for (const r of [R_BULL, R_25, R_T0, R_T1, R_D0, R_D1]) {
    g.beginPath();
    g.arc(0, 0, r * px, 0, Math.PI * 2);
    g.stroke();
  }
  for (let i = 0; i < 20; i++) {
    const a = -Math.PI / 2 - step / 2 + i * step;
    g.beginPath();
    g.moveTo(Math.cos(a) * R_25 * px, Math.sin(a) * R_25 * px);
    g.lineTo(Math.cos(a) * R_D1 * px, Math.sin(a) * R_D1 * px);
    g.stroke();
  }
  // numbers
  g.fillStyle = "#e9e4da";
  g.font = "800 44px 'Archivo Variable', 'Geist Variable', system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  for (let i = 0; i < 20; i++) {
    const a = -Math.PI / 2 + i * step;
    g.fillText(String(SECTORS[i]), Math.cos(a) * 197 * px, Math.sin(a) * 197 * px);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** A dart: tip at the origin, pointing down -z, flights toward +z. */
function makeDart(flight: THREE.Material) {
  const d = new THREE.Group();
  const steel = new THREE.MeshBasicMaterial({ color: "#8c8f93", toneMapped: false });
  const barrel = new THREE.MeshBasicMaterial({ color: "#3b3d41", toneMapped: false });
  const shaftM = new THREE.MeshBasicMaterial({ color: "#0d0d0e", toneMapped: false });
  const along = (r0: number, r1: number, len: number, z: number, m: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 10), m);
    mesh.rotation.x = Math.PI / 2; // cylinder axis y -> z
    mesh.position.z = z + len / 2;
    d.add(mesh);
  };
  along(0.0003, 0.0012, 0.028, 0, steel);
  along(0.0034, 0.0038, 0.045, 0.028, barrel);
  along(0.0019, 0.0019, 0.036, 0.073, shaftM);
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.016, 0.012);
  shape.lineTo(0.016, 0.034);
  shape.lineTo(0, 0.04);
  shape.closePath();
  const fg = new THREE.ShapeGeometry(shape);
  for (let k = 0; k < 4; k++) {
    const f = new THREE.Mesh(fg, flight);
    // the shape lies in x/y; stand it along +z (toward the tail) and fan four vanes round the shaft
    f.rotation.set(Math.PI / 2, 0, 0);
    const holder = new THREE.Group();
    holder.rotation.z = (k * Math.PI) / 2;
    holder.position.z = 0.072;
    holder.add(f);
    d.add(holder);
  }
  d.traverse((o) => ((o as THREE.Mesh).raycast = () => null));
  d.scale.setScalar(1.25); // a touch over life size, so they read at this distance
  return d;
}

type Dart = {
  obj: THREE.Group;
  state: "rack" | "held" | "flying" | "stuck" | "falling" | "gone";
  power: number;
  short: boolean;
  snap: boolean; // just picked up: appear in the hand, don't slide there
  t: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  wobble: number;
  vel: THREE.Vector3;
  spin: number;
};

function makeHud(onBack: () => void) {
  const root = document.createElement("div");
  root.className = "darts";
  root.innerHTML = `
    <div class="darts-catch" tabindex="-1" aria-label="Dartboard: move to aim, click, tap or press Space to throw"></div>
    <div class="darts-callout mono" aria-hidden="true"></div>
    <div class="darts-hud" role="dialog" aria-label="Darts">
      <p class="darts-row mono">
        <span class="darts-name">Darts</span>
        <span class="darts-throws" aria-live="polite">– · – · –</span>
        <span>Round <b class="darts-round">0</b></span>
        <span>Best <b class="darts-best">0</b></span>
      </p>
      <p class="darts-hint mono muted">Point · press, pull back, flick up to throw</p>
      <button type="button" class="btn darts-back"><span aria-hidden="true">←</span> Back to the loft <span class="screen-key" aria-hidden="true">Esc</span></button>
    </div>`;
  document.body.appendChild(root);
  const q = <T extends Element>(s: string) => root.querySelector(s) as T;
  q<HTMLButtonElement>(".darts-back").addEventListener("click", onBack);
  return {
    root,
    catcher: q<HTMLDivElement>(".darts-catch"),
    callout: q<HTMLDivElement>(".darts-callout"),
    throws: q<HTMLSpanElement>(".darts-throws"),
    round: q<HTMLElement>(".darts-round"),
    best: q<HTMLElement>(".darts-best"),
    hint: q<HTMLElement>(".darts-hint"),
    back: q<HTMLButtonElement>(".darts-back"),
  };
}

const readBest = () => {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
};
const saveBest = (n: number) => {
  try {
    localStorage.setItem(BEST_KEY, String(n));
  } catch {
    /* storage blocked: fine */
  }
};
const gauss = () => {
  let u = 0, v = 0;
  while (!u) u = Math.random();
  while (!v) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};

// where the three darts sit while nobody's playing: T20, 1 and 5 (board coords, m)
const RACK = [
  [0.0, 0.103, 0.05],
  [0.03, 0.13, -0.06],
  [-0.045, 0.125, 0.09],
];

export function Darts() {
  const { camera, size } = useThree();
  const reduced = stage().reduced;
  const face = useMemo(boardTexture, []);
  const shade = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(64, 64, 30, 64, 64, 64);
    grad.addColorStop(0, "rgba(0,0,0,0.7)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }, []);
  const flightMats = useMemo(
    () => [
      new THREE.MeshBasicMaterial({ color: new THREE.Color(ORANGE).multiplyScalar(0.8), side: THREE.DoubleSide, toneMapped: false }),
      new THREE.MeshBasicMaterial({ color: "#151515", side: THREE.DoubleSide, toneMapped: false }),
      new THREE.MeshBasicMaterial({ color: "#d9d2c4", side: THREE.DoubleSide, toneMapped: false }),
    ],
    [],
  );
  const darts = useMemo<Dart[]>(
    () =>
      [0, 1, 2].map((i) => ({
        obj: makeDart(flightMats[i]),
        state: "rack" as const,
        power: 1,
        short: false,
        snap: false,
        t: 0,
        from: new THREE.Vector3(),
        to: new THREE.Vector3(),
        wobble: 0,
        vel: new THREE.Vector3(),
        spin: 0,
      })),
    [flightMats],
  );
  const rack = useMemo(() => {
    const g = new THREE.Group();
    darts.forEach((d) => g.add(d.obj));
    return g;
  }, [darts]);
  const reticle = useRef<THREE.Group>(null);
  const [hover, setHover] = useState<HoverTarget>(null);
  const [playing, setPlaying] = useState(false);
  const game = useRef({
    aimNdc: new THREE.Vector2(0, 0),
    aim: new THREE.Vector3(CENTER.x, CENTER.y, FACE_Z),
    sway: new THREE.Vector2(),
    thrown: 0,
    hits: [] as Hit[],
    round: 0,
    best: readBest(),
    roundEndAt: -1,
    hud: null as ReturnType<typeof makeHud> | null,
    calloutUntil: 0,
    // the throwing gesture
    pressing: false,
    press: { x: 0, y: 0 },
    samples: [] as { x: number; y: number; t: number }[],
    pull: 0,
    locked: new THREE.Vector3(),
    reloadAt: -1,
  });

  const hitBox = useMemo(
    () => new THREE.Box3(new THREE.Vector3(CENTER.x - BOARD_R - 0.03, CENTER.y - BOARD_R - 0.03, CENTER.z - 0.03), new THREE.Vector3(CENTER.x + BOARD_R + 0.03, CENTER.y + BOARD_R + 0.03, CENTER.z + 0.08)),
    [],
  );

  // darts resting in the board: point straight in, tails tipped up a touch
  const placeStuck = (d: Dart, x: number, y: number, tilt = 0) => {
    d.obj.position.set(CENTER.x + x, CENTER.y + y, FACE_Z - 0.008);
    d.obj.rotation.set(-0.16 + tilt * 0.3, tilt * 0.4, tilt);
    d.obj.visible = true;
  };
  const toRack = () => darts.forEach((d, i) => {
    d.state = "rack";
    placeStuck(d, RACK[i][0], RACK[i][1], RACK[i][2]);
  });
  useEffect(() => {
    toRack();
    return () => {
      face.dispose();
      shade.dispose();
      flightMats.forEach((m) => m.dispose());
      rack.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const focusPose = (): NonNullable<ReturnType<typeof stage>["focus"]> => {
    const cam = camera as THREE.PerspectiveCamera;
    const t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const fill = 0.4; // board height as a share of the view: room to see the wall round it
    const dia = BOARD_R * 2;
    const d = Math.max(dia / fill / (2 * t), dia / 0.62 / (2 * t * cam.aspect));
    // square on to the board at bull height, looking straight at the bull
    return { p: [CENTER.x, CENTER.y, FACE_Z + d], l: [CENTER.x, CENTER.y, FACE_Z] };
  };

  const updateHud = () => {
    const g = game.current;
    const h = g.hud;
    if (!h) return;
    const marks = Array.from({ length: DARTS_PER_ROUND }, (_, i) => g.hits[i]?.label ?? "–");
    h.throws.textContent = marks.join(" · ");
    h.round.textContent = String(g.hits.reduce((n, x) => n + x.points, 0));
    h.best.textContent = String(g.best);
  };
  const callout = (text: string, ms = 1300) => {
    const h = game.current.hud;
    if (!h) return;
    h.callout.textContent = text;
    h.callout.classList.remove("is-on");
    void h.callout.offsetWidth; // restart the transition
    h.callout.classList.add("is-on");
    game.current.calloutUntil = performance.now() + ms;
  };

  /** Throw the dart in hand. power 1 lands on the aim; under it lands low (or short), over it high. */
  const throwDart = (power = 1, side = 0) => {
    const g = game.current;
    const d = darts[g.thrown];
    if (!d || d.state !== "held" || g.roundEndAt > 0) return;
    g.thrown++;
    const aim = g.pressing ? g.locked : g.aim;
    const spread = reduced ? 0.004 : 0.007;
    d.power = power;
    d.short = power < 0.42;
    if (d.short) {
      // too soft: it never reaches the board and drops onto the floor in front of it
      d.to.set(aim.x + side, 0.02, FACE_Z + 0.35 + (0.42 - power) * 1.6);
    } else {
      const lift = THREE.MathUtils.clamp((power - 1) * 0.16, -0.32, 0.32);
      d.to.set(aim.x + g.sway.x + side + gauss() * spread, aim.y + g.sway.y + lift + gauss() * spread, FACE_Z - 0.008);
    }
    d.from.copy(d.obj.position); // from the hand, wherever the swing left it
    d.t = 0;
    d.state = "flying";
    d.obj.visible = true;
    g.reloadAt = g.thrown < DARTS_PER_ROUND ? performance.now() + 450 : -1;
    sound.whoosh();
    if (reduced) land(d);
  };

  const land = (d: Dart) => {
    const g = game.current;
    const hit: Hit = d.short ? { label: "Short", points: 0, onBoard: false } : score(d.to.x - CENTER.x, d.to.y - CENTER.y);
    g.hits.push(hit);
    if (d.short) {
      d.state = "gone"; // lies on the floor until the round resets
      d.obj.position.copy(d.to);
      d.obj.rotation.set(Math.PI / 2, 0, Math.random() * Math.PI);
      sound.blip(260, 0.06, 0.08, "square", 110);
    } else if (hit.onBoard) {
      d.state = "stuck";
      d.obj.position.copy(d.to);
      // tails tipped up (as thrown darts sit), so they show their length from the line
      d.obj.rotation.set(-0.34 + (Math.random() - 0.5) * 0.1, (Math.random() - 0.5) * 0.24, Math.random() * Math.PI);
      d.wobble = 1;
      sound.blip(170, 0.07, 0.13, "triangle", 80);
      if (hit.points >= 50) setTimeout(() => sound.blip(1320, 0.35, 0.05), 60);
    } else {
      // off the board: it clatters off the brick and drops
      d.state = "falling";
      d.obj.position.set(d.to.x, d.to.y, WALL_Z + 0.06);
      d.vel.set((Math.random() - 0.5) * 0.6, 0.4, 0.9);
      d.spin = (Math.random() - 0.5) * 14;
      sound.blip(320, 0.05, 0.08, "square", 120);
    }
    updateHud();
    if (g.hits.length >= DARTS_PER_ROUND) {
      const total = g.hits.reduce((n, x) => n + x.points, 0);
      g.round++;
      if (total > g.best) {
        g.best = total;
        saveBest(total);
      }
      updateHud();
      callout(total === 180 ? "One hundred and eighty!" : total >= 100 ? `${total}. Ton up.` : total === 0 ? "0. Next round." : String(total), 1600);
      if (total === 180) [0, 140, 280].forEach((ms, i) => setTimeout(() => sound.blip(1046 * Math.pow(1.26, i), 0.5, 0.05), ms));
      g.roundEndAt = performance.now() + 1700;
    } else {
      const feel = !hit.onBoard && d.power > 1.3 ? " · too hard" : d.power < 0.7 ? " · too soft" : "";
      callout(hit.label + feel, 800);
    }
  };

  const startRound = () => {
    const g = game.current;
    g.thrown = 0;
    g.hits = [];
    g.roundEndAt = -1;
    darts.forEach((d) => {
      d.state = "gone";
      d.obj.visible = false;
    });
    takeDart();
    updateHud();
  };
  const takeDart = () => {
    const g = game.current;
    const d = darts[g.thrown];
    if (!d) return;
    d.state = "held";
    d.obj.visible = true;
    d.snap = true;
    g.reloadAt = -1;
  };

  // start / end a game
  useEffect(() => {
    if (!playing) return;
    const s = stage();
    const g = game.current;
    const html = document.documentElement;
    const stop = () => setPlaying(false);
    s.focus = focusPose();
    html.classList.add("is-zoomed");
    g.hud = makeHud(stop);
    g.round = 0;
    startRound();
    const h = g.hud;
    const touch = matchMedia("(hover: none)").matches;
    if (touch) h.hint.textContent = "Touch the target · drag down, flick up to throw";
    const ndc = (e: PointerEvent) => g.aimNdc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    const sample = (e: PointerEvent) => {
      const now = performance.now();
      g.samples.push({ x: e.clientX, y: e.clientY, t: now });
      while (g.samples.length > 2 && now - g.samples[0].t > 160) g.samples.shift();
    };
    const onMove = (e: PointerEvent) => {
      if (!g.pressing) return ndc(e); // aiming
      sample(e);
      // dragging down draws the dart back; flicking up brings it forward again
      g.pull = THREE.MathUtils.clamp((e.clientY - g.press.y) / (window.innerHeight * 0.14), 0, 1);
    };
    const onDown = (e: PointerEvent) => {
      if (darts[g.thrown]?.state !== "held") return;
      if (touch) {
        ndc(e); // on touch, where you put your finger is the target
        g.aim.copy(aimPoint());
      }
      g.pressing = true;
      g.locked.copy(g.aim);
      g.press = { x: e.clientX, y: e.clientY };
      g.samples = [];
      g.pull = 0;
      sample(e);
      h.catcher.setPointerCapture?.(e.pointerId);
    };
    const onUp = (e: PointerEvent) => {
      if (!g.pressing) return;
      sample(e);
      h.catcher.releasePointerCapture?.(e.pointerId);
      // release velocity over the last ~90 ms of the swing
      const last = g.samples[g.samples.length - 1];
      const first = g.samples.find((p) => last.t - p.t <= 90) ?? g.samples[0];
      const dt = Math.max(16, last.t - first.t) / 1000;
      const vy = (first.y - last.y) / window.innerHeight / dt; // up is positive
      const vx = (last.x - first.x) / window.innerWidth / dt;
      const travelled = Math.hypot(last.x - g.press.x, last.y - g.press.y);
      g.pull = 0;
      if (vy < 0.3 || travelled < 12) {
        // no flick: keep the dart, show how
        g.pressing = false;
        callout(touch ? "Drag down, then flick up" : "Pull back, then flick up", 1100);
        return;
      }
      throwDart(vy / IDEAL_FLICK, THREE.MathUtils.clamp(vx * 0.05, -0.22, 0.22));
      g.pressing = false;
    };
    h.catcher.addEventListener("pointermove", onMove);
    h.catcher.addEventListener("pointerdown", onDown);
    h.catcher.addEventListener("pointerup", onUp);
    h.catcher.addEventListener("pointercancel", () => ((g.pressing = false), (g.pull = 0)));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") stop();
      if ((e.key === " " || e.key === "Enter") && document.activeElement !== h.back) {
        if (e.repeat) return;
        e.preventDefault();
        throwDart(1, 0); // keyboard: a clean throw at the reticle
      }
    };
    let wheel = 0;
    const onWheel = (e: WheelEvent) => {
      wheel += Math.abs(e.deltaY);
      if (wheel > 60) stop();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("wheel", onWheel, { passive: true });
    // keyboard: focus starts on the board (Space throws), Tab reaches the back button
    const focusBack = setTimeout(() => h.catcher.focus({ preventScroll: true }), 300);
    return () => {
      clearTimeout(focusBack);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("wheel", onWheel);
      h.root.remove();
      g.hud = null;
      s.focus = null;
      html.classList.remove("is-zoomed");
      toRack();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  // anything on the page can start a game (e.g. a link, where the board is out of frame on phones)
  useEffect(() => {
    const open = () => setPlaying(true);
    window.addEventListener("darts:open", open);
    return () => window.removeEventListener("darts:open", open);
  }, []);

  useEffect(() => {
    if (playing) stage().focus = focusPose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.width, size.height]);

  const ray = useMemo(() => new THREE.Raycaster(), []);
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, 1), -FACE_Z), []);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const hand = useMemo(() => ({ right: new THREE.Vector3(), up: new THREE.Vector3(), fwd: new THREE.Vector3(), at: new THREE.Vector3(), look: new THREE.Vector3() }), []);
  /** Where the pointer meets the wall plane, kept near the board. */
  const aimPoint = () => {
    const out = new THREE.Vector3(CENTER.x, CENTER.y, FACE_Z);
    ray.setFromCamera(game.current.aimNdc, camera);
    if (ray.ray.intersectPlane(plane, out)) {
      out.x = THREE.MathUtils.clamp(out.x, CENTER.x - 0.45, CENTER.x + 0.45);
      out.y = THREE.MathUtils.clamp(out.y, CENTER.y - 0.4, CENTER.y + 0.4);
    }
    return out;
  };
  useFrame(({ clock }, dt) => {
    const g = game.current;
    const t = clock.elapsedTime;
    const step = Math.min(dt, 0.05);

    if (playing) {
      // aim follows the pointer (held still while you swing); the hand sways a little
      if (!g.pressing) g.aim.lerp(aimPoint(), Math.min(1, dt * 18));
      if (reduced) g.sway.set(0, 0);
      else g.sway.set(0.009 * Math.sin(t * 1.7) + 0.005 * Math.sin(t * 3.9 + 1), 0.008 * Math.sin(t * 1.3 + 2) + 0.004 * Math.sin(t * 4.3));
      const aim = g.pressing ? g.locked : g.aim;
      const holding = darts[g.thrown]?.state === "held";
      if (reticle.current) {
        reticle.current.visible = holding && g.roundEndAt < 0;
        reticle.current.position.set(aim.x + g.sway.x, aim.y + g.sway.y, FACE_Z + 0.004);
      }
      // the dart in your hand: low and right of the eye, drawn back as you pull, pointing at the target
      const held = darts[g.thrown];
      if (held?.state === "held") {
        const cam = camera as THREE.PerspectiveCamera;
        hand.right.setFromMatrixColumn(cam.matrixWorld, 0);
        hand.up.setFromMatrixColumn(cam.matrixWorld, 1);
        cam.getWorldDirection(hand.fwd);
        const pull = g.pressing ? g.pull : 0;
        const bob = reduced ? 0 : Math.sin(t * 2.1) * 0.003;
        hand.at
          .copy(cam.position)
          .addScaledVector(hand.right, 0.085 + pull * 0.008)
          .addScaledVector(hand.up, -0.048 - pull * 0.014 + bob)
          .addScaledVector(hand.fwd, 0.26 - pull * 0.045);
        if (held.snap) held.obj.position.copy(hand.at);
        else held.obj.position.lerp(hand.at, Math.min(1, dt * 20));
        held.snap = false;
        hand.look.set(aim.x + g.sway.x, aim.y + g.sway.y + pull * 0.25, FACE_Z);
        // its tip is -z: look away from the target so the tip points at it
        held.obj.lookAt(tmp.copy(held.obj.position).multiplyScalar(2).sub(hand.look));
        held.obj.rotateZ(0.5);
      }
      if (g.reloadAt > 0 && performance.now() > g.reloadAt) takeDart();
      if (g.roundEndAt > 0 && performance.now() > g.roundEndAt) startRound();
      if (g.hud && g.calloutUntil && performance.now() > g.calloutUntil) {
        g.hud.callout.classList.remove("is-on");
        g.calloutUntil = 0;
      }
    } else if (reticle.current) reticle.current.visible = false;

    for (const d of darts) {
      if (d.state === "flying") {
        d.t += step / 0.34;
        const p = Math.min(1, d.t);
        const pos = tmp.lerpVectors(d.from, d.to, p);
        pos.y += Math.sin(p * Math.PI) * 0.09; // a gentle arc
        d.obj.position.copy(pos);
        // nose follows the arc: up early, dipping into the board
        const pitch = Math.cos(p * Math.PI) * 0.22 - 0.1;
        d.obj.rotation.set(pitch, 0, p * 2.2);
        if (p >= 1) land(d);
      } else if (d.state === "stuck" && d.wobble > 0) {
        d.wobble = Math.max(0, d.wobble - step * 2.6);
        d.obj.rotation.x += Math.sin(t * 55) * 0.012 * d.wobble;
      } else if (d.state === "falling") {
        d.vel.y -= 9.8 * step;
        d.obj.position.addScaledVector(d.vel, step);
        d.obj.rotation.x += d.spin * step;
        d.obj.rotation.z += d.spin * 0.5 * step;
        if (d.obj.position.y <= 0.02) {
          d.obj.position.y = 0.02;
          d.obj.rotation.set(Math.PI / 2, 0, d.obj.rotation.z);
          d.state = "gone"; // lies there until the round resets
        }
      }
    }
  });

  const move = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (playing || hover) return;
    document.body.style.cursor = "pointer";
    sound.tick();
    const best = game.current.best;
    setHover({ box: hitBox, label: best ? `Play · Darts (best ${best})` : "Play · Darts" });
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

  return (
    <>
      <group position={CENTER}>
        <mesh position={[0.012, -0.03, -0.018]} raycast={() => null}>
          <planeGeometry args={[BOARD_R * 2.9, BOARD_R * 2.9]} />
          <meshBasicMaterial map={shade} transparent depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh rotation-x={Math.PI / 2} onPointerMove={move} onPointerLeave={leave} onClick={click}>
          <cylinderGeometry args={[BOARD_R, BOARD_R, 0.036, 72]} />
          <meshBasicMaterial color="#0e0d0c" toneMapped={false} />
        </mesh>
        <mesh position-z={0.0186} raycast={() => null}>
          <circleGeometry args={[BOARD_R, 96]} />
          <meshBasicMaterial map={face} color={[0.78, 0.74, 0.68]} toneMapped={false} />
        </mesh>
      </group>
      <primitive object={rack} />
      <group ref={reticle} visible={false}>
        <mesh raycast={() => null}>
          <ringGeometry args={[0.011, 0.0135, 40]} />
          <meshBasicMaterial color={new THREE.Color(ORANGE).multiplyScalar(1.6)} toneMapped={false} transparent opacity={0.95} depthTest={false} />
        </mesh>
        <mesh raycast={() => null}>
          <circleGeometry args={[0.0022, 16]} />
          <meshBasicMaterial color={new THREE.Color(ORANGE).multiplyScalar(1.6)} toneMapped={false} depthTest={false} />
        </mesh>
      </group>
      <HoverBox target={hover} />
    </>
  );
}

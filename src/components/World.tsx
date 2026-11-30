import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame, useGraph, useThree } from "@react-three/fiber";
import { PerformanceMonitor, useAnimations, useGLTF, useProgress } from "@react-three/drei";
import { Bloom, EffectComposer, Noise, SMAA, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { stage, stationOf } from "../lib/stage";
import { sound } from "../lib/sound";
import { Loft, loftAnchors, loftKeys, type FrameCard, type LoftKey, type LogoCard } from "./world/loft";
import { radialTexture, smooth } from "./world/util";
import { HoverBox, type HoverTarget } from "./world/hover";
import { IntroLines, RevealEffect } from "./world/reveal";
import { WallClock } from "./world/clock";
import { Tabletop } from "./world/tabletop";
import { ShelfPhotos } from "./world/shelfphotos";
import { Darts } from "./world/darts";
import { Hoops } from "./world/hoops";
import { GAME_RESULT, type GameVerdict } from "./world/minigame";
import { Errands, wrap, type Clips, type ErrandKind, type Mover } from "./world/errands";

/* ------------------------------------------------------------------ camera */

// Fallback key (three.js coords) until the loft's own CAM_n / LOOK_n load.
// the hero key (CAM_0 / LOOK_0): the intro's lines are drawn from here before the loft has loaded
const FALLBACK = [{ p: new THREE.Vector3(0.7, 1.65, 6.4), l: new THREE.Vector3(0.9, 1.45, -0.2) }];

function CameraRig() {
  const { camera, size } = useThree();
  const pos = useRef(new THREE.Vector3().copy(FALLBACK[0].p));
  const look = useRef(new THREE.Vector3().copy(FALLBACK[0].l));
  const tp = useMemo(() => new THREE.Vector3(), []);
  const tl = useMemo(() => new THREE.Vector3(), []);
  const tpj = useMemo(() => new THREE.Vector3(), []);
  const tlj = useMemo(() => new THREE.Vector3(), []);
  const away = useMemo(() => new THREE.Vector3(), []);
  const snapped = useRef(false);

  useFrame((_, dt) => {
    const s = stage();
    if (s.focus) {
      // flying to (or parked at) something up close, e.g. the TV
      // held still: up close the pointer is for aiming and clicking, not for parallax
      tp.set(...s.focus.p);
      tl.set(...s.focus.l);
      const d = s.reduced ? 1 : 1 - Math.exp(-dt * 3.2);
      pos.current.lerp(tp, d);
      look.current.lerp(tl, d);
      camera.position.copy(pos.current);
      camera.lookAt(look.current);
      return;
    }
    const keys = loftKeys.length ? loftKeys : FALLBACK;
    const k = Math.min(keys.length - 1, Math.max(0, s.key));
    const i = Math.floor(k);
    const j = Math.min(keys.length - 1, i + 1);
    const f = smooth(0, 1, k - i);
    const tall = size.width < size.height;
    // portrait screens: step back so the subject fits above the text, or take the key's own portrait pose
    const pose = (key: LoftKey, p: THREE.Vector3, l: THREE.Vector3) => {
      if (tall && key.portrait) {
        p.copy(key.portrait.p);
        l.copy(key.portrait.l);
        return;
      }
      p.copy(key.p);
      l.copy(key.l);
      if (tall) {
        p.addScaledVector(away.copy(p).sub(l).normalize(), 1.1);
        l.y -= 0.35;
      }
    };
    pose(keys[i], tp, tl);
    pose(keys[j], tpj, tlj);
    tp.lerp(tpj, f);
    tl.lerp(tlj, f);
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

const GESTURES_IDLE = ["LookAround", "CheckWatch"] as const;

/* ------------------------------------------------------------ facing the visitor
 * Like a person, not a turntable: the head and chest follow the pointer all the time with the feet
 * planted, and only when the pointer has moved well away does the body turn, stepping into it (the
 * foot on the turning side lifts and steps first, the other follows). Applied on top of whatever the
 * mixer has posed this frame, rotating bones about world axes so their local axes don't matter.
 * What he looks at: whatever the camera is up close to (the board, the hoop, the TV); else the pointer;
 * and if the visitor goes quiet for a while, his own thoughts, glancing round until they're back.
 * Away on an errand (errands.ts) the same holds, about the way he faces there; walking he looks ahead,
 * and only standing do his feet turn him.
 */
const REST_YAW = -0.25;
const YAW_RANGE = 0.55; // how far the pointer can pull him round, either way
const TURN_AT = 0.32; // start a step-turn when the head would have to look further than this
const BORED_AFTER = 8; // seconds of a still pointer (and no scrolling) before his mind wanders
const HEAD_Y = 1.6;
type Gaze = "pointer" | "focus" | "drift";
type Reaction = "nod" | "shake";
type BodyState = Mover & {
  yaw: number; from: number; to: number; t: number; dur: number; side: number;
  look: number; pitch: number; lookW: number; want: number; settled: number;
  breathT: number; breathW: number;
  gaze: Gaze; quiet: number; px: number; py: number; pkey: number;
  drift: { yaw: number; pitch: number; next: number };
  blink: boolean; // asks the eyes for a blink (on a turn, a change of gaze)
  react: { kind: Reaction | ""; t: number };
  pending: { kind: Reaction; wait: number } | null;
  // per bone: its pose before our offset, and the pose we left it in. The mixer only rewrites a bone when
  // its animated value changes, so a held pose would otherwise keep our offset and add it again next frame.
  touched: Map<THREE.Object3D, { base: THREE.Quaternion; applied: THREE.Quaternion }>;
};
const UP = new THREE.Vector3(0, 1, 0);
const _right = new THREE.Vector3();
const _legAxis = new THREE.Vector3();
const _toe = new THREE.Vector3();
const _heel = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _pq = new THREE.Quaternion();
const _q = new THREE.Quaternion();
const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
const bump = (x: number) => (x <= 0 || x >= 1 ? 0 : Math.sin(x * Math.PI));
const _fwd = new THREE.Vector3();
const _here = new THREE.Vector3();
const rand = (a: number, b: number) => a + Math.random() * (b - a);
// a resting breath: ~14 a minute, the inhale a little quicker than the long, easy exhale
const BREATH = 4.3;
const breathAt = (t: number) => {
  const p = (t % BREATH) / BREATH;
  return p < 0.42 ? easeInOut(p / 0.42) : 1 - easeInOut((p - 0.42) / 0.58);
};

let frameTouched: BodyState["touched"] | null = null;

/** Rotate a bone about a world-space axis, on top of its current pose. */
function turnBone(bone: THREE.Object3D | undefined, axis: THREE.Vector3, angle: number) {
  if (!bone?.parent || !angle) return;
  if (frameTouched && !frameTouched.has(bone)) {
    frameTouched.set(bone, { base: bone.quaternion.clone(), applied: new THREE.Quaternion() });
  }
  bone.parent.getWorldQuaternion(_pq);
  _axis.copy(axis).applyQuaternion(_pq.invert());
  bone.quaternion.premultiply(_q.setFromAxisAngle(_axis, angle));
}

function face3d(nodes: Record<string, THREE.Object3D>, root: THREE.Group, b: BodyState, s: ReturnType<typeof stage>, dt: number, gesturing: boolean, calm: boolean) {
  // undo last frame's offsets on any bone the mixer didn't rewrite since, then start a fresh record
  for (const [bone, rec] of b.touched) if (bone.quaternion.equals(rec.applied)) bone.quaternion.copy(rec.base);
  b.touched.clear();
  if (s.reduced) {
    root.rotation.y = REST_YAW;
    return;
  }
  frameTouched = b.touched;
  try {
    pose(nodes, root, b, s, dt, gesturing);
    breathe(nodes, b, dt, calm);
  } finally {
    frameTouched = null;
    for (const [bone, rec] of b.touched) rec.applied.copy(bone.quaternion);
  }
}

/** Where he'd like to look: a heading (the whole turn, body and head) and a pitch (+ is up). */
function attend(root: THREE.Group, b: BodyState, s: ReturnType<typeof stage>, dt: number) {
  const moved = Math.abs(s.pointer.x - b.px) + Math.abs(s.pointer.y - b.py) > 0.002 || Math.abs(s.key - b.pkey) > 0.002;
  b.px = s.pointer.x;
  b.py = s.pointer.y;
  b.pkey = s.key;
  b.quiet = moved ? 0 : b.quiet + dt;
  const gaze: Gaze = s.focus ? "focus" : b.quiet > BORED_AFTER ? "drift" : "pointer";
  if (gaze !== b.gaze) {
    b.gaze = gaze;
    b.blink = true; // eyes shut for a moment as attention jumps, like people do
    b.drift.next = rand(0.6, 1.4);
    b.drift.yaw = 0;
    b.drift.pitch = 0;
  }
  if (gaze === "focus" && s.focus) {
    root.getWorldPosition(_here);
    const [x, y, z] = s.focus.l;
    const dx = x - _here.x;
    const dz = z - _here.z;
    return { yaw: Math.atan2(dx, dz), pitch: THREE.MathUtils.clamp(Math.atan2(y - HEAD_Y, Math.hypot(dx, dz)), -0.3, 0.3), turnAt: TURN_AT };
  }
  if (gaze === "drift") {
    // a glance somewhere, a hold, another; now and then back to you, as if checking you're still there
    b.drift.next -= dt;
    if (b.drift.next <= 0) {
      const back = Math.random() < 0.3;
      b.drift.yaw = back ? 0 : rand(-0.7, 0.7);
      b.drift.pitch = back ? 0 : rand(-0.2, 0.06); // mostly a little down, thinking
      b.drift.next = rand(2.2, 5.5);
      if (Math.random() < 0.6) b.blink = true;
    }
    return { yaw: b.rest + b.drift.yaw, pitch: b.drift.pitch, turnAt: 0.9 }; // glances turn the head, not the feet
  }
  // a quick flick of the pointer shouldn't spin him
  return { yaw: b.rest + THREE.MathUtils.clamp(s.pointer.x, -1, 1) * YAW_RANGE, pitch: THREE.MathUtils.clamp(s.pointer.y, -1, 1) * 0.14, turnAt: TURN_AT };
}

function pose(nodes: Record<string, THREE.Object3D>, root: THREE.Group, b: BodyState, s: ReturnType<typeof stage>, dt: number, gesturing: boolean) {
  const k = Math.min(1, dt * 6);
  const aim = attend(root, b, s, dt);
  // walking he looks where he's going; bent over the desk the clip already has him on the screen
  if (b.stance === "walk" || b.stance === "desk") {
    aim.yaw = b.yaw;
    aim.pitch = 0;
  }
  // the feet turn him only so far; past that he looks over his shoulder. An errand can ask for a turn;
  // sitting, walking or at the desk the feet stay put
  const asked = b.turnTo !== null;
  const target = asked ? b.turnTo! : b.stance === "stand" ? b.rest + THREE.MathUtils.clamp(wrap(aim.yaw - b.rest), -1.3, 1.3) : b.yaw;
  b.want = b.yaw + wrap(target - b.yaw);
  const gap = b.want - b.yaw;
  b.settled = Math.abs(gap) > (asked ? 0.02 : aim.turnAt) ? b.settled + dt : 0;

  // step-turn: rotate the root over the turn, the leading foot first; a big turn takes a few steps
  let lead = 0;
  let trail = 0;
  if (b.t < 0 && b.settled > (asked ? 0.02 : 0.18)) {
    const step = THREE.MathUtils.clamp(gap, -1.3, 1.3);
    b.from = b.yaw;
    b.to = b.yaw + step;
    b.side = Math.sign(step); // + turns to his left (he faces +z, his left is +x)
    b.dur = asked ? 0.45 + Math.abs(step) * 0.5 : 0.55 + Math.abs(step) * 0.7;
    b.t = 0;
    if (Math.random() < 0.8) b.blink = true;
  }
  if (b.t >= 0) {
    b.t += dt;
    const p = Math.min(1, b.t / b.dur);
    b.yaw = b.from + (b.to - b.from) * easeInOut(p);
    lead = bump(p / 0.62);
    trail = bump((p - 0.38) / 0.62);
    if (p >= 1) b.t = -1;
  }
  root.rotation.y = b.yaw;
  root.updateWorldMatrix(true, false);

  // legs: lift the stepping foot (thigh forward, knee bent, foot kept roughly flat). Each leg bends about
  // its own axis, square to the way its foot points: the idle stands with the feet turned out (the right
  // one a lot), and bending about the body's axis would aim that knee in at the other leg.
  _right.set(-Math.cos(b.yaw), 0, Math.sin(b.yaw)); // his right, in world space (head pitch below)
  const legs = b.side > 0 ? ["Left", "Right"] : ["Right", "Left"];
  for (const [side, lift] of [[legs[0], lead], [legs[1], trail]] as const) {
    if (!lift) continue;
    const foot = nodes[`${side}Foot`];
    const toe = nodes[`${side}ToeBase`];
    if (!foot || !toe) continue;
    toe.getWorldPosition(_toe);
    foot.getWorldPosition(_heel);
    _toe.sub(_heel).setY(0);
    if (_toe.lengthSq() < 1e-8) _toe.set(Math.sin(b.yaw), 0, Math.cos(b.yaw));
    _legAxis.crossVectors(_toe.normalize(), UP).normalize(); // this leg's "right"
    turnBone(nodes[`${side}UpLeg`], _legAxis, 0.42 * lift);
    turnBone(nodes[`${side}Leg`], _legAxis, -0.8 * lift);
    turnBone(foot, _legAxis, 0.38 * lift);
  }

  // head and chest look the rest of the way, and up/down a little
  b.lookW += ((gesturing ? 0.35 : 1) - b.lookW) * Math.min(1, dt * 3);
  const look = THREE.MathUtils.clamp(wrap(aim.yaw - b.yaw), -0.75, 0.75) * b.lookW;
  const pitch = aim.pitch * b.lookW;
  b.look += (look - b.look) * k;
  b.pitch += (pitch - b.pitch) * k;
  const share: [string, number][] = [["Spine", 0.1], ["Spine1", 0.12], ["Spine2", 0.18], ["Neck", 0.25], ["Head", 0.35]];
  for (const [name, w] of share) turnBone(nodes[name], UP, b.look * w);
  turnBone(nodes.Neck, _right, b.pitch * 0.4);
  turnBone(nodes.Head, _right, b.pitch * 0.6);
  react(nodes, b, s, dt);
}

/** After a game, once the camera is back on him: a nod for a good one, a shake and a shrug for the rest. */
function react(nodes: Record<string, THREE.Object3D>, b: BodyState, s: ReturnType<typeof stage>, dt: number) {
  if (b.pending && !s.focus) {
    b.pending.wait -= dt;
    b.quiet = 0; // he's looking at you for this
    if (b.pending.wait <= 0) {
      b.react = { kind: b.pending.kind, t: 0 };
      b.pending = null;
      b.blink = true;
    }
  }
  if (!b.react.kind) return;
  b.react.t += dt;
  _fwd.set(Math.sin(b.yaw), 0, Math.cos(b.yaw));
  if (b.react.kind === "nod") {
    // two nods, the second smaller
    const p = b.react.t / 0.95;
    if (p >= 1) return void (b.react.kind = "");
    const dip = 0.5 - 0.5 * Math.cos(p * Math.PI * 4);
    const a = -0.15 * dip * (1 - p * 0.45);
    turnBone(nodes.Neck, _right, a * 0.4);
    turnBone(nodes.Head, _right, a * 0.6);
  } else {
    // a slow, rueful shake that dies away, the head dipping a little, the shoulders up and down
    const p = b.react.t / 1.5;
    if (p >= 1) return void (b.react.kind = "");
    const a = 0.17 * Math.sin(p * Math.PI * 5) * (1 - p) * Math.min(1, p * 6);
    turnBone(nodes.Neck, UP, a * 0.4);
    turnBone(nodes.Head, UP, a * 0.6);
    turnBone(nodes.Head, _right, -0.07 * bump(p));
    const shrug = 0.12 * bump(Math.min(1, p * 1.6));
    turnBone(nodes.LeftShoulder, _fwd, shrug);
    turnBone(nodes.RightShoulder, _fwd, -shrug);
  }
}
/** Standing still, the chest rises and the shoulders lift a touch with each breath; the neck takes the
 * tilt back out so the head stays level. Fades out for gestures and the groove. */
function breathe(nodes: Record<string, THREE.Object3D>, b: BodyState, dt: number, calm: boolean) {
  b.breathT += dt;
  b.breathW += ((calm ? 1 : 0) - b.breathW) * Math.min(1, dt * 1.5);
  const v = breathAt(b.breathT) * b.breathW;
  if (v < 1e-4) return;
  _right.set(-Math.cos(b.yaw), 0, Math.sin(b.yaw));
  _fwd.set(Math.sin(b.yaw), 0, Math.cos(b.yaw));
  turnBone(nodes.Spine, _right, 0.006 * v);
  turnBone(nodes.Spine1, _right, 0.014 * v);
  turnBone(nodes.Spine2, _right, 0.02 * v);
  turnBone(nodes.Neck, _right, -0.018 * v);
  turnBone(nodes.Head, _right, -0.022 * v);
  turnBone(nodes.LeftShoulder, _fwd, 0.035 * v);
  turnBone(nodes.RightShoulder, _fwd, -0.035 * v);
}

const GESTURES_CLICK = ["Wave", "LookAround"] as const;

function Avatar({ src }: { src: string }) {
  const place = useRef<THREE.Group>(null); // where he stands: home, or wherever an errand has him
  const group = useRef<THREE.Group>(null);
  const { scene, animations } = useGLTF(src, false, true);
  const clone = useMemo(() => SkeletonUtils.clone(scene), [scene]);
  const { nodes } = useGraph(clone);
  // the body's morph targets (EyesOpen, Blink), by name: the meshes below are rebuilt from geometry, so
  // they need the loader's name map and their own weights from the very first frame
  const morphs = useMemo(() => {
    const m = nodes.avaturn_body as THREE.SkinnedMesh | undefined;
    if (!m?.morphTargetDictionary || !m.morphTargetInfluences) return null;
    return { dictionary: { ...m.morphTargetDictionary }, influences: m.morphTargetInfluences.map(() => 0) };
  }, [nodes]);
  const { actions, mixer } = useAnimations(animations, group);
  const at = useAnchor("avatar");
  const shadow = useMemo(() => radialTexture("rgba(0,0,0,0.7)", "rgba(0,0,0,0.28)"), []);
  const [hover, setHover] = useState<HoverTarget>(null);
  const brain = useRef({ base: "Idle", busy: "", returning: false, next: 9, lastGesture: "", entered: false, errandIn: rand(20, 32), waveHome: false });
  const errand = useRef(new Errands());
  const hitBox = useMemo(() => new THREE.Box3(), []);
  const body = useRef<BodyState>({ yaw: REST_YAW, from: REST_YAW, to: REST_YAW, t: -1, dur: 0.7, side: 1, look: 0, pitch: 0, lookW: 1, want: REST_YAW, settled: 0, breathT: 0, breathW: 1,
    gaze: "pointer", quiet: 0, px: 0, py: 0, pkey: 0, drift: { yaw: 0, pitch: 0, next: 0 },
    blink: false, react: { kind: "", t: 0 }, pending: null, touched: new Map(),
    pos: new THREE.Vector3(), rest: REST_YAW, stance: "stand", turnTo: null,
  });
  // eyes: the scan's eyes read half closed, so "EyesOpen" holds them a little wider; "Blink" blinks
  const face = useRef<THREE.SkinnedMesh>(null);
  const eyes = useRef({ nextBlink: 2.5, t: -1, double: false, since: 9 });

  // a one-shot gesture over the base loop (Idle, or Groove while music plays)
  const gesture = (name: string) => {
    const b = brain.current;
    const act = actions[name];
    const base = actions[b.base];
    // away on an errand, gestures wait: a wave becomes a wave once he's home
    if (errand.current.active) {
      if (name === "Wave") b.waveHome = true;
      return;
    }
    if (!act || !base || b.busy || stage().reduced) return;
    b.busy = name;
    b.returning = false;
    b.lastGesture = name;
    act.reset();
    act.setLoop(THREE.LoopOnce, 1);
    act.clampWhenFinished = true; // hold the last frame: the rest pose (a T-pose) must never bleed in
    act.play();
    base.crossFadeTo(act, 0.4, false);
  };

  // errands drive the base loop: walk, sit, the desk, back to the idle
  const clips = useMemo<Clips>(
    () => ({
      to(name, fade, once = false) {
        const b = brain.current;
        const to = actions[name];
        if (!to || name === b.base) return;
        const from = actions[b.base];
        to.reset();
        to.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
        to.clampWhenFinished = once;
        to.timeScale = 1;
        to.play();
        if (from) from.crossFadeTo(to, fade, false);
        b.base = name;
      },
      time: (name) => actions[name]?.time ?? 0,
      duration: (name) => actions[name]?.getClip().duration ?? 0,
      speed(name, k) {
        const a = actions[name];
        if (a) a.timeScale = k;
      },
    }),
    [actions],
  );

  useEffect(() => {
    const idle = actions["Idle"] ?? actions["IdleV4.2(maya_head)"] ?? Object.values(actions)[0];
    if (!idle) return;
    if (!actions["Idle"]) brain.current.base = idle.getClip().name;
    idle.play();
    if (stage().reduced) {
      idle.paused = true;
      return;
    }
    // say hello when the visitor steps in
    const hello = () => {
      brain.current.entered = true;
      setTimeout(() => gesture("Wave"), 900);
    };
    // how the visitor did at darts or hoops: he reacts once the camera has flown back to him
    const result = (e: Event) => {
      body.current.pending = { kind: (e as CustomEvent<GameVerdict>).detail === "good" ? "nod" : "shake", wait: 1.3 };
    };
    // an errand on demand: dispatch avatar:errand with "desk" or "sofa" (handy from the console)
    const run = (e: Event) => {
      const home = loftAnchors.get("avatar");
      const kind = (e as CustomEvent<ErrandKind>).detail;
      if (home && !stage().reduced && !errand.current.active && !brain.current.busy) errand.current.start(body.current, { x: home.x, z: home.z, yaw: REST_YAW }, kind);
    };
    window.addEventListener("world:entered", hello);
    window.addEventListener(GAME_RESULT, result);
    window.addEventListener("avatar:errand", run);
    return () => {
      window.removeEventListener("world:entered", hello);
      window.removeEventListener(GAME_RESULT, result);
      window.removeEventListener("avatar:errand", run);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actions, mixer]);

  useFrame((_, dt) => {
    if (!group.current) return;
    const s = stage();
    // natural blinks: every 2-6 s, sometimes twice; ~70 ms close, 40 ms hold, 120 ms open
    const f = face.current;
    const dict = f?.morphTargetDictionary;
    const inf = f?.morphTargetInfluences;
    if (dict && inf && dict.EyesOpen !== undefined && dict.Blink !== undefined) {
      const e = eyes.current;
      let blink = 0;
      if (!s.reduced) {
        e.nextBlink -= dt;
        e.since += dt;
        // a blink asked for by a turn or a change of gaze (unless one has only just happened)
        const asked = body.current.blink && e.since > 0.8;
        body.current.blink = false;
        if ((e.nextBlink <= 0 || asked) && e.t < 0) {
          e.t = 0;
          e.since = 0;
          e.double = Math.random() < 0.2;
          e.nextBlink = 2 + Math.random() * 4;
        }
        // a capped step, so slow frames can't skip past the whole blink
        const bdt = Math.min(dt, 0.04);
        if (e.t >= 0) {
          e.t += bdt;
          const c = e.t;
          blink = c < 0.07 ? c / 0.07 : c < 0.11 ? 1 : c < 0.23 ? 1 - (c - 0.11) / 0.12 : 0;
          if (c >= 0.23) {
            if (e.double) {
              e.double = false;
              e.t = -0.0001 - 0.08; // a short pause, then the second blink
            } else e.t = -1;
          }
        } else if (e.t < -1e-5 && e.t > -0.5) {
          e.t += bdt;
          if (e.t >= 0) e.t = 0;
        }
      }
      blink = blink * blink * (3 - 2 * blink);
      inf[dict.Blink] = blink;
      inf[dict.EyesOpen] = 0.75 * (1 - blink);
    }
    const b = brain.current;
    const me = body.current;
    const away = errand.current;
    // the errand moves him first, then the pose (look, step-turns) goes on top of wherever he is
    if (at && !away.active) me.pos.copy(at);
    if (!s.reduced) away.update(dt, me, clips);
    if (!away.active && b.waveHome) {
      b.waveHome = false;
      gesture("Wave");
    }
    place.current?.position.copy(me.pos);
    hitBox.min.set(me.pos.x - 0.32, 0, me.pos.z - 0.22);
    hitBox.max.set(me.pos.x + 0.32, 1.86, me.pos.z + 0.22);
    face3d(nodes, group.current, me, s, dt, !!b.busy, !b.busy && (b.base === "Idle" || b.base === "Sit"));
    if (s.reduced) return;
    // hand back to the base loop half a second before the gesture ends, while it still plays, so the
    // weights always sum to 1; the gestures are baked on the idle's own timeline, so resuming the idle
    // at the gesture's time makes the handover seamless
    if (b.busy) {
      const act = actions[b.busy];
      const base = actions[b.base];
      if (act && base) {
        const dur = act.getClip().duration;
        if (!b.returning && act.time >= dur - 0.55) {
          b.returning = true;
          base.reset();
          if (b.base === "Idle") base.time = act.time % base.getClip().duration;
          base.play();
          act.crossFadeTo(base, 0.5, false);
        } else if (b.returning && act.getEffectiveWeight() <= 0.001) {
          act.stop();
          b.busy = "";
          b.returning = false;
        }
      }
    }
    // groove while the jukebox plays (away on an errand, the music calls him back first)
    const music = sound.enabled && sound.bands().level > 0.02 && !!actions["Groove"];
    // so does the camera going in close (a game, the monitor: at the desk he'd stand in its way)
    if ((music || s.focus) && away.active) away.recall();
    const wantBase = music ? "Groove" : actions["Idle"] ? "Idle" : b.base;
    if (wantBase !== b.base && !b.busy && !away.active) {
      const from = actions[b.base];
      const to = actions[wantBase];
      if (from && to) {
        to.reset().play();
        from.crossFadeTo(to, 0.8, false);
        b.base = wantBase;
      }
    }
    // now and then, an errand: the PC, or a sit on the sofa (only while he's on screen, and at peace)
    if (!away.active && b.entered && s.key < 1.6 && !b.busy && b.base === "Idle" && !s.focus && !me.pending && !me.react.kind) {
      b.errandIn -= dt;
      if (b.errandIn <= 0 && at) {
        b.errandIn = rand(35, 60);
        away.start(me, { x: at.x, z: at.z, yaw: REST_YAW });
      }
    }
    // and in between, something to do (only while he's on screen)
    b.next -= dt;
    if (b.next <= 0) {
      b.next = 9 + Math.random() * 7;
      if (s.key < 1.6 && !b.busy && b.base === "Idle" && !away.active) {
        const pool = GESTURES_IDLE.filter((g) => g !== b.lastGesture && actions[g]);
        if (pool.length) gesture(pool[Math.floor(Math.random() * pool.length)]);
      }
    }
  });

  if (!at) return null;
  return (
    <>
      <group ref={place} position={at}>
        <mesh rotation-x={-Math.PI / 2} position-y={0.012}>
          <planeGeometry args={[1.1, 1.1]} />
          <meshBasicMaterial map={shadow} transparent depthWrite={false} toneMapped={false} />
        </mesh>
        <group ref={group} dispose={null}>
          <primitive object={nodes.Hips} />
          {(["avaturn_body", "avaturn_hair_0", "avaturn_shoes_0", "avaturn_look_0"] as const).map((name) => {
            const m = nodes[name] as THREE.SkinnedMesh | undefined;
            if (!m) return null;
            return (
              <skinnedMesh
                key={name}
                ref={name === "avaturn_body" ? face : undefined}
                {...(name === "avaturn_body" && morphs
                  ? { morphTargetDictionary: morphs.dictionary, morphTargetInfluences: morphs.influences }
                  : {})}
                geometry={m.geometry}
                material={m.material}
                skeleton={m.skeleton}
                frustumCulled={false}
              />
            );
          })}
        </group>
        {/* invisible hit target: hover him to say hi, click for a gesture */}
        <mesh
          position={[0, 0.93, 0]}
          onPointerMove={(e) => {
            e.stopPropagation();
            if (hover) return;
            document.body.style.cursor = "pointer";
            sound.tick();
            setHover({ box: hitBox, label: "Say hi · Samir" });
          }}
          onPointerLeave={() => {
            document.body.style.cursor = "";
            setHover(null);
          }}
          onClick={(e) => {
            e.stopPropagation();
            sound.click();
            // away on an errand: he comes back, and waves once he's home
            if (errand.current.active) {
              errand.current.recall();
              brain.current.waveHome = true;
              return;
            }
            const pool = GESTURES_CLICK.filter((g) => g !== brain.current.lastGesture);
            gesture(pool[Math.floor(Math.random() * pool.length)] ?? "Wave");
          }}
        >
          <boxGeometry args={[0.64, 1.86, 0.44]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>
      <HoverBox target={hover} />
    </>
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

const FPS = 60;

/**
 * Drive the render loop at 60 fps whatever the display's refresh rate: nothing here needs more, and on a
 * 120 or 240 Hz screen rendering every refresh would be 2-4x the GPU work for no visible gain. The canvas
 * runs with frameloop="never" and this advances it; time is passed in seconds, and a long gap (a hidden
 * tab coming back) is clamped so animations and the ball's physics don't leap.
 */
function FrameCap() {
  const advance = useThree((s) => s.advance);
  const clock = useThree((s) => s.clock);
  useEffect(() => {
    const step = 1000 / FPS;
    let last = -Infinity;
    let raf = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      // a little slack for vsync jitter on a 60 Hz display; on faster ones, every second or fourth frame
      if (t - last < step - 2) return;
      last = Math.max(last + step, t - step);
      const now = t / 1000;
      if (now - clock.elapsedTime > 0.1) clock.elapsedTime = now - 1 / FPS;
      advance(now);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [advance, clock]);
  return null;
}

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
  // the intro: lines while loading, then a pixel reveal (both go away once it has played)
  const [introDone, setIntroDone] = useState(false);
  const revealFx = useMemo(() => new RevealEffect(), []);
  useEffect(() => () => revealFx.dispose(), [revealFx]);
  // resolution: up to 1.5x the CSS pixels (sharp enough for a dark, softly lit scene), stepped down toward
  // 1x when the GPU can't hold the frame rate, and back up when it can
  const maxDpr = useMemo(() => Math.max(1, Math.min(window.devicePixelRatio || 1, 1.5)), []);
  const [dpr, setDpr] = useState(maxDpr);
  if (!ok) return null;
  const mobile = window.innerWidth < 760;
  return (
    <Canvas
      className="world-canvas"
      dpr={dpr}
      frameloop="never"
      camera={{ position: FALLBACK[0].p.toArray(), fov: 42, near: 0.05, far: 160 }}
      // no canvas MSAA: the effect composer renders to its own targets, and SMAA smooths the edges there
      gl={{ antialias: false, powerPreference: "high-performance" }}
      onCreated={({ scene }) => {
        scene.background = new THREE.Color("#050403");
      }}
      aria-hidden="true"
    >
      <FrameCap />
      {/* only once the intro has played: loading and the reveal aren't the frame rate to judge by. If it
          can't settle, it stays where it got to */}
      {introDone && (
        <PerformanceMonitor
          factor={1}
          bounds={() => [40, 55]}
          flipflops={4}
          onChange={({ factor }) => setDpr(Math.round((1 + (maxDpr - 1) * factor) * 20) / 20)}
        />
      )}
      <Progress />
      {!introDone && <IntroLines fx={revealFx} onDone={() => setIntroDone(true)} />}
      <CameraRig />
      <StationSound />
      <LiveLights />
      <Suspense fallback={null}>
        <Loft src={loft} frames={frames} logos={logos} labels={labels} />
        <Avatar src={avatar} />
        <LiveProps />
        <WallClock />
        <Tabletop />
        <ShelfPhotos />
        <Darts />
        <Hoops />
      </Suspense>
      {/* SMAA instead of 4x MSAA: the same clean edges on the railings at under half the GPU cost */}
      <EffectComposer multisampling={0}>
        <SMAA />
        <Bloom mipmapBlur luminanceThreshold={1} luminanceSmoothing={0.2} intensity={mobile ? 0.7 : 0.95} radius={0.7} />
        <Noise premultiply opacity={0.3} />
        <Vignette offset={0.3} darkness={0.7} />
        <>{!introDone && <primitive object={revealFx} />}</>
      </EffectComposer>
    </Canvas>
  );
}

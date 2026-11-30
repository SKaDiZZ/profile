import * as THREE from "three";

/**
 * Errands: now and then he leaves his spot to check something on the PC, or to sit on the sofa for a
 * while, then comes back. Straight walks between fixed spots (each route is clear of the furniture), a
 * step-turn at each end. The clips are baked in place (Walk, SitDown, Sit, StandUp, Desk, see
 * blender/animate_avatar.py); this moves and turns him, and the avatar's pose code does the step-turns.
 */

export type Stance = "stand" | "walk" | "sit" | "desk";

/** The bits of the avatar's body state an errand drives. */
export type Mover = {
  pos: THREE.Vector3; // his feet, world space
  yaw: number;
  rest: number; // the way he faces at the spot he's at
  stance: Stance;
  turnTo: number | null; // asks the pose code for a step-turn to this heading
  t: number; // >= 0 while a step-turn plays
};

/** Cross-fades on the avatar's base loop. */
export type Clips = {
  to(name: string, fade: number, once?: boolean): void;
  time(name: string): number;
  duration(name: string): number;
  speed(name: string, k: number): void;
};

export type Spot = { x: number; z: number; yaw: number };
export type ErrandKind = "desk" | "sofa";

export const WALK_V = 0.85; // m/s: the Walk clip's feet move at this speed, so they don't slide
// feet positions: on the sofa he sits back 0.43 m onto the right-hand seat; at the desk he stands at its
// front edge, right of the chair, and bends over it
const SOFA: Spot = { x: 1.0, z: 0.78, yaw: 0 };
const DESK: Spot = { x: 1.82, z: -2.73, yaw: Math.PI };

export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const heading = (from: THREE.Vector3, to: Spot) => Math.atan2(to.x - from.x, to.z - from.z);

type Step =
  | { kind: "face"; to: Spot } // turn toward a spot before walking there
  | { kind: "turn"; yaw: number }
  | { kind: "walk"; to: Spot }
  | { kind: "clip"; name: string; fade: number; once?: boolean; stance?: Stance; lead?: number }
  | { kind: "wait"; s: number; firm?: boolean }; // firm: a recall doesn't cut it short

export class Errands {
  active = false;
  private steps: Step[] = [];
  private i = 0;
  private started = false;
  private t = 0;
  private fading = false;
  private home: Spot = { x: 0, z: 0, yaw: 0 };
  private homeAt = 0; // first step of the walk back
  private activityAt = 0; // first step of the errand itself, once he's there
  private recalled = false;
  private last: ErrandKind | "" = "";

  /** Off he goes. Alternates between errands, so he doesn't do the same thing twice running. */
  start(m: Mover, home: Spot, kind?: ErrandKind) {
    const pick: ErrandKind = kind ?? (this.last === "desk" ? "sofa" : this.last === "sofa" ? "desk" : Math.random() < 0.5 ? "desk" : "sofa");
    this.last = pick;
    this.home = home;
    const spot = pick === "desk" ? DESK : SOFA;
    const there: Step[] =
      pick === "desk"
        ? [
            { kind: "clip", name: "Desk", fade: 0.9, stance: "desk" },
            { kind: "wait", s: rand(9, 15) },
            { kind: "clip", name: "Idle", fade: 0.8, stance: "stand" },
            { kind: "wait", s: 0.8, firm: true }, // straighten up before walking off
          ]
        : [
            { kind: "clip", name: "SitDown", fade: 0.3, once: true, stance: "sit", lead: 0.25 },
            { kind: "clip", name: "Sit", fade: 0.25 },
            { kind: "wait", s: rand(14, 24) },
            { kind: "clip", name: "StandUp", fade: 0.25, once: true, lead: 0.3 },
            { kind: "clip", name: "Idle", fade: 0.3, stance: "stand" },
          ];
    const out: Step[] = [{ kind: "face", to: spot }, { kind: "walk", to: spot }, { kind: "turn", yaw: spot.yaw }];
    const back: Step[] = [{ kind: "face", to: home }, { kind: "walk", to: home }, { kind: "turn", yaw: home.yaw }];
    this.steps = [...out, ...there, ...back];
    this.activityAt = out.length;
    this.homeAt = out.length + there.length;
    this.i = 0;
    this.started = false;
    this.recalled = false;
    this.active = true;
    m.stance = "stand";
  }

  /** Come back now (the visitor clicked him, the music started): cut the errand short, the safe way. */
  recall() {
    this.recalled = true;
  }

  update(dt: number, m: Mover, clips: Clips) {
    if (!this.active) return;
    // called back before the errand has begun: skip it, straight home from wherever he is
    if (this.recalled && this.i < this.activityAt && !(this.steps[this.i].kind === "walk" && this.started)) {
      this.goto(this.homeAt, m);
    }
    const step = this.steps[this.i];
    if (!step) {
      this.active = false;
      m.stance = "stand";
      m.turnTo = null;
      return;
    }
    if (!this.started) {
      this.started = true;
      this.t = 0;
      this.fading = false;
      this.begin(step, m, clips);
    }
    this.t += dt;
    if (this.tick(step, dt, m, clips)) {
      this.i++;
      this.started = false;
    }
  }

  private goto(i: number, m: Mover) {
    this.i = i;
    this.started = false;
    m.turnTo = null;
  }

  private begin(step: Step, m: Mover, clips: Clips) {
    switch (step.kind) {
      case "face":
        m.turnTo = m.yaw + wrap(heading(m.pos, step.to) - m.yaw);
        break;
      case "turn":
        m.turnTo = m.yaw + wrap(step.yaw - m.yaw);
        break;
      case "walk":
        clips.to("Walk", 0.3);
        m.stance = "walk";
        break;
      case "clip":
        clips.to(step.name, step.fade, step.once);
        if (step.stance) m.stance = step.stance;
        break;
    }
  }

  /** Advance a step; true once it's done. */
  private tick(step: Step, dt: number, m: Mover, clips: Clips): boolean {
    switch (step.kind) {
      case "face":
      case "turn": {
        const target = m.turnTo ?? m.yaw;
        if (m.t < 0 && Math.abs(wrap(target - m.yaw)) < 0.03) {
          m.turnTo = null;
          m.rest = step.kind === "turn" ? step.yaw : m.yaw;
          return true;
        }
        return false;
      }
      case "walk": {
        const dx = step.to.x - m.pos.x;
        const dz = step.to.z - m.pos.z;
        const dist = Math.hypot(dx, dz);
        // called back on the way out: stop where he is (the walk home starts from here)
        const stopping = this.recalled && this.i < this.activityAt;
        // ease in over the first steps, ease out over the last half metre
        const v = WALK_V * Math.min(1, 0.3 + this.t / 0.5) * Math.min(1, Math.sqrt(dist / 0.5)) * (stopping ? 0.4 : 1);
        clips.speed("Walk", Math.max(0.4, v / WALK_V));
        if (dist > 1e-3) {
          const d = Math.min(dist, Math.max(v, 0.15) * dt);
          m.pos.x += (dx / dist) * d;
          m.pos.z += (dz / dist) * d;
          if (dist > 0.05) m.yaw += wrap(Math.atan2(dx, dz) - m.yaw) * Math.min(1, dt * 6);
        }
        // hand back to the idle a little before he's there, so the feet settle as he stops
        if (!this.fading && (dist < 0.2 || stopping)) {
          this.fading = true;
          clips.to("Idle", 0.4);
        }
        if (dist < 0.01 || (stopping && this.t > 0.4)) {
          clips.speed("Walk", 1);
          m.stance = "stand";
          m.rest = m.yaw;
          if (stopping) this.goto(this.homeAt - 1, m); // the next step (i + 1) is the walk home
          return true;
        }
        return false;
      }
      case "clip":
        if (!step.once) return true;
        return clips.time(step.name) >= clips.duration(step.name) - (step.lead ?? 0.25);
      case "wait":
        return (this.recalled && !step.firm) || this.t >= step.s;
    }
  }
}

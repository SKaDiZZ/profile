/**
 * Shared bits of the loft's little games (darts, hoops): the overlay with a pointer catcher, a score strip,
 * a callout, a back button; and reading a press-pull-flick swing into a release velocity.
 */

export type GameField = { key: string; label?: string; initial?: string; wide?: boolean; live?: boolean };

export type GameHud = {
  root: HTMLDivElement;
  catcher: HTMLDivElement;
  callout: HTMLDivElement;
  hint: HTMLElement;
  back: HTMLButtonElement;
  fields: Record<string, HTMLElement>;
};

export function makeGameHud(opts: { name: string; catcherLabel: string; hint: string; fields: GameField[]; onBack: () => void }): GameHud {
  const root = document.createElement("div");
  root.className = "game";
  const catcher = document.createElement("div");
  catcher.className = "game-catch";
  catcher.tabIndex = -1;
  catcher.setAttribute("aria-label", opts.catcherLabel);
  const callout = document.createElement("div");
  callout.className = "game-callout";
  callout.setAttribute("aria-hidden", "true");
  const hud = document.createElement("div");
  hud.className = "game-hud";
  hud.setAttribute("role", "dialog");
  hud.setAttribute("aria-label", opts.name);
  const row = document.createElement("p");
  row.className = "game-row mono";
  const name = document.createElement("span");
  name.className = "game-name";
  name.textContent = opts.name;
  row.append(name);
  const fields: Record<string, HTMLElement> = {};
  for (const f of opts.fields) {
    const span = document.createElement("span");
    const value = document.createElement(f.label ? "b" : "span");
    value.textContent = f.initial ?? "0";
    if (f.wide) span.className = "game-wide";
    if (f.live) span.setAttribute("aria-live", "polite");
    if (f.label) span.append(`${f.label} `);
    span.append(value);
    row.append(" ", span); // spaces keep it readable as text (screen readers, copy)
    fields[f.key] = value;
  }
  const hint = document.createElement("p");
  hint.className = "game-hint mono muted";
  hint.textContent = opts.hint;
  const back = document.createElement("button");
  back.type = "button";
  back.className = "btn game-back";
  back.innerHTML = `<span aria-hidden="true">←</span> Back to the loft <span class="screen-key" aria-hidden="true">Esc</span>`;
  back.addEventListener("click", opts.onBack);
  hud.append(row, hint, back);
  root.append(catcher, callout, hud);
  document.body.appendChild(root);
  return { root, catcher, callout, hint, back, fields };
}

/** Flash a callout over the game. Returns a function that hides it early. */
export function sayCallout(hud: GameHud, text: string, ms = 1200) {
  const el = hud.callout;
  el.textContent = text;
  el.classList.remove("is-on");
  void el.offsetWidth; // restart the transition
  el.classList.add("is-on");
  const id = window.setTimeout(() => el.classList.remove("is-on"), ms);
  return () => {
    clearTimeout(id);
    el.classList.remove("is-on");
  };
}

/**
 * A press - pull back - flick gesture. `pull` is 0..1 while dragging down; `release` gives the upward and
 * sideways speed over the last ~90 ms, in viewport heights / widths per second.
 */
export function swingTracker() {
  const samples: { x: number; y: number; t: number }[] = [];
  let x0 = 0;
  let y0 = 0;
  const push = (e: PointerEvent) => {
    const now = performance.now();
    samples.push({ x: e.clientX, y: e.clientY, t: now });
    while (samples.length > 2 && now - samples[0].t > 160) samples.shift();
  };
  return {
    start(e: PointerEvent) {
      samples.length = 0;
      x0 = e.clientX;
      y0 = e.clientY;
      push(e);
    },
    move(e: PointerEvent) {
      push(e);
      return Math.min(1, Math.max(0, (e.clientY - y0) / (window.innerHeight * 0.14)));
    },
    release(e: PointerEvent) {
      push(e);
      const last = samples[samples.length - 1];
      const first = samples.find((p) => last.t - p.t <= 90) ?? samples[0];
      const dt = Math.max(16, last.t - first.t) / 1000;
      return {
        vy: (first.y - last.y) / window.innerHeight / dt,
        vx: (last.x - first.x) / window.innerWidth / dt,
        travelled: Math.hypot(last.x - x0, last.y - y0),
      };
    },
  };
}

/** How the visitor did, sent as a game closes, so the avatar can react once the camera is back on him. */
export type GameVerdict = "good" | "meh";
export const GAME_RESULT = "minigame:result";
export const announceResult = (verdict: GameVerdict) => window.dispatchEvent(new CustomEvent<GameVerdict>(GAME_RESULT, { detail: verdict }));

export const readNumber = (key: string) => {
  try {
    return Number(localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
};
export const saveNumber = (key: string, n: number) => {
  try {
    localStorage.setItem(key, String(n));
  } catch {
    /* storage blocked: fine */
  }
};

// Sound: an ambient loop ("Flashlight – Evolving Ambient Track" by kjartan_abel,
// Freesound, CC BY 4.0) whose colour shifts per station through a filter, plus
// synthesized whooshes, ticks and clicks. If the track can't load, a
// synthesized drone stands in. Nothing plays, or downloads, until the visitor
// opts in with a click.

type Engine = {
  ctx: AudioContext;
  master: GainNode;
  droneFilter: BiquadFilterNode;
  oscs: OscillatorNode[];
  noise: AudioBuffer;
  ambientFilter: BiquadFilterNode;
  droneGain: GainNode;
};

const TRACK_SECONDS = 84.1757; // length of the source WAV, for a gapless loop
const BASE = import.meta.env.BASE_URL.replace(/\/?$/, "/");
// per-station tone of the ambient loop: open reading corner, close desk,
// bright shelf, airy stairs, muffled 1998 gallery, wide night window
const AMBIENT_CUTOFF = [16000, 5200, 11000, 9000, 1800, 16000];

const STORAGE = "sk-sound";
// root notes per station (Hz) for the fallback drone
const ROOTS = [55, 65.41, 73.42, 61.74, 43.65, 41.2];
const CUTOFF = [420, 900, 650, 560, 300, 520];

let engine: Engine | null = null;
let enabled = false;
let station = 0;
const listeners = new Set<(on: boolean) => void>();

function makeNoise(ctx: AudioContext) {
  const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

function build(): Engine {
  const ctx = new AudioContext();
  const master = ctx.createGain();
  master.gain.value = 0;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp).connect(ctx.destination);

  const droneFilter = ctx.createBiquadFilter();
  droneFilter.type = "lowpass";
  droneFilter.frequency.value = CUTOFF[0];
  droneFilter.Q.value = 6;
  const droneGain = ctx.createGain();
  droneGain.gain.value = 0; // only used if the ambient track fails
  droneFilter.connect(droneGain).connect(master);

  const oscs = [0, 7, 12.03, -0.07].map((semi, i) => {
    const o = ctx.createOscillator();
    o.type = i === 2 ? "sine" : "sawtooth";
    o.frequency.value = ROOTS[0] * Math.pow(2, semi / 12);
    const g = ctx.createGain();
    g.gain.value = i === 2 ? 0.5 : 0.22;
    o.connect(g).connect(droneFilter);
    o.start();
    return o;
  });

  // slow breathing on the filter
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 140;
  lfo.connect(lfoGain).connect(droneFilter.frequency);
  lfo.start();

  // airy noise bed
  const noise = makeNoise(ctx);
  const bed = ctx.createBufferSource();
  bed.buffer = noise;
  bed.loop = true;
  const bedFilter = ctx.createBiquadFilter();
  bedFilter.type = "bandpass";
  bedFilter.frequency.value = 1400;
  bedFilter.Q.value = 0.6;
  const bedGain = ctx.createGain();
  bedGain.gain.value = 0.004;
  bed.connect(bedFilter).connect(bedGain).connect(master);
  bed.start();

  const ambientFilter = ctx.createBiquadFilter();
  ambientFilter.type = "lowpass";
  ambientFilter.frequency.value = AMBIENT_CUTOFF[0];
  ambientFilter.Q.value = 0.7;
  const ambientGain = ctx.createGain();
  ambientGain.gain.value = 0;
  ambientFilter.connect(ambientGain).connect(master);
  loadAmbient(ctx, ambientFilter, ambientGain, droneGain);

  return { ctx, master, droneFilter, oscs, noise, ambientFilter, droneGain };
}

async function loadAmbient(ctx: AudioContext, filter: BiquadFilterNode, gain: GainNode, droneGain: GainNode) {
  try {
    const probe = document.createElement("audio");
    const opus = probe.canPlayType('audio/webm; codecs="opus"') !== "";
    const res = await fetch(`${BASE}audio/ambient.${opus ? "webm" : "m4a"}`);
    if (!res.ok) throw new Error(`ambient ${res.status}`);
    const buf = await ctx.decodeAudioData(await res.arrayBuffer());
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    // encoders pad the start (AAC priming); loop exactly the original length
    const pad = Math.max(0, buf.duration - TRACK_SECONDS);
    src.loopStart = pad > 0.002 && pad < 0.2 ? pad : 0;
    src.loopEnd = Math.min(buf.duration, src.loopStart + TRACK_SECONDS);
    src.connect(filter);
    src.start(0, src.loopStart);
    gain.gain.setTargetAtTime(0.55, ctx.currentTime, 1.4);
  } catch (err) {
    console.warn("[sound] ambient track unavailable, using the synthesized drone", err);
    droneGain.gain.setTargetAtTime(0.09, ctx.currentTime, 1);
  }
}

function emit() {
  listeners.forEach((fn) => fn(enabled));
}

export const sound = {
  get enabled() {
    return enabled;
  },
  preferred(): boolean {
    try {
      return localStorage.getItem(STORAGE) === "on";
    } catch {
      return false;
    }
  },
  onChange(fn: (on: boolean) => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  async set(on: boolean) {
    enabled = on;
    try {
      localStorage.setItem(STORAGE, on ? "on" : "off");
    } catch {
      /* storage blocked: fine */
    }
    if (on) {
      engine ??= build();
      await engine.ctx.resume();
      this.retune(station, true);
      engine.master.gain.setTargetAtTime(0.9, engine.ctx.currentTime, 0.6);
    } else if (engine) {
      engine.master.gain.setTargetAtTime(0, engine.ctx.currentTime, 0.15);
    }
    emit();
  },
  retune(next: number, immediate = false) {
    const changed = next !== station;
    station = next;
    if (!engine || !enabled) return;
    const t = engine.ctx.currentTime;
    const tc = immediate ? 0.01 : 1.2;
    const semis = [0, 7, 12.03, -0.07];
    engine.oscs.forEach((o, i) => o.frequency.setTargetAtTime(ROOTS[next] * Math.pow(2, semis[i] / 12), t, tc));
    engine.droneFilter.frequency.setTargetAtTime(CUTOFF[next], t, tc);
    engine.ambientFilter.frequency.setTargetAtTime(AMBIENT_CUTOFF[next], t, tc);
    if (changed && !immediate) this.whoosh();
  },
  whoosh() {
    if (!engine || !enabled) return;
    const { ctx, master, noise } = engine;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = 1.4;
    f.frequency.setValueAtTime(220, t);
    f.frequency.exponentialRampToValueAtTime(2400, t + 0.45);
    f.frequency.exponentialRampToValueAtTime(260, t + 1.1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
    src.connect(f).connect(g).connect(master);
    src.start(t);
    src.stop(t + 1.2);
  },
  blip(freq: number, dur: number, vol: number, type: OscillatorType = "sine", to?: number) {
    if (!engine || !enabled) return;
    const { ctx, master } = engine;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.02);
  },
  tick() {
    this.blip(2400, 0.025, 0.035);
  },
  click() {
    this.blip(700, 0.08, 0.08, "triangle", 180);
  },
  key() {
    this.blip(1200 + Math.random() * 500, 0.018, 0.025, "square");
  },
};

// Sound: the jukebox's background music (one track at a time, crossfaded, looped), whose colour shifts
// per station through a filter, plus synthesized whooshes, ticks and clicks. If a track can't load, a
// synthesized drone stands in. Nothing plays, or downloads, until the visitor opts in with a click.

export type Track = {
  id: string;
  title: string;
  mood: string;
  artist: string;
  license: string;
  licenseUrl: string;
  source: string;
  file: string; // path under the site base, without extension
};

export const TRACKS: Track[] = [
  { id: "flashlight", title: "Flashlight", mood: "Ambient", artist: "kjartan_abel", license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/", source: "https://freesound.org/people/kjartan_abel/sounds/610747/", file: "audio/ambient" },
  { id: "lofi", title: "Sad & Relaxing Lo-fi Melody", mood: "Lo-fi", artist: "Jadis0x", license: "CC0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://freesound.org/people/Jadis0x/sounds/840001/", file: "audio/jukebox/lofi" },
  { id: "piano", title: "Phase-Shifting Ethereal Piano", mood: "Dreamy piano", artist: "bassimat", license: "CC0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://freesound.org/people/bassimat/sounds/868934/", file: "audio/jukebox/piano" },
  { id: "jazz", title: "5-4 Jazzy Fs", mood: "Jazz", artist: "BaDoink", license: "CC0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://freesound.org/people/BaDoink/sounds/576009/", file: "audio/jukebox/jazz" },
  { id: "guitar", title: "Simple Relaxing Guitar Loop", mood: "Guitar", artist: "Kodack", license: "CC0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://freesound.org/people/Kodack/sounds/395037/", file: "audio/jukebox/guitar" },
  { id: "synth", title: "Spicy Crunchy 80s Synth Loop", mood: "Synthwave", artist: "deadrobotmusic", license: "CC0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", source: "https://freesound.org/people/deadrobotmusic/sounds/628765/", file: "audio/jukebox/synth" },
];

type Engine = {
  ctx: AudioContext;
  master: GainNode;
  droneFilter: BiquadFilterNode;
  droneGain: GainNode;
  oscs: OscillatorNode[];
  noise: AudioBuffer;
  musicFilter: BiquadFilterNode;
  musicBus: GainNode;
  analyser: AnalyserNode;
  levelData: Uint8Array<ArrayBuffer>;
  freqData: Uint8Array<ArrayBuffer>;
};

/** What the music is doing right now, for visuals: 0..1 per band, plus a decaying beat pulse. */
export type Bands = { bass: number; mid: number; high: number; level: number; beat: number };
const SILENT: Bands = { bass: 0, mid: 0, high: 0, level: 0, beat: 0 };
const bandState = { avgBass: 0, beat: 0, last: 0, peak: { bass: 0.25, mid: 0.2, high: 0.12 } };

const STORAGE = "sk-sound";
const TRACK_KEY = "sk-track";
const BASE = import.meta.env.BASE_URL.replace(/\/?$/, "/");
// root notes per station (Hz) for the fallback drone
const ROOTS = [55, 65.41, 73.42, 61.74, 43.65, 41.2];
const CUTOFF = [420, 900, 650, 560, 300, 520];
// per-station tone of the music: open reading corner, close desk, bright shelf,
// airy stairs, muffled gallery, wide night window
const MUSIC_CUTOFF = [16000, 5200, 11000, 9000, 1800, 16000];
const MUSIC_LEVEL = 0.55;

let engine: Engine | null = null;
let enabled = false;
let station = 0;
let trackIndex = readTrack();
let playing: { source: AudioBufferSourceNode; gain: GainNode; index: number } | null = null;
const buffers = new Map<number, Promise<AudioBuffer>>();
const listeners = new Set<(on: boolean) => void>();
const trackListeners = new Set<(index: number) => void>();

function readTrack() {
  try {
    const i = TRACKS.findIndex((t) => t.id === localStorage.getItem(TRACK_KEY));
    return i >= 0 ? i : 0;
  } catch {
    return 0;
  }
}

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

  // fallback drone, silent unless a track fails
  const droneFilter = ctx.createBiquadFilter();
  droneFilter.type = "lowpass";
  droneFilter.frequency.value = CUTOFF[0];
  droneFilter.Q.value = 6;
  const droneGain = ctx.createGain();
  droneGain.gain.value = 0;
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

  // music bus: tracks -> station filter -> analyser (drives the jukebox neon) -> master
  const musicFilter = ctx.createBiquadFilter();
  musicFilter.type = "lowpass";
  musicFilter.frequency.value = MUSIC_CUTOFF[0];
  musicFilter.Q.value = 0.7;
  const musicBus = ctx.createGain();
  musicBus.gain.value = MUSIC_LEVEL;
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.72;
  musicFilter.connect(musicBus).connect(analyser).connect(master);

  return {
    ctx, master, droneFilter, droneGain, oscs, noise: makeNoise(ctx), musicFilter, musicBus, analyser,
    levelData: new Uint8Array(analyser.fftSize),
    freqData: new Uint8Array(analyser.frequencyBinCount),
  };
}

function bufferFor(e: Engine, index: number) {
  if (!buffers.has(index)) {
    const p = (async () => {
      const probe = document.createElement("audio");
      const opus = probe.canPlayType('audio/webm; codecs="opus"') !== "";
      const res = await fetch(`${BASE}${TRACKS[index].file}.${opus ? "webm" : "m4a"}`);
      if (!res.ok) throw new Error(`track ${res.status}`);
      return e.ctx.decodeAudioData(await res.arrayBuffer());
    })();
    p.catch(() => buffers.delete(index));
    buffers.set(index, p);
  }
  return buffers.get(index)!;
}

async function play(index: number) {
  const e = engine;
  if (!e) return;
  try {
    const buf = await bufferFor(e, index);
    if (!enabled || index !== trackIndex) return; // a newer choice won the race
    const t = e.ctx.currentTime;
    const src = e.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = e.ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(1, t + 1.6);
    src.connect(gain).connect(e.musicFilter);
    src.start();
    if (playing) {
      const old = playing;
      old.gain.gain.cancelScheduledValues(t);
      old.gain.gain.setValueAtTime(old.gain.gain.value, t);
      old.gain.gain.linearRampToValueAtTime(0, t + 1.6);
      old.source.stop(t + 1.7);
    }
    playing = { source: src, gain, index };
    e.droneGain.gain.setTargetAtTime(0, t, 0.5);
  } catch (err) {
    console.warn("[sound] track unavailable, using the synthesized drone", err);
    e.droneGain.gain.setTargetAtTime(0.09, e.ctx.currentTime, 1);
  }
}

let ducked = false;
const masterTarget = () => (enabled && !ducked ? 0.9 : 0);

export const sound = {
  get enabled() {
    return enabled;
  },
  get track() {
    return trackIndex;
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
  onTrack(fn: (index: number) => void) {
    trackListeners.add(fn);
    return () => trackListeners.delete(fn);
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
      engine.master.gain.setTargetAtTime(masterTarget(), engine.ctx.currentTime, 0.6);
      if (!playing || playing.index !== trackIndex) play(trackIndex);
    } else if (engine) {
      engine.master.gain.setTargetAtTime(0, engine.ctx.currentTime, 0.15);
    }
    listeners.forEach((fn) => fn(enabled));
  },
  /** Silence the loft (music, drone, UI) while something else has the sound, e.g. the TV's video. */
  duck(on: boolean) {
    ducked = on;
    if (engine) engine.master.gain.setTargetAtTime(masterTarget(), engine.ctx.currentTime, on ? 0.2 : 0.8);
  },
  /** Pick a jukebox track; turns sound on if it was off. */
  async setTrack(index: number) {
    trackIndex = (index + TRACKS.length) % TRACKS.length;
    try {
      localStorage.setItem(TRACK_KEY, TRACKS[trackIndex].id);
    } catch {
      /* fine */
    }
    trackListeners.forEach((fn) => fn(trackIndex));
    if (!enabled) await this.set(true);
    else play(trackIndex);
  },
  /** 0..1 loudness of the music right now (for visuals). */
  level(): number {
    if (!engine || !enabled || !playing) return 0;
    const d = engine.levelData;
    engine.analyser.getByteTimeDomainData(d);
    let sum = 0;
    for (let i = 0; i < d.length; i++) {
      const v = (d[i] - 128) / 128;
      sum += v * v;
    }
    return Math.min(1, Math.sqrt(sum / d.length) * 4);
  },
  /** Bass / mid / high energy and a beat pulse, auto-gained per band so quiet tracks still move. */
  bands(): Bands {
    if (!engine || !enabled || !playing) {
      bandState.beat *= 0.9;
      return { ...SILENT, beat: bandState.beat };
    }
    const { analyser, freqData, ctx } = engine;
    analyser.getByteFrequencyData(freqData);
    const hz = ctx.sampleRate / 2 / freqData.length;
    const avg = (lo: number, hi: number) => {
      const a = Math.max(1, Math.floor(lo / hz));
      const b = Math.min(freqData.length - 1, Math.ceil(hi / hz));
      let sum = 0;
      for (let i = a; i <= b; i++) sum += freqData[i];
      return sum / ((b - a + 1) * 255);
    };
    const raw = { bass: avg(30, 160), mid: avg(300, 2000), high: avg(4000, 11000) };
    const pk = bandState.peak;
    const norm = (k: "bass" | "mid" | "high") => {
      pk[k] = Math.max(raw[k], pk[k] * 0.9985, 0.04); // slow-falling peak = automatic gain
      return Math.min(1, raw[k] / pk[k]);
    };
    const out = { bass: norm("bass"), mid: norm("mid"), high: norm("high") };
    // beat: bass jumps clearly above its running average, at most ~4 per second
    const now = ctx.currentTime;
    bandState.avgBass += (out.bass - bandState.avgBass) * 0.05;
    if (out.bass > bandState.avgBass * 1.35 + 0.08 && now - bandState.last > 0.25) {
      bandState.beat = 1;
      bandState.last = now;
    } else bandState.beat *= 0.88;
    return { ...out, level: (out.bass + out.mid + out.high) / 3, beat: bandState.beat };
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
    engine.musicFilter.frequency.setTargetAtTime(MUSIC_CUTOFF[next], t, tc);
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

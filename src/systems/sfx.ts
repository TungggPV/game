import type { HeroElement } from "./Fx";
import type { EchoKind } from "../config/echo";
import type { OperationId } from "../config/operations";
import type { CampaignBossId, CampaignResponse } from "../config/campaignBosses";
import type { CoreRank, SynergyTag } from "./armorCores";
import { FINISHER_SAMPLE_RATE, renderFinisherSound, type FinisherId, type FinisherSoundKind } from "./finisherSounds";
import { FINISHER_CINEMATICS, finisherImpactMs } from "./finisherCinematics";
import { getGameAudioContext, music } from "./music";
import { loadSettings, saveSettings } from "./settings";
import type { CoreShatterStyle } from "./bossCoreImpact";

type SkillSlot = "skill1" | "skill2" | "ultimate";

let ctx: AudioContext | null = null;
let compressor: DynamicsCompressorNode | null = null;
let master: GainNode | null = null;
let reverbSend: GainNode | null = null;
let shaperCurve: Float32Array<ArrayBuffer> | null = null;
let noiseBuffer: AudioBuffer | null = null;
let activeSources = 0;
let resumePending: Promise<void> | null = null;

const initialSettings = loadSettings();
let muted = initialSettings.muted;
let currentVolume = Math.max(0, Math.min(1, initialSettings.volume));
const BASE_GAIN = 0.56;
const SOURCE_LIMIT = 36;
const FINISHER_VOICES = 8;
const eventTimes = new Map<string, number>();

type SfxDebugState = {
  playCount: number;
  lastEvent: string;
  contextState: string;
  history: string[];
};

const debugState: SfxDebugState = {
  playCount: 0,
  lastEvent: "",
  contextState: "uninitialized",
  history: [],
};

const hasVoiceSpace = (priority = false) => activeSources < SOURCE_LIMIT + (priority ? FINISHER_VOICES : 0);

const track = (event: string, cooldown = 0, priority = false) => {
  if (muted || currentVolume <= 0 || !hasVoiceSpace(priority)) return false;
  if (cooldown > 0) {
    const now = performance.now();
    if (now - (eventTimes.get(event) ?? -Infinity) < cooldown) return false;
    eventTimes.set(event, now);
  }
  debugState.playCount += 1;
  debugState.lastEvent = event;
  debugState.contextState = ctx?.state ?? "uninitialized";
  debugState.history.push(event);
  if (debugState.history.length > 256) debugState.history.shift();
  if (typeof window !== "undefined") {
    (window as unknown as { __sfxDebug?: SfxDebugState }).__sfxDebug = {
      ...debugState,
      history: [...debugState.history],
    };
  }
  return true;
};

const buildDistortionCurve = (amount = 24): Float32Array<ArrayBuffer> => {
  const n = 256;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  for (let i = 0; i < n; i += 1) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
};

const buildImpulseResponse = (ac: AudioContext, seconds = 0.28, decay = 3.4) => {
  const len = Math.max(1, Math.floor(ac.sampleRate * seconds));
  const ir = ac.createBuffer(2, len, ac.sampleRate);
  for (let ch = 0; ch < 2; ch += 1) {
    const data = ir.getChannelData(ch);
    for (let i = 0; i < len; i += 1) {
      const env = Math.pow(1 - i / len, decay);
      data[i] = (Math.random() * 2 - 1) * env;
    }
  }
  return ir;
};

const audio = (forceResume = false) => {
  if (!ctx) {
    ctx = getGameAudioContext();
    if (!ctx) return null;

    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-11, ctx.currentTime);
    compressor.knee.setValueAtTime(10, ctx.currentTime);
    compressor.ratio.setValueAtTime(5, ctx.currentTime);
    compressor.attack.setValueAtTime(0.004, ctx.currentTime);
    compressor.release.setValueAtTime(0.095, ctx.currentTime);

    master = ctx.createGain();
    master.gain.value = muted ? 0 : BASE_GAIN * currentVolume;

    reverbSend = ctx.createGain();
    reverbSend.gain.value = 0.19;

    const convolver = ctx.createConvolver();
    convolver.buffer = buildImpulseResponse(ctx, 0.38, 3.9);

    const subsonic = ctx.createBiquadFilter();
    subsonic.type = "highpass";
    subsonic.frequency.value = 27;
    subsonic.Q.value = 0.7;

    reverbSend.connect(convolver).connect(compressor);
    compressor.connect(subsonic).connect(master).connect(ctx.destination);

    noiseBuffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 1.3), ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;

    shaperCurve = buildDistortionCurve(15);
  }
  if (ctx.state === "suspended" && (!resumePending || forceResume)) {
    const request = ctx.resume().catch(() => {});
    resumePending = request;
    void request.then(() => {
      if (resumePending === request) resumePending = null;
    });
  }
  debugState.contextState = ctx.state;
  return ctx;
};

const updateVolume = () => {
  if (ctx && master) master.gain.setTargetAtTime(muted ? 0 : BASE_GAIN * currentVolume, ctx.currentTime, 0.025);
};

const reserve = (...sources: AudioScheduledSourceNode[]) => {
  activeSources += sources.length;
  for (const source of sources) {
    source.onended = () => {
      activeSources -= 1;
      source.disconnect();
    };
  }
};

type PanSweep = { fromTime: number; toTime: number; to: number };

const route = (out: AudioNode, wet: boolean, pan = 0, sweep?: PanSweep) => {
  if (!ctx || !compressor) return;
  let tail = out;
  if ((pan !== 0 || sweep) && typeof ctx.createStereoPanner === "function") {
    const stereo = ctx.createStereoPanner();
    stereo.pan.value = pan;
    if (sweep) {
      stereo.pan.setValueAtTime(pan, sweep.fromTime);
      stereo.pan.linearRampToValueAtTime(sweep.to, sweep.toTime);
    }
    tail = out.connect(stereo);
  }
  tail.connect(compressor);
  if (wet && reverbSend) tail.connect(reverbSend);
};

type MotionOptions = { attack?: number; panTo?: number; priority?: boolean };

type ToneOpts = MotionOptions & {
  wave?: OscillatorType;
  vol?: number;
  delay?: number;
  wet?: boolean;
  drive?: boolean;
  detuneCents?: number;
  pan?: number;
};

const tone = (freq: number, to: number, dur: number, opts: ToneOpts = {}) => {
  const ac = audio();
  if (!ac || muted || !hasVoiceSpace(opts.priority)) return;

  const wave = opts.wave ?? "sine";
  const vol = opts.vol ?? 0.4;
  const delay = opts.delay ?? 0;
  const attack = Math.min(dur * 0.45, opts.attack ?? 0.006);

  const t = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(Math.max(20, freq), t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  if (opts.detuneCents) osc.detune.setValueAtTime(opts.detuneCents, t);

  gain.gain.setValueAtTime(0.001, t);
  gain.gain.linearRampToValueAtTime(vol, t + attack);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

  if (opts.drive && shaperCurve) {
    const shaper = ac.createWaveShaper();
    shaper.curve = shaperCurve;
    shaper.oversample = "2x";
    osc.connect(shaper).connect(gain);
  } else {
    osc.connect(gain);
  }

  const sweep = opts.panTo === undefined ? undefined : { fromTime: t, toTime: t + dur, to: opts.panTo };
  route(gain, opts.wet ?? false, opts.pan, sweep);

  reserve(osc);
  osc.start(t);
  osc.stop(t + dur + 0.03);
};

const fmTone = (carrier: number, carrierTo: number, modFreq: number, modDepth: number, dur: number, vol = 0.28, delay = 0, wet = true) => {
  const ac = audio();
  if (!ac || muted || activeSources + 2 > SOURCE_LIMIT) return;
  const t = ac.currentTime + delay;
  const car = ac.createOscillator();
  const mod = ac.createOscillator();
  const modGain = ac.createGain();
  const outGain = ac.createGain();

  car.type = "sine";
  mod.type = "triangle";
  car.frequency.setValueAtTime(Math.max(30, carrier), t);
  car.frequency.exponentialRampToValueAtTime(Math.max(30, carrierTo), t + dur);
  mod.frequency.setValueAtTime(modFreq, t);
  modGain.gain.setValueAtTime(modDepth, t);
  modGain.gain.exponentialRampToValueAtTime(1, t + dur);

  outGain.gain.setValueAtTime(0.001, t);
  outGain.gain.linearRampToValueAtTime(vol, t + 0.008);
  outGain.gain.exponentialRampToValueAtTime(0.001, t + dur);

  mod.connect(modGain).connect(car.frequency);
  car.connect(outGain);
  route(outGain, wet);

  reserve(car, mod);
  car.start(t);
  mod.start(t);
  car.stop(t + dur + 0.03);
  mod.stop(t + dur + 0.03);
};

const noise = (
  dur: number,
  vol = 0.4,
  cutoffFrom = 2000,
  delay = 0,
  filterType: BiquadFilterType = "lowpass",
  cutoffTo = 90,
  q = 1.0,
  wet = false,
  pan = 0,
  motion?: MotionOptions,
) => {
  const ac = audio();
  if (!ac || !noiseBuffer || muted || !hasVoiceSpace(motion?.priority)) return;
  const t = ac.currentTime + delay;
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ac.createBiquadFilter();
  filter.type = filterType;
  filter.Q.setValueAtTime(q, t);
  filter.frequency.setValueAtTime(Math.max(30, cutoffFrom), t);
  filter.frequency.exponentialRampToValueAtTime(Math.max(30, cutoffTo), t + dur);

  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.001, t);
  const attack = motion?.attack === undefined ? Math.min(0.015, dur * 0.25) : Math.min(motion.attack, dur * 0.85);
  gain.gain.linearRampToValueAtTime(vol, t + attack);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

  src.connect(filter).connect(gain);
  const sweep = motion?.panTo === undefined ? undefined : { fromTime: t, toTime: t + dur, to: motion.panTo };
  route(gain, wet, pan, sweep);
  reserve(src);
  const offset = Math.random() * Math.max(0, noiseBuffer.duration - dur - 0.035);
  src.start(t, offset);
  src.stop(t + dur + 0.03);
};

const subDrop = (from = 140, to = 34, dur = 0.36, vol = 0.52, delay = 0) => {
  tone(from, to, dur, { wave: "sine", vol, delay, drive: true, attack: 0.004 });
};

/** Inharmonic anime steel-blade ring + detuned shimmer for visceral sword/armor impacts. */
const bladeRing = (baseFreq: number, dur = 0.18, vol = 0.18, delay = 0) => {
  fmTone(baseFreq, baseFreq * 0.96, baseFreq * 1.414, baseFreq * 0.65, dur, vol, delay, true);
  tone(baseFreq * 2.02, baseFreq * 1.96, dur * 0.85, { wave: "sine", vol: vol * 0.55, delay: delay + 0.008, detuneCents: 18, wet: true });
};

const ELEMENT_ROOT: Record<HeroElement, number> = {
  plasma: 523.25,
  fire: 349.23,
  volt: 659.25,
  wind: 587.33,
  earth: 196.0,
  cryo: 783.99,
  void: 277.18,
};

const SWING_TEXTURE: Record<HeroElement, { edge: number; heft: number; ring: number }> = {
  plasma: { edge: 3500, heft: 122, ring: 1.8 },
  fire: { edge: 1800, heft: 148, ring: 0.92 },
  volt: { edge: 5100, heft: 114, ring: 2.16 },
  wind: { edge: 4100, heft: 100, ring: 1.42 },
  earth: { edge: 1250, heft: 178, ring: 1.04 },
  cryo: { edge: 4550, heft: 111, ring: 2.3 },
  void: { edge: 2450, heft: 130, ring: 1.2 },
};

const chime = (note: number, duration: number, volume: number, delay = 0, pan = 0) => {
  tone(note, note * 0.998, duration, { wave: "triangle", vol: volume, delay, pan, wet: true, attack: 0.009 });
  tone(note * 2.004, note * 1.99, duration * 0.48, { vol: volume * 0.28, delay, pan, wet: true });
};

const finisherBuffers = new Map<string, AudioBuffer>();

function finisherBuffer(ac: AudioContext, id: FinisherId, kind: FinisherSoundKind, mirrored = false): AudioBuffer {
  const key = `${id}:${kind}:${mirrored}`;
  const cached = finisherBuffers.get(key);
  if (cached) return cached;
  if (mirrored) {
    const normal = finisherBuffer(ac, id, kind);
    const buffer = ac.createBuffer(2, normal.length, normal.sampleRate);
    buffer.copyToChannel(normal.getChannelData(1), 0);
    buffer.copyToChannel(normal.getChannelData(0), 1);
    finisherBuffers.set(key, buffer);
    return buffer;
  }
  const cue = FINISHER_CINEMATICS[id];
  const { left, right } = renderFinisherSound(id, kind, {
    windup: cue.windup / 1000,
    gather: cue.timing.gather,
    plant: cue.timing.plant,
    slow: kind === "hit" ? cue.slow.duration : 0,
    accent: finisherImpactMs(id, kind === "hit") / 1000 * cue.impact.accent,
  });
  const buffer = ac.createBuffer(2, left.length, FINISHER_SAMPLE_RATE);
  buffer.copyToChannel(left, 0);
  buffer.copyToChannel(right, 1);
  finisherBuffers.set(key, buffer);
  return buffer;
}

const PICKUP_INTERVALS = {
  coin: [1174.66, 1567.98],
  health: [493.88, 659.25],
  energy: [783.99, 1174.66],
} as const;

export const sfx = {
  unlock: () => audio(true),
  setVolume: (v: number) => {
    currentVolume = Math.max(0, Math.min(1, v));
    updateVolume();
    saveSettings({ volume: currentVolume });
  },
  toggleMute: () => {
    muted = !muted;
    updateVolume();
    saveSettings({ muted });
    music.applyVolume();
    return muted;
  },
  isMuted: () => muted,

  swing: () => {
    if (!track("swing", 38)) return;
    noise(0.098, 0.29, 1550, 0, "bandpass", 485, 1.4, false);
    noise(0.044, 0.11, 3650, 0.018, "bandpass", 1540, 1.6, false);
  },

  comboSwing: (step: number, element: HeroElement) => {
    if (!track(`comboSwing:${element}:${step}`, 38)) return;
    const root = ELEMENT_ROOT[element];
    const texture = SWING_TEXTURE[element];
    const finisher = step >= 3;
    const pitch = step === 2 ? 1.16 : finisher ? 0.86 : 1;
    const pan = step === 2 ? 0.18 : -0.18;
    noise(finisher ? 0.19 : 0.104, finisher ? 0.43 : 0.27, texture.edge * pitch, 0, "bandpass", 490, 1.6, finisher, pan);
    if (texture.ring > 1.2) {
      bladeRing(root * pitch * texture.ring, finisher ? 0.16 : 0.069, finisher ? 0.12 : 0.05);
    } else {
      noise(0.078, 0.15, texture.edge * 1.3, 0.014, "lowpass", 350, 0.7);
    }
    if (finisher) {
      subDrop(texture.heft, 43, 0.155, 0.32);
      noise(0.115, 0.20, texture.edge * 1.35, 0.014, "bandpass", texture.edge * 0.48, 1.6, true, 0.22);
    }
  },

  hit: () => {
    if (!track("hit", 44)) return;
    const variation = 0.91 + Math.random() * 0.18;
    noise(0.026, 0.47, 2950 * variation, 0, "bandpass", 925, 1.3);
    subDrop(156 * variation, 43, 0.115, 0.43);
    tone(318 * variation, 108, 0.064, { wave: "triangle", vol: 0.18, attack: 0.002 });
  },

  crit: () => {
    if (!track("crit", 65)) return;
    subDrop(204, 38, 0.215, 0.59);
    noise(0.039, 0.59, 4400, 0, "bandpass", 1200, 1.4);
    bladeRing(1319, 0.205, 0.23, 0.006);
    noise(0.178, 0.27, 1450, 0.018, "lowpass", 108, 0.82, true);
  },

  shoot: () => {
    if (!track("shoot", 46)) return;
    noise(0.098, 0.36, 3490, 0, "bandpass", 640, 1.35);
    fmTone(452, 129, 183, 216, 0.171, 0.19, 0.007, true);
  },

  zap: () => {
    if (!track("zap", 49)) return;
    fmTone(1480, 390, 213, 770, 0.135, 0.23, 0, true);
    noise(0.037, 0.31, 5200, 0.004, "bandpass", 2510, 1.7, false, -0.16);
    noise(0.06, 0.16, 4900, 0.047, "bandpass", 1950, 2.0, true, 0.19);
  },

  boom: () => {
    if (!track("boom", 109)) return;
    subDrop(154, 35, 0.4, 0.62);
    noise(0.43, 0.50, 1670, 0, "lowpass", 72, 0.8, true);
    noise(0.087, 0.4, 3300, 0.009, "bandpass", 435, 1.2);
    noise(0.185, 0.18, 1400, 0.076, "bandpass", 320, 1.6, true, -0.32);
  },

  jump: () => {
    if (!track("jump", 38)) return;
    subDrop(128, 52, 0.062, 0.19);
    noise(0.086, 0.17, 1050, 0.007, "bandpass", 2480, 1.6);
  },

  dash: () => {
    if (!track("dash", 55)) return;
    noise(0.15, 0.32, 1080, 0, "bandpass", 2450, 2.3, true, 0.23);
    noise(0.14, 0.21, 3400, 0.022, "bandpass", 450, 1.9, true, -0.24);
    subDrop(144, 48, 0.088, 0.24);
  },

  dodge: () => {
    if (!track("dodge", 96)) return;
    noise(0.105, 0.25, 1150, 0, "bandpass", 410, 1.8, true);
    chime(880, 0.17, 0.18, 0.02, -0.22);
    chime(1318.51, 0.23, 0.14, 0.063, 0.24);
  },

  parry: () => {
    if (!track("parry", 80)) return;
    music.accent(0.69, 0.12);
    noise(0.046, 0.32, 5450, 0, "bandpass", 2400, 0.8);
    subDrop(176, 55, 0.122, 0.38);
    bladeRing(1498, 0.29, 0.31);
    chime(1174.66, 0.255, 0.16, 0.04, 0.3);
  },

  circuit: (cue: "warning" | "strike" | "catch" | "ready" | "recovery" | "overload") => {
    if (!track(`circuit:${cue}`, 140)) return;
    switch (cue) {
      case "warning":
        fmTone(182, 364, 74, 315, 0.31, 0.27, 0.005, false);
        tone(395, 510, 0.20, { wave: "triangle", vol: 0.14, delay: 0.16 });
        break;
      case "strike":
        subDrop(130, 42, 0.18, 0.42);
        noise(0.13, 0.23, 2850, 0, "bandpass", 680, 1.1);
        break;
      case "catch":
        noise(0.12, 0.21, 430, 0, "bandpass", 2820, 1.55);
        bladeRing(1230, 0.22, 0.16, 0.035);
        break;
      case "ready":
        chime(659.25, 0.13, 0.14, 0.02, -0.23);
        chime(987.77, 0.19, 0.16, 0.12, 0.24);
        break;
      case "recovery":
        chime(392, 0.22, 0.17, 0, -0.3);
        chime(587.33, 0.24, 0.20, 0.07, 0);
        chime(783.99, 0.31, 0.17, 0.12, 0.3);
        break;
      case "overload":
        subDrop(211, 32, 0.34, 0.53);
        noise(0.22, 0.32, 5390, 0.01, "bandpass", 980, 1.1, true);
        fmTone(233, 98, 93, 525, 0.31, 0.26, 0.026, true);
        break;
    }
  },

  break: () => {
    if (!track("break", 100)) return;
    music.accent(0.68, 0.18);
    subDrop(194, 36, 0.375, 0.56);
    noise(0.076, 0.49, 4090, 0, "bandpass", 620, 0.9);
    bladeRing(817, 0.195, 0.21, 0.013);
    noise(0.27, 0.27, 2130, 0.049, "bandpass", 425, 1.9, true, -0.27);
    noise(0.18, 0.17, 3115, 0.092, "bandpass", 980, 1.8, true, 0.27);
  },

  reaction: () => {
    if (!track("reaction", 112)) return;
    fmTone(392, 570, 195, 247, 0.17, 0.19, 0, false);
    chime(783.99, 0.19, 0.14, 0.031, -0.17);
    chime(1174.66, 0.246, 0.19, 0.071, 0.19);
    noise(0.14, 0.21, 3590, 0.052, "bandpass", 890, 1.4, true);
  },

  pickup: (kind: keyof typeof PICKUP_INTERVALS = "coin") => {
    if (!track(`pickup:${kind}`, 72)) return;
    const [base, lift] = PICKUP_INTERVALS[kind];
    chime(base, 0.082, 0.105, 0, -0.14);
    chime(lift, kind === "coin" ? 0.124 : 0.2, 0.12, 0.045, 0.18);
  },

  equipmentLoot: (rank: number) => {
    if (!track("equipment-loot", 110)) return;
    chime(493.88, 0.13, 0.13, 0, -0.2);
    chime(739.99, 0.17, 0.14, 0.052, 0.16);
    if (rank >= 1) chime(rank >= 3 ? 1480 : 1109, 0.24, 0.17, 0.12, 0.25);
    if (rank >= 2) bladeRing(659.25, 0.34, 0.17, 0.06);
    if (rank >= 3) subDrop(151, 52, 0.23, 0.31);
  },

  equipmentEffect: (set: "forge" | "rift" | "orbit") => {
    if (!track(`equipment-effect:${set}`, 130)) return;
    if (set === "forge") {
      subDrop(192, 41, 0.32, 0.39);
      noise(0.185, 0.28, 2780, 0.015, "bandpass", 350, 1.2, true);
    } else if (set === "rift") {
      fmTone(1460, 578, 179, 624, 0.142, 0.19, 0, false);
      chime(1174.66, 0.21, 0.17, 0.057, 0.3);
    } else {
      fmTone(641, 117, 202, 556, 0.26, 0.18, 0, true);
      chime(784, 0.14, 0.12, 0.028, -0.29);
      chime(987.77, 0.24, 0.16, 0.108, 0.27);
    }
  },

  campaignGear: (boss: CampaignBossId, impact = false) => {
    if (!track(`campaign-gear:${boss}:${impact ? "impact" : "trigger"}`, 100, true)) return;
    switch (boss) {
      case "neon-warden":
        bladeRing(905, 0.22, 0.20);
        tone(1410, 440, 0.17, { wave: "triangle", vol: 0.17, pan: -0.42, panTo: 0.38, priority: true });
        break;
      case "aegis-prime":
        if (impact) subDrop(182, 64, 0.22, 0.35);
        chime(530, 0.19, 0.16);
        chime(impact ? 1060 : 710, 0.21, 0.15, 0.07);
        break;
      case "abyssal-colossus":
        if (impact) subDrop(131, 34, 0.27, 0.32);
        noise(0.18, 0.22, impact ? 1540 : 730, 0, "bandpass", 285, 1.5, true);
        break;
      case "orbit-warden":
        tone(406, 890, 0.18, { wave: "triangle", vol: 0.19, pan: 0.35, panTo: -0.35, priority: true });
        chime(1080, 0.19, 0.14, 0.08);
        break;
      case "archon-zero":
        tone(194, 42, 0.32, { wave: "sine", vol: 0.30, wet: true, priority: true });
        chime(349, 0.28, 0.17);
        chime(659, 0.37, 0.14, 0.09, -0.25);
        break;
    }
  },

  bossSetResonance: (set: "forge" | "rift" | "orbit", beat = 0) => {
    if (!track(`boss-set:${set}:${beat}`, 110)) return;
    if (set === "forge") {
      subDrop(165, 33, 0.36, 0.46);
      noise(0.235, 0.31, 1420, 0.012, "bandpass", 280, 1.3, true);
      chime(293.66, 0.22, 0.14, 0.085);
    } else if (set === "rift") {
      fmTone(1950, 426, 202, 838, 0.145, 0.23, 0, false);
      chime(1174.66, 0.24, 0.16, 0.036, -0.38);
      chime(1567.98, 0.26, 0.18, 0.102, 0.38);
    } else if (beat < 0) {
      fmTone(240, 891, 158, 431, 0.2, 0.15, 0, true);
    } else {
      const final = beat === 2;
      fmTone(530 + beat * 156, 117, 210, 556, 0.25, final ? 0.27 : 0.16, 0, true);
      chime(659.25 + beat * 195, 0.23, 0.16, 0.048, 0.28 * (beat - 1));
      if (final) subDrop(124, 38, 0.35, 0.37);
    }
  },

  bossSetUltimate: (set: "forge" | "rift" | "orbit", cue: "ready" | "charge" | number) => {
    if (!track(`boss-set-ultimate:${set}:${cue}`, 85, true)) return;
    if (cue === "ready") {
      const pitch = { forge: 392, rift: 587.33, orbit: 493.88 }[set];
      chime(pitch, 0.14, 0.13);
      chime(pitch * 1.5, 0.22, 0.15, 0.08);
      return;
    }
    if (set === "forge") {
      if (cue === "charge") {
        fmTone(79, 268, 72, 409, 0.59, 0.23, 0, true);
        noise(0.42, 0.25, 610, 0.09, "bandpass", 180, 1.7, true);
        return;
      }
      subDrop(159, 32, 0.54, 0.57);
      noise(0.32, 0.39, 1620, 0.012, "bandpass", 230, 1.4, true);
      fmTone(319, 81, 124, 764, 0.27, 0.23, 0.01, false);
    } else if (set === "rift") {
      if (cue === "charge") {
        fmTone(178, 1180, 191, 576, 0.29, 0.18, 0, true);
        chime(1760, 0.16, 0.12, 0.11, -0.38);
        return;
      }
      const side = cue === 0 ? -0.59 : 0.59;
      noise(cue === 0 ? 0.155 : 0.205, 0.37, 2850, 0, "bandpass", 740, 1.5, false, side);
      chime(cue === 0 ? 1280 : 1480, 0.26, 0.17, 0.015, side);
      if (cue === 1) subDrop(142, 43, 0.36, 0.43);
    } else {
      if (cue === "charge") {
        fmTone(312, 1670, 140, 668, 0.37, 0.21, 0, true);
        chime(658, 0.18, 0.14, 0.11, -0.36);
        chime(986, 0.21, 0.15, 0.23, 0.36);
        return;
      }
      const final = cue === 2;
      fmTone(671 + 210 * cue, 108, 244, 790, final ? 0.41 : 0.22, final ? 0.35 : 0.23, 0, true);
      chime(783 * Math.pow(1.19, cue), 0.28, 0.18, 0.046, 0.43 * (cue - 1));
      if (final) {
        subDrop(131, 31, 0.49, 0.56);
        noise(0.22, 0.26, 3240, 0.01, "bandpass", 560, 1.4, true);
      }
    }
  },

  hurt: () => {
    if (!track("hurt", 57)) return;
    subDrop(192, 58, 0.15, 0.36);
    fmTone(276, 117, 111, 132, 0.25, 0.265, 0.012, false);
    noise(0.068, 0.33, 2370, 0.002, "bandpass", 530, 0.8);
  },

  enemyShot: () => {
    if (!track("enemyShot", 67)) return;
    fmTone(476, 128, 157, 92, 0.142, 0.135, 0, false);
    noise(0.051, 0.19, 2715, 0.002, "bandpass", 885, 1.7);
  },

  ultimate: () => {
    if (!track("ultimate")) return;
    subDrop(150, 36, 0.55, 0.55);
    tone(140, 960, 0.55, { wave: "sawtooth", vol: 0.28, wet: true, drive: true });
    noise(0.55, 0.36, 3400, 0.08, "bandpass", 700, 1.4, true);
  },

  select: () => {
    if (!track("select", 35)) return;
    tone(776, 630, 0.05, { wave: "triangle", vol: 0.085, attack: 0.002 });
    noise(0.017, 0.095, 4700, 0.002, "bandpass", 1590, 1.3);
  },

  confirm: () => {
    if (!track("confirm", 52)) return;
    chime(440, 0.125, 0.13);
    chime(659.25, 0.155, 0.13, 0.041, 0.18);
    chime(880, 0.19, 0.105, 0.078, -0.18);
  },

  objectiveComplete: () => {
    if (!track("objectiveComplete", 70)) return;
    chime(523.25, 0.22, 0.12, 0, -0.24);
    chime(783.99, 0.34, 0.1, 0.07, 0.22);
  },

  extractionReady: () => {
    if (!track("extractionReady", 200)) return;
    subDrop(179, 44, 0.34, 0.21);
    [392, 587.33, 783.99].forEach((note, i) => chime(note, 0.38, 0.14, i * 0.1, i % 2 ? -0.2 : 0.2));
  },

  flowPair: (kind: "armor" | "recharge" | "blast", perfect: boolean) => {
    if (!track("flowPair:" + kind, 96)) return;
    const root = kind === "armor" ? 196 : kind === "recharge" ? 493.88 : 261.63;
    if (kind !== "recharge") subDrop(root, 48, 0.19, 0.25);
    chime(root * 2, 0.16, 0.13, 0, -0.20);
    chime(root * (perfect ? 3 : 2.5), 0.24, 0.12, 0.073, 0.23);
  },

  coreInstall: (rank: CoreRank = 1) => {
    if (!track("coreInstall", 240)) return;
    subDrop(172, 48, 0.31, 0.26);
    const notes = rank === 3 ? [440, 587.33, 739.99, 880, 1174.66] : [440, 587.33, 739.99, 880];
    notes.forEach((note, i) =>
      chime(note, 0.23 + i * 0.038, 0.13, i * 0.075, i % 2 ? 0.22 : -0.22));
  },

  coreResonance: (family: SynergyTag) => {
    if (!track(`coreResonance:${family}`, 150)) return;
    const note = { Dash: 587.33, Aerial: 196, Elemental: 440, Berserk: 293.66, Fortress: 329.63 }[family];
    if (family === "Aerial" || family === "Berserk") subDrop(note, 44, 0.19, 0.22);
    chime(note, 0.17, 0.10, 0, -0.15);
    chime(note * 1.5, 0.20, 0.095, 0.055, 0.15);
  },

  operationBoss: (id: OperationId, cue: "warn" | "shift" | "strike" | "signature") => {
    if (!track(`operationBoss:${id}:${cue}`, 100)) return;
    const base = { signal: 310, foundry: 108, orbit: 196 }[id];
    if (cue === "signature") {
      subDrop(base * 1.1, 43, 0.46, 0.25);
      [0, 1, 2].forEach((beat) => {
        const pitch = base * (1.9 + beat * 0.66);
        chime(pitch, 0.29, 0.15, beat * 0.14, beat === 1 ? 0.25 : -0.25);
      });
    } else if (cue === "strike") {
      const end = id === "foundry" ? 37 : 59;
      subDrop(base, end, 0.29, 0.32);
      fmTone(base * 2, base * 0.5, base * 0.62, base * 0.25, 0.26, 0.19, 0, true);
      noise(0.17, 0.24, id === "signal" ? 3850 : 1870, 0, "bandpass", 690, 1.1);
    } else {
      const shift = cue === "shift";
      tone(base, base * (shift ? 2.3 : 1.36), shift ? 0.62 : 0.39, { wave: "triangle", attack: 0.045, vol: 0.15, wet: true });
      chime(base * 2, 0.32, 0.105, 0.14, -0.24);
      chime(base * 3, 0.43, 0.11, 0.25, 0.24);
    }
  },

  resonance: (cue: "ready" | "dash" | "ultimate") => {
    if (!track(`resonance:${cue}`, 100)) return;
    if (cue !== "ready") {
      subDrop(cue === "ultimate" ? 195 : 145, 40, 0.32, 0.34);
      noise(0.15, 0.16, 2250, 0, "bandpass", 850, 1.1);
    }
    const notes = cue === "ready" ? [392, 587.33, 783.99] : cue === "dash" ? [493.88, 740] : [329.63, 523.25, 783.99, 987.77];
    notes.forEach((note, i) => chime(note, 0.22 + i * 0.04, 0.13, i * 0.065, i % 2 ? 0.23 : -0.23));
  },

  campaignBoss: (base: number, cue: "warn" | "signature" | "strike" | "shift" | "break") => {
    if (!track(`campaignBoss:${base}:${cue}`, 90)) return;
    if (cue === "strike" || cue === "break") {
      const counter = cue === "break";
      subDrop(base, 38, counter ? 0.33 : 0.27, 0.32);
      noise(0.17, 0.20, counter ? 2850 : 1250, 0, "bandpass", 730, 1.2);
      if (counter) [2, 3, 4.5].forEach((ratio, index) => chime(base * ratio, 0.37, 0.15, 0.05 * index, index % 2 ? 0.26 : -0.26));
      return;
    }
    const signature = cue === "signature";
    tone(base * 0.68, base * (signature ? 0.92 : 1.28), signature ? 0.71 : 0.35, { wave: "triangle", vol: 0.18, attack: 0.055, wet: true });
    const notes = signature ? [3, 2.5, 2, 1.5] : cue === "shift" ? [1.5, 2.25, 3] : [2, 2.4];
    notes.forEach((ratio, index) => chime(base * ratio, 0.32, 0.16, index * 0.13, index % 2 ? 0.2 : -0.2));
  },

  campaignBossResponse: (kind: CampaignResponse["kind"], cue: "open" | "reply" | "nightmare-warn" | "nightmare-hit") => {
    if (!track(`campaignResponse:${kind}:${cue}`, 100, true)) return;
    const profile = {
      neon: { body: 195, edge: 2920, ring: 750, rise: 1050 },
      aegis: { body: 219, edge: 1680, ring: 512, rise: 684 },
      colossus: { body: 147, edge: 785, ring: 262, rise: 365 },
      orbit: { body: 257, edge: 1720, ring: 1110, rise: 1540 },
      archon: { body: 167, edge: 2150, ring: 634, rise: 1360 },
    }[kind];
    if (cue === "nightmare-warn") {
      [0.80, 1.02, 1.35].forEach((ratio, i) => {
        tone(profile.ring * ratio, profile.rise * ratio, 0.19, {
          wave: "triangle", vol: 0.17, delay: i * 0.13, pan: (i - 1) * 0.28, attack: 0.02, priority: true,
        });
      });
      return;
    }
    if (cue === "nightmare-hit") {
      subDrop(profile.body * 0.95, 42, 0.32, 0.33);
      noise(0.23, 0.24, profile.edge, 0, "bandpass", profile.edge * 0.29, 1.25, true, 0, { priority: true });
      return;
    }
    if (cue === "open") {
      tone(profile.body, 66, 0.21, { wave: "triangle", vol: 0.27, attack: 0.005, priority: true });
      noise(0.21, 0.25, profile.edge, 0.025, "bandpass", profile.edge * 0.26, 1.3, true, 0, { priority: true });
      tone(profile.ring, profile.ring * 0.65, 0.29, { vol: 0.17, delay: 0.086, wet: true, priority: true });
      return;
    }
    tone(profile.body, profile.body * 1.4, 0.22, { wave: "triangle", vol: 0.26, attack: 0.086, priority: true });
    tone(profile.ring, profile.rise, 0.28, { vol: 0.23, attack: 0.030, delay: 0.15, pan: -0.24, panTo: 0.24, wet: true, priority: true });
  },

  safeLaneWarning: () => {
    if (document.hidden || audio()?.state !== "running" || !track("safeLaneWarning", 0, true)) return;
    tone(880, 863, 0.067, { wave: "triangle", vol: 0.29, attack: 0.005, priority: true });
    tone(1244, 1208, 0.103, { wave: "triangle", vol: 0.33, delay: 0.086, attack: 0.004, priority: true });
  },

  bossCoreImpact: (style: CoreShatterStyle, dir: number) => {
    if (document.hidden || audio()?.state !== "running" || !track(`bossCoreImpact:${style}`, 0, true)) return;
    const pan = dir * 0.23;
    const voice = { pan, priority: true, attack: 0.003, wet: true };
    switch (style) {
      case "plasma":
        noise(0.049, 0.33, 6350, 0, "bandpass", 1920, 1.6, false, pan, voice);
        tone(1460, 810, 0.132, { ...voice, wave: "triangle", vol: 0.25 });
        tone(2210, 1575, 0.146, { ...voice, vol: 0.11, delay: 0.029 });
        tone(176, 67, 0.149, { ...voice, vol: 0.22 });
        break;
      case "fire":
        tone(158, 43, 0.235, { ...voice, vol: 0.36, drive: true });
        noise(0.16, 0.31, 3450, 0, "lowpass", 320, 0.86, false, pan, voice);
        noise(0.17, 0.15, 1220, 0.042, "bandpass", 240, 1.2, true, pan, voice);
        tone(416, 145, 0.197, { ...voice, wave: "triangle", vol: 0.16, delay: 0.021 });
        break;
      case "void":
        noise(0.084, 0.24, 720, 0, "bandpass", 3800, 2.2, true, -pan, { ...voice, attack: 0.025, panTo: pan });
        tone(512, 96, 0.182, { ...voice, wave: "triangle", vol: 0.25, delay: 0.02 });
        tone(123, 38, 0.21, { ...voice, vol: 0.28, delay: 0.024 });
        noise(0.132, 0.25, 4050, 0.06, "bandpass", 610, 1.5, true, pan, voice);
        break;
      case "standard":
        noise(0.073, 0.29, 3900, 0, "bandpass", 720, 1.4, true, pan, voice);
        tone(630, 190, 0.151, { ...voice, wave: "triangle", vol: 0.24 });
        tone(163, 61, 0.16, { ...voice, vol: 0.22 });
        break;
    }
  },

  warn: () => {
    if (!track("warn", 430)) return;
    for (let i = 0; i < 2; i += 1) {
      const pitch = i === 0 ? 410 : 544;
      tone(pitch, pitch * 1.04, 0.153, { wave: "triangle", vol: 0.245, delay: i * 0.165, wet: true, attack: 0.014 });
      tone(pitch * 1.415, pitch * 1.43, 0.139, { wave: "sine", vol: 0.118, delay: i * 0.165, attack: 0.011 });
    }
    noise(0.042, 0.15, 2200, 0, "bandpass", 1060, 1.3);
  },

  win: () => {
    if (!track("win", 500)) return;
    music.accent(0.43, 0.55);
    subDrop(145, 55, 0.27, 0.28);
    [293.66, 440, 587.33, 739.99, 880].forEach((note, index) => {
      chime(note, 0.48 + index * 0.09, 0.17 - index * 0.012, index * 0.08, index % 2 ? -0.24 : 0.24);
    });
  },

  lose: () => {
    if (!track("lose", 500)) return;
    music.accent(0.35, 0.65);
    tone(146.83, 73.42, 0.86, { wave: "sine", vol: 0.25, wet: true, attack: 0.065 });
    [440, 349.23, 329.63, 293.66].forEach((note, index) => {
      chime(note, 0.44 + index * 0.045, 0.12, index * 0.13, index % 2 ? 0.15 : -0.15);
    });
  },

  skillWindup: (element: HeroElement, slot: SkillSlot) => {
    if (!track(`skillWindup:${element}:${slot}`, 52)) return;
    const root = ELEMENT_ROOT[element];
    const edge = SWING_TEXTURE[element].edge;
    noise(0.075, 0.22, edge * 0.33, 0, "bandpass", edge * 0.7, 1.9);
    tone(root * 0.64, root * 1.13, 0.092, { wave: "triangle", vol: 0.13, attack: 0.032 });
  },

  skillCast: (element: HeroElement, slot: SkillSlot) => {
    if (!track(`skillCast:${element}:${slot}`, 38)) return;
    const heavy = slot !== "skill1";
    switch (element) {
      case "plasma":
        fmTone(1268, 281, 331, 510, heavy ? 0.23 : 0.157, 0.28, 0, true);
        tone(562, 238, 0.16, { wave: "triangle", vol: 0.17, delay: 0.024, detuneCents: 14, wet: true });
        noise(0.135, 0.27, 5550, 0.01, "bandpass", 1450, 2.2, true, 0.25);
        if (heavy) subDrop(135, 45, 0.22, 0.4, 0.03);
        break;
      case "fire":
        subDrop(171, 41, 0.24, 0.43);
        noise(0.27, heavy ? 0.48 : 0.36, 680, 0, "bandpass", 1850, 0.95, true);
        noise(0.14, 0.25, 2790, 0.024, "bandpass", 755, 1.15, false, -0.22);
        noise(0.22, 0.19, 2980, 0.085, "lowpass", 510, 0.87, true, 0.27);
        break;
      case "volt":
        fmTone(1715, 520, 279, 970, 0.16, 0.25, 0, true);
        noise(0.047, 0.42, 6520, 0, "bandpass", 3800, 1.4, false, -0.25);
        noise(0.075, 0.29, 4700, 0.052, "bandpass", 2200, 2.0, true, 0.26);
        if (heavy) {
          fmTone(2100, 680, 320, 950, 0.24, 0.22, 0.06, true);
          subDrop(130, 42, 0.2, 0.36);
        }
        break;
      case "wind":
        noise(0.224, 0.39, 950, 0, "bandpass", 3420, 2.25, true, -0.36);
        noise(0.2, 0.32, 3250, 0.038, "bandpass", 820, 2.1, true, 0.39);
        tone(670, 1330, 0.152, { vol: 0.14, wet: true, attack: 0.045, pan: 0.15 });
        break;
      case "earth":
        subDrop(185, 32, 0.38, 0.62);
        tone(296, 78, 0.19, { wave: "triangle", vol: 0.31, drive: true, wet: true });
        noise(0.29, 0.47, 1450, 0, "lowpass", 126, 0.85, true);
        noise(0.24, 0.30, 2090, 0.062, "bandpass", 480, 1.2, true, 0.22);
        break;
      case "cryo":
        chime(1567.98, 0.28, 0.25, 0.003, -0.28);
        chime(2349.32, 0.21, 0.145, 0.045, 0.28);
        noise(0.12, 0.34, 5970, 0, "bandpass", 1630, 2.4, true);
        if (heavy) subDrop(110, 44, 0.22, 0.3);
        break;
      case "void":
        tone(69, 325, 0.22, { wave: "triangle", vol: 0.27, attack: 0.086, drive: true, wet: true });
        fmTone(625, 107, 143, 566, 0.28, 0.29, 0.03, true);
        noise(0.21, 0.32, 2850, 0.016, "bandpass", 315, 2.7, true, -0.24);
        subDrop(111, 33, 0.325, 0.46, 0.051);
        break;
    }
  },

  elementImpact: (element: HeroElement, heavy = false) => {
    if (!track(`elementImpact:${element}:${heavy ? "heavy" : "light"}`, 56)) return;
    const v = heavy ? 1.15 : 0.82;
    switch (element) {
      case "plasma":
        tone(840, 180, heavy ? 0.22 : 0.13, { wave: "sawtooth", vol: 0.26 * v, wet: true, drive: true });
        noise(0.16, 0.38 * v, 4200, 0, "bandpass", 900, 1.6, true);
        if (heavy) subDrop(130, 38, 0.25, 0.45);
        break;
      case "fire":
        subDrop(140, 32, heavy ? 0.36 : 0.2, 0.5 * v);
        noise(heavy ? 0.34 : 0.2, 0.5 * v, 1400, 0, "lowpass", 85, 1.1, true);
        break;
      case "volt":
        fmTone(1860, 380, 290, 980, heavy ? 0.22 : 0.13, 0.28 * v, 0, true);
        noise(0.14, 0.34 * v, 6800, 0, "highpass", 2000, 1.8, true);
        if (heavy) subDrop(125, 40, 0.22, 0.42);
        break;
      case "wind":
        noise(0.18, 0.38 * v, 2800, 0, "bandpass", 950, 2.4, true);
        tone(920, 340, 0.14, { wave: "triangle", vol: 0.22 * v, wet: true });
        break;
      case "earth":
        subDrop(115, 24, heavy ? 0.42 : 0.24, 0.62 * v);
        noise(0.28, 0.52 * v, 900, 0, "lowpass", 65, 1.0, true);
        break;
      case "cryo":
        fmTone(2480, 920, 740, 560, 0.18, 0.24 * v, 0, true);
        noise(0.16, 0.36 * v, 5600, 0, "highpass", 2400, 2.0, true);
        if (heavy) subDrop(115, 42, 0.2, 0.36);
        break;
      case "void":
        fmTone(460, 92, 130, 740, 0.26, 0.28 * v, 0, true);
        subDrop(105, 25, heavy ? 0.34 : 0.2, 0.48 * v);
        noise(0.22, 0.32 * v, 1900, 0, "bandpass", 240, 2.5, true);
        break;
    }
  },

  ultimateCharge: (element: HeroElement) => {
    if (!track(`ultimateCharge:${element}`, 260)) return;
    const root = ELEMENT_ROOT[element];
    subDrop(111, 43, 0.36, 0.38);
    tone(root * 0.38, root * 1.32, 0.5, { wave: "triangle", vol: 0.25, attack: 0.21, wet: true, pan: -0.16 });
    tone(root * 0.75, root * 1.98, 0.53, { wave: "sine", vol: 0.18, attack: 0.24, detuneCents: 9, wet: true, pan: 0.16 });
    noise(0.46, 0.31, 390, 0.041, "bandpass", SWING_TEXTURE[element].edge, 2.1, true);
  },

  ultimateFinisher: (element: HeroElement) => {
    if (!track(`ultimateFinisher:${element}`, 220)) return;
    const root = ELEMENT_ROOT[element];
    const texture = SWING_TEXTURE[element];
    music.accent(0.46, 0.24);
    subDrop(texture.heft * 1.22, 33, 0.51, 0.64);
    noise(0.42, 0.55, texture.edge, 0, "lowpass", 105, 0.82, true);
    noise(0.185, 0.39, texture.edge * 1.25, 0.018, "bandpass", 550, 1.25, true, -0.34);
    fmTone(root * texture.ring, root * 0.48, root * 0.43, 680, 0.265, 0.24, 0.02, true);
    chime(root * 1.4983, 0.54, 0.13, 0.121, 0.31);
  },

  prepareAerialFinisher: (id: FinisherId, dir: number, boss = false) => {
    if (muted || currentVolume <= 0) return;
    const ac = audio();
    if (!ac) return;
    for (const kind of ["windup", "hit", "release"] as const) finisherBuffer(ac, id, kind, dir < 0);
    if (boss) for (const kind of ["counter", "chip"] as const) finisherBuffer(ac, id, kind, dir < 0);
  },

  playAerialFinisher: (id: FinisherId, kind: FinisherSoundKind, dir: number, offset: number) => {
    if (muted || currentVolume <= 0 || document.hidden) return;
    const ac = audio();
    if (!ac || ac.state !== "running") return;
    const buffer = finisherBuffer(ac, id, kind, dir < 0);
    if (offset >= buffer.duration || !track(`finisher:${offset > 0 ? "resume:" : ""}${kind}:${id}`, 0, true)) return;
    const now = ac.currentTime;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(offset > 0 ? 0 : 1, now);
    if (offset > 0) gain.gain.linearRampToValueAtTime(1, now + .008);
    const src = ac.createBufferSource();
    src.buffer = buffer;
    src.connect(gain);
    route(gain, false);
    reserve(src);
    src.start(now, offset);
    const end = now + buffer.duration - offset;
    if ((kind === "hit" || kind === "counter" || kind === "chip") && offset === 0) music.accent(.28, FINISHER_CINEMATICS[id].slow.duration);
    return () => {
      const at = ac.currentTime;
      if (at >= end) return;
      gain.gain.cancelScheduledValues(at);
      gain.gain.setTargetAtTime(0, at, .004);
      src.stop(at + .016);
    };
  },

  echoRelay: (kind: EchoKind, dir: number) => {
    if (!track(`echo:relay:${kind}`, 95, true)) return;
    const pan = dir * 0.42;
    const note = kind === "cut" ? 622 : kind === "lift" ? 847 : 392;
    chime(note, 0.17, 0.16, 0, pan);
    tone(note * 1.5, kind === "burst" ? note * 0.72 : note * 2, 0.19, {
      vol: 0.13, wave: "triangle", pan, panTo: -pan, delay: 0.047, wet: true, priority: true,
    });
  },

  echoRelease: (kind: EchoKind, relayed: boolean, connected: boolean, dir: number) => {
    if (!track(`echo:release:${kind}`, 120, relayed)) return;
    const level = relayed ? 1 : 0.58;
    const pan = dir * 0.46;
    switch (kind) {
      case "cut":
        noise(0.19, 0.29 * level, 4850, 0, "bandpass", 870, 1.6, true, -pan, { panTo: pan, priority: relayed });
        if (connected) bladeRing(1190, 0.28, 0.14 * level);
        break;
      case "lift":
        tone(342, 1220, 0.23, { vol: 0.19 * level, panTo: pan, wet: true, priority: relayed });
        if (connected) chime(1047, 0.29, 0.15 * level, 0.045, -pan);
        break;
      case "burst":
        noise(0.24, 0.4 * level, 1870, 0, "lowpass", 195, 1.2, true, 0, { priority: relayed });
        if (connected) tone(112, 37, 0.35, { vol: 0.54 * level, drive: true, priority: relayed });
        break;
    }
  },

  meteorWhoosh: () => {
    if (!track("meteorWhoosh", 62)) return;
    noise(0.32, 0.32, 2400, 0, "bandpass", 360, 2.0, true);
    tone(780, 190, 0.3, { wave: "sine", vol: 0.16, wet: true });
  },

  step: (heavy = false) => {
    // Realistic 2-layer boot foley: damped heel thud + crisp surface sole scuff (zero synth oscillator beep)
    const fBase = (heavy ? 76 : 108) + Math.random() * 18;
    tone(fBase, fBase * 0.42, heavy ? 0.058 : 0.038, { wave: "sine", vol: heavy ? 0.16 : 0.095, attack: 0.002 });
    noise(heavy ? 0.048 : 0.032, heavy ? 0.13 : 0.085, heavy ? 950 : 1850, 0.004, "bandpass", heavy ? 280 : 620, 1.2);
  },
};

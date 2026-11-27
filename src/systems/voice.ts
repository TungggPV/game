// Expressive neural character & announcer voice playback system with studio FX, stereo Haas doubling & BGM sidechain ducking.
import { music } from "./music";
import { loadSettings, saveSettings } from "./settings";

export type AnnouncerKind = "fight" | "break" | "parry" | "reaction" | "boss" | "victory" | "defeat" | "style_s" | "style_sss";

type VoiceCategory = "kiai" | "hurt" | "skill" | "select" | "ultimate" | "announcer";

const PRIORITY: Record<VoiceCategory, number> = {
  kiai: 0,
  hurt: 1,
  skill: 2,
  select: 2,
  ultimate: 3,
  announcer: 3,
};

const HERO_IDS = [
  "nova_blade",
  "crimson_flare",
  "volt_sentinel",
  "emerald_phantom",
  "obsidian_warden",
  "cryo_archon",
  "void_reaper",
] as const;

const VOICE_KEYS: string[] = [
  ...HERO_IDS.map((id) => `select_${id}`),
  ...HERO_IDS.map((id) => `ult_${id}`),
  ...HERO_IDS.map((id) => `skill_${id}`),
  ...HERO_IDS.map((id) => `kiai_${id}`),
  "kiai_1",
  "kiai_2",
  "kiai_3",
  "hurt_male",
  "hurt_female",
  "hurt_heavy",
  "ann_fight",
  "ann_break",
  "ann_parry",
  "ann_reaction",
  "ann_style_s",
  "ann_style_sss",
  "ann_boss",
  "ann_victory",
  "ann_defeat",
];

type VoiceDebugState = {
  playCount: number;
  lastKey: string;
  lastDurationMs: number;
  loadedCount: number;
  enabled: boolean;
  history: string[];
};

const debugState: VoiceDebugState = {
  playCount: 0,
  lastKey: "",
  lastDurationMs: 0,
  loadedCount: 0,
  enabled: true,
  history: [],
};

const publishDebug = () => {
  if (typeof window !== "undefined") {
    (window as unknown as { __voiceDebug?: VoiceDebugState }).__voiceDebug = {
      ...debugState,
      history: [...debugState.history],
    };
  }
};

const buildArenaReverbIR = (ac: AudioContext, seconds = 0.24): AudioBuffer => {
  const len = Math.max(1, Math.floor(ac.sampleRate * seconds));
  const ir = ac.createBuffer(2, len, ac.sampleRate);
  for (let ch = 0; ch < 2; ch += 1) {
    const data = ir.getChannelData(ch);
    for (let i = 0; i < len; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.0);
    }
  }
  return ir;
};

/** Strip outer silence AND compact long pauses between multi-prosody segments to a tight 60ms breath beat. */
const trimAudioBuffer = (ac: AudioContext, buf: AudioBuffer): AudioBuffer => {
  const sr = buf.sampleRate;
  const ch0 = buf.getChannelData(0);
  const len = ch0.length;

  // Locate active speech islands (sample > 0.012); keep gaps > 105ms compacted down to 60ms
  const win = Math.max(1, Math.floor(0.01 * sr));
  const regions: Array<[number, number]> = [];
  let inSpeech = false;
  let segStart = 0;
  let lastLoud = 0;
  const maxBridge = Math.floor(0.105 * sr);

  for (let i = 0; i < len; i += win) {
    let peak = 0;
    const endI = Math.min(len, i + win);
    for (let j = i; j < endI; j += 1) {
      const a = Math.abs(ch0[j]);
      if (a > peak) peak = a;
    }
    if (peak > 0.012) {
      if (!inSpeech) {
        inSpeech = true;
        segStart = Math.max(0, i - Math.floor(0.012 * sr));
      }
      lastLoud = endI;
    } else if (inSpeech && i - lastLoud > maxBridge) {
      regions.push([segStart, Math.min(len, lastLoud + Math.floor(0.025 * sr))]);
      inSpeech = false;
    }
  }
  if (inSpeech) {
    regions.push([segStart, Math.min(len, lastLoud + Math.floor(0.025 * sr))]);
  }
  if (!regions.length) return buf;

  const beatPad = Math.floor(0.048 * sr);
  const totalLen = regions.reduce((acc, [s, e], idx) => acc + (e - s) + (idx > 0 ? beatPad : 0), 0);
  const out = ac.createBuffer(buf.numberOfChannels, Math.max(1, totalLen), sr);
  const fadeSamples = Math.min(Math.floor(0.008 * sr), 128);

  // Measure overall peak for crisp vocal normalization + 2-stage dramatic crescendo swell
  let globalPeak = 0.01;
  for (const [s, e] of regions) {
    for (let j = s; j < e; j += 4) {
      const a = Math.abs(ch0[j]);
      if (a > globalPeak) globalPeak = a;
    }
  }
  const norm = Math.min(1.55, 0.95 / globalPeak);

  for (let ch = 0; ch < buf.numberOfChannels; ch += 1) {
    const src = buf.getChannelData(ch);
    const dst = out.getChannelData(ch);
    let cursor = 0;
    for (let r = 0; r < regions.length; r += 1) {
      if (r > 0) cursor += beatPad;
      const [s, e] = regions[r];
      const segLen = e - s;
      // Dynamic emotional arc: slightly intimate setup -> explosive climax projection
      const dynArc = regions.length >= 2 ? (r === 0 ? 0.85 : 1.12) : 1.0;
      for (let k = 0; k < segLen; k += 1) {
        let v = src[s + k] * norm * dynArc;
        if (k < fadeSamples) v *= k / fadeSamples;
        else if (k >= segLen - fadeSamples) v *= (segLen - 1 - k) / fadeSamples;
        dst[cursor + k] = Math.max(-1, Math.min(1, v));
      }
      cursor += segLen;
    }
  }
  return out;
};

const buildExciterCurve = (): Float32Array<ArrayBuffer> => {
  const n = 256;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  for (let i = 0; i < n; i += 1) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * 1.35) / Math.tanh(1.35);
  }
  return curve;
};

class VoiceSystem {
  private ctx: AudioContext | null = null;
  private exciter: WaveShaperNode | null = null;
  private presenceEQ: BiquadFilterNode | null = null;
  private reverbSend: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private loading = new Map<string, Promise<AudioBuffer | null>>();
  private preloaded = false;

  private activeSources: AudioBufferSourceNode[] = [];
  private currentGain: GainNode | null = null;
  private currentPriority = -1;
  private currentEndsAt = 0;

  private lastCategoryAt: Record<VoiceCategory, number> = {
    kiai: -99999,
    hurt: -99999,
    skill: -99999,
    select: -99999,
    ultimate: -99999,
    announcer: -99999,
  };
  private lastAnnKindAt: Partial<Record<AnnouncerKind, number>> = {};

  private enabled: boolean;
  private volume: number;

  constructor() {
    const s = loadSettings();
    this.enabled = s.voiceEnabled ?? true;
    this.volume = Math.max(0, Math.min(1, s.voiceVolume ?? 0.9));
    debugState.enabled = this.enabled;
    publishDebug();
  }

  private ensureContext(): AudioContext | null {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();

      // Harmonic tube exciter -> Presence EQ (+4 dB at 3.0 kHz) so emotional shouts punch through BGM
      this.exciter = this.ctx.createWaveShaper();
      this.exciter.curve = buildExciterCurve();
      this.exciter.oversample = "2x";

      this.presenceEQ = this.ctx.createBiquadFilter();
      this.presenceEQ.type = "peaking";
      this.presenceEQ.frequency.setValueAtTime(3000, this.ctx.currentTime);
      this.presenceEQ.Q.setValueAtTime(1.0, this.ctx.currentTime);
      this.presenceEQ.gain.setValueAtTime(4.0, this.ctx.currentTime);

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(10, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(5, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.004, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.12, this.ctx.currentTime);

      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = 0.24;
      const rev = this.ctx.createConvolver();
      rev.buffer = buildArenaReverbIR(this.ctx, 0.24);
      this.reverbSend.connect(rev).connect(this.compressor);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.94 * this.volume;

      this.presenceEQ.connect(this.exciter).connect(this.compressor).connect(this.masterGain).connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  unlock() {
    const ac = this.ensureContext();
    if (ac && !this.preloaded) {
      this.preloadAll();
    }
    return ac;
  }

  preloadAll() {
    if (this.preloaded) return;
    this.preloaded = true;
    for (const key of VOICE_KEYS) {
      void this.loadBuffer(key);
    }
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    debugState.enabled = on;
    saveSettings({ voiceEnabled: on });
    if (!on) this.stopCurrent();
    publishDebug();
  }

  toggleEnabled() {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  isEnabled() {
    return this.enabled;
  }

  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    saveSettings({ voiceVolume: this.volume });
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0.92 * this.volume, this.ctx.currentTime, 0.02);
    }
  }

  private async loadBuffer(key: string): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(key);
    if (cached) return cached;

    const pending = this.loading.get(key);
    if (pending) return pending;

    const p = (async () => {
      try {
        const ac = this.ensureContext();
        if (!ac) return null;
        const resp = await fetch(`./assets/audio/voice/${key}.mp3`);
        if (!resp.ok) return null;
        const arr = await resp.arrayBuffer();
        const raw = await ac.decodeAudioData(arr);
        const decoded = trimAudioBuffer(ac, raw);
        this.buffers.set(key, decoded);
        debugState.loadedCount = this.buffers.size;
        publishDebug();
        return decoded;
      } catch {
        return null;
      } finally {
        this.loading.delete(key);
      }
    })();

    this.loading.set(key, p);
    return p;
  }

  private stopCurrent() {
    const ac = this.ctx;
    if (this.currentGain && ac) {
      try {
        const now = ac.currentTime;
        this.currentGain.gain.cancelScheduledValues(now);
        this.currentGain.gain.setValueAtTime(this.currentGain.gain.value, now);
        this.currentGain.gain.linearRampToValueAtTime(0.0001, now + 0.02);
      } catch {
        // ignore audio node state edge cases
      }
    }
    if (ac) {
      for (const s of this.activeSources) {
        try {
          s.stop(ac.currentTime + 0.025);
        } catch {
          // already stopped
        }
      }
    }
    this.activeSources = [];
    this.currentGain = null;
    this.currentEndsAt = 0;
  }

  private fallbackFormantPulse(category: VoiceCategory) {
    const ac = this.ensureContext();
    if (!ac || !this.compressor) return;
    const now = ac.currentTime;
    const baseFreq = category === "ultimate" ? 190 : category === "announcer" ? 150 : 210;
    const dur = category === "kiai" ? 0.14 : 0.24;

    const osc = ac.createOscillator();
    const filter = ac.createBiquadFilter();
    const gain = ac.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * (category === "ultimate" ? 1.4 : 0.85), now + dur);

    filter.type = "bandpass";
    filter.frequency.setValueAtTime(850, now);
    filter.Q.setValueAtTime(3.2, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filter).connect(gain).connect(this.compressor);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  private playKey(key: string, category: VoiceCategory, gainScale = 1, cooldownMs = 0) {
    const s = loadSettings();
    if (!this.enabled || s.muted || this.volume <= 0.01) return;

    const nowMs = performance.now();
    if (cooldownMs > 0 && nowMs - this.lastCategoryAt[category] < cooldownMs) return;

    const prio = PRIORITY[category];
    if (nowMs < this.currentEndsAt && prio < this.currentPriority) return;

    this.lastCategoryAt[category] = nowMs;
    debugState.playCount += 1;
    debugState.lastKey = key;
    debugState.history.push(key);
    if (debugState.history.length > 256) debugState.history.shift();
    publishDebug();

    const ac = this.unlock();
    if (!ac || !this.presenceEQ) return;

    const buf = this.buffers.get(key);
    if (buf) {
      this.startBuffer(key, buf, category, prio, gainScale);
    } else {
      void this.loadBuffer(key).then((loaded) => {
        if (!loaded || !this.enabled || loadSettings().muted) return;
        const t = performance.now();
        if (t < this.currentEndsAt && prio < this.currentPriority) return;
        this.startBuffer(key, loaded, category, prio, gainScale);
      });
      if (category === "kiai" || category === "ultimate") {
        this.fallbackFormantPulse(category);
      }
    }
  }

  private startBuffer(key: string, buf: AudioBuffer, category: VoiceCategory, prio: number, gainScale: number) {
    const ac = this.ensureContext();
    if (!ac || !this.presenceEQ) return;

    this.stopCurrent();

    // Sidechain duck BGM so acted voice lines cut through the mix with full emotion
    const durMs = Math.round(buf.duration * 1000);
    music.duck(category === "ultimate" || category === "announcer" ? 0.28 : category === "skill" || category === "select" ? 0.42 : 0.62, durMs);

    const g = ac.createGain();
    g.gain.setValueAtTime(Math.max(0.1, Math.min(1.6, gainScale)), ac.currentTime);

    // Optional character tone shaping (warm bass chest for Obsidian Warden & Announcer)
    if (key.includes("obsidian_warden") || key.startsWith("ann_")) {
      const lowShelf = ac.createBiquadFilter();
      lowShelf.type = "lowshelf";
      lowShelf.frequency.setValueAtTime(180, ac.currentTime);
      lowShelf.gain.setValueAtTime(4.5, ac.currentTime);
      g.connect(lowShelf).connect(this.presenceEQ);
    } else {
      g.connect(this.presenceEQ);
    }

    // Epic combat arena reverb send (stronger for Ultimate & Announcer shouts)
    if (this.reverbSend) {
      const wet = ac.createGain();
      wet.gain.setValueAtTime(category === "ultimate" || category === "announcer" ? 0.38 : 0.2, ac.currentTime);
      g.connect(wet).connect(this.reverbSend);
    }

    const src = ac.createBufferSource();
    src.buffer = buf;
    if ((category === "ultimate" || category === "skill" || category === "kiai") && !key.includes("obsidian_warden")) {
      src.playbackRate.setValueAtTime(1.045, ac.currentTime);
      src.playbackRate.linearRampToValueAtTime(1.0, ac.currentTime + 0.11);
    }
    src.connect(g);
    src.start(ac.currentTime);

    const sources: AudioBufferSourceNode[] = [src];

    // Stereo Haas theater widener on Ultimates & Announcer callouts
    if ((category === "ultimate" || category === "announcer") && ac.createStereoPanner) {
      const doubleSrc = ac.createBufferSource();
      doubleSrc.buffer = buf;
      doubleSrc.playbackRate.setValueAtTime(0.996, ac.currentTime);
      const pan = ac.createStereoPanner();
      pan.pan.setValueAtTime(0.55, ac.currentTime);
      const dg = ac.createGain();
      dg.gain.setValueAtTime(0.28, ac.currentTime);
      doubleSrc.connect(pan).connect(dg).connect(g);
      doubleSrc.start(ac.currentTime + 0.015);
      sources.push(doubleSrc);
    }

    // Void Reaper ghostly lower-octave shadow whisper layer (32ms delayed)
    if (key.includes("void_reaper")) {
      const shadow = ac.createBufferSource();
      shadow.buffer = buf;
      shadow.playbackRate.setValueAtTime(0.84, ac.currentTime);
      const sg = ac.createGain();
      sg.gain.setValueAtTime(0.38, ac.currentTime);
      shadow.connect(sg).connect(g);
      shadow.start(ac.currentTime + 0.032);
      sources.push(shadow);
    }

    this.activeSources = sources;
    this.currentGain = g;
    this.currentPriority = prio;
    this.currentEndsAt = performance.now() + durMs;
    debugState.lastDurationMs = durMs;
    publishDebug();

    src.onended = () => {
      if (this.activeSources[0] === src) {
        this.activeSources = [];
        this.currentGain = null;
        this.currentEndsAt = 0;
        this.currentPriority = -1;
      }
    };
  }

  playSelect(heroId: string) {
    this.playKey(`select_${heroId}`, "select", 1.04, 120);
  }

  playSkill(heroId: string) {
    this.playKey(`skill_${heroId}`, "skill", 1.05, 1150);
  }

  playUltimate(heroId: string) {
    this.playKey(`ult_${heroId}`, "ultimate", 1.24, 450);
  }

  playKiai(step = 1, heroId?: string) {
    if (heroId) {
      this.playKey(`kiai_${heroId}`, "kiai", step === 3 ? 0.96 : 0.84, step === 3 ? 650 : 1100);
      return;
    }
    const idx = step === 3 ? 3 : ((Math.floor(Math.random() * 2) % 2) + 1);
    this.playKey(`kiai_${idx}`, "kiai", 0.85, 950);
  }

  playHurt(heroId: string) {
    const key =
      heroId === "emerald_phantom" || heroId === "cryo_archon"
        ? "hurt_female"
        : heroId === "obsidian_warden"
          ? "hurt_heavy"
          : "hurt_male";
    this.playKey(key, "hurt", 0.94, 1650);
  }

  playAnnouncer(kind: AnnouncerKind) {
    const now = performance.now();
    const kindCooldown =
      kind === "reaction" ? 2600 : kind === "style_s" || kind === "style_sss" ? 4500 : kind === "parry" || kind === "break" ? 1200 : 300;
    const prev = this.lastAnnKindAt[kind] ?? -99999;
    if (now - prev < kindCooldown) return;
    this.lastAnnKindAt[kind] = now;
    const gainScale = kind === "boss" || kind === "victory" || kind === "style_sss" ? 1.24 : 1.1;
    this.playKey(`ann_${kind}`, "announcer", gainScale, 120);
  }
}

export const voice = new VoiceSystem();

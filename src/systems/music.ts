import { loadSettings, saveSettings } from "./settings";
import type { StageThemeId } from "../config/stageThemes";

type MusicMode = "menu" | "stage" | "boss";
type MusicStage = StageThemeId | "echo";

type MusicDebugState = {
  mode: MusicMode;
  stage: MusicStage;
  bpm: number;
  intensity: number;
  isRunning: boolean;
  stepsPlayed: number;
  ducked: boolean;
  contextState: string;
};

type Chord = readonly [root: number, third: number, top: number];
type MotifNote = readonly [step: number, note: number, length: number];
type Score = {
  bpm: number;
  tonic: number;
  chords: readonly Chord[];
  motif: readonly MotifNote[];
  kicks: readonly number[];
  bass: readonly number[];
  grit: number;
  color: number;
};

const HANGAR: Score = {
  bpm: 104,
  tonic: 38,
  chords: [[0, 3, 14], [-4, 4, 11], [3, 4, 11], [-2, 4, 14], [0, 3, 14], [5, 3, 10], [-4, 4, 11], [-5, 4, 10]],
  motif: [[0, 7, 3.2], [4, 10, 2.7], [8, 14, 4.8], [14, 12, 1.7]],
  kicks: [0, 10],
  bass: [0, 8],
  grit: 0,
  color: 0.58,
};

const STAGE_SCORES: Record<MusicStage, Score> = {
  city: {
    bpm: 128, tonic: 40,
    chords: [[0, 3, 10], [-4, 4, 11], [3, 4, 11], [-2, 4, 14], [0, 3, 14], [-4, 4, 11], [5, 3, 10], [-5, 4, 10]],
    motif: [[0, 12, 2.6], [3, 7, 1.6], [6, 10, 1.8], [8, 14, 3.1], [12, 12, 2.8]],
    kicks: [0, 3, 7, 8, 11, 14], bass: [0, 2, 3, 6, 8, 10, 11, 14], grit: 0.38, color: 0.88,
  },
  lab: {
    bpm: 116, tonic: 37,
    chords: [[0, 3, 14], [-3, 4, 11], [1, 3, 10], [-5, 4, 13], [0, 3, 10], [-3, 4, 11], [6, 3, 10], [-5, 4, 13]],
    motif: [[2, 14, 2.6], [6, 19, 1.2], [9, 15, 1.9], [13, 12, 2.2]],
    kicks: [0, 6, 10, 13], bass: [0, 3, 6, 8, 11, 13], grit: 0.26, color: 0.48,
  },
  lava: {
    bpm: 146, tonic: 41,
    chords: [[0, 3, 10], [1, 4, 14], [0, 3, 10], [-2, 4, 11], [0, 3, 10], [3, 4, 10], [1, 4, 14], [-5, 4, 13]],
    motif: [[0, 7, 3], [4, 6, 1.9], [7, 3, 1.2], [9, 0, 3.2], [14, 1, 1.5]],
    kicks: [0, 2, 3, 6, 8, 10, 12, 15], bass: [0, 2, 3, 4, 6, 8, 10, 11, 12, 14], grit: 0.95, color: 0.62,
  },
  orbit: {
    bpm: 122, tonic: 33,
    chords: [[0, 3, 14], [8, 4, 11], [3, 4, 14], [10, 4, 14], [0, 3, 14], [8, 4, 11], [5, 3, 10], [7, 4, 10]],
    motif: [[0, 19, 5.2], [6, 17, 1.8], [9, 14, 3.4], [13, 12, 2.8]],
    kicks: [0, 6, 8, 11], bass: [0, 3, 6, 8, 10, 12], grit: 0.16, color: 0.82,
  },
  void: {
    bpm: 138, tonic: 36,
    chords: [[0, 3, 13], [1, 4, 10], [-4, 4, 11], [-5, 4, 13], [0, 3, 13], [6, 3, 10], [1, 4, 10], [-5, 4, 13]],
    motif: [[0, 0, 3.2], [4, 1, 1.5], [7, 6, 2.2], [10, 3, 2.5], [14, 1, 1.6]],
    kicks: [0, 3, 5, 8, 10, 13, 15], bass: [0, 2, 3, 6, 8, 9, 11, 13, 15], grit: 0.68, color: 0.45,
  },
  echo: {
    bpm: 112, tonic: 43,
    chords: [[0, 3, 14], [3, 4, 9], [-2, 3, 14], [-4, 4, 11], [0, 3, 14], [5, 3, 9], [-2, 3, 14], [-5, 4, 13]],
    motif: [[0, 19, 4.1], [5, 14, 2.1], [8, 24, 3.2], [13, 19, 2.4]],
    kicks: [0, 5, 8, 13], bass: [0, 3, 5, 8, 11, 13], grit: 0.21, color: 0.68,
  },
};

const ECHO_WARDEN_SCORE: Score = {
  ...STAGE_SCORES.echo,
  bpm: 139,
  motif: [[0, 19, 2.5], [3, 20, 1.4], [6, 14, 2], [8, 24, 3], [13, 19, 1.6]],
  kicks: [0, 3, 6, 8, 10, 13, 15], bass: [0, 2, 3, 6, 8, 10, 13, 14], grit: 0.66,
};

const BOSS: Score = {
  bpm: 158, tonic: 38,
  chords: [[0, 3, 13], [1, 4, 10], [6, 3, 10], [-5, 4, 13], [0, 3, 13], [3, 4, 10], [6, 3, 10], [7, 4, 13]],
  motif: [[0, 0, 2.5], [3, 1, 1.3], [6, 6, 1.5], [8, 7, 2.2], [11, 6, 1.4], [14, 13, 1.6]],
  kicks: [0, 2, 3, 6, 8, 10, 11, 14], bass: [0, 2, 3, 4, 6, 8, 10, 11, 12, 14, 15], grit: 1, color: 0.72,
};

const midiHz = (note: number) => 440 * 2 ** ((note - 69) / 12);
const MIX_LEVEL = 0.44;
const STEPS_PER_BAR = 16;
const LOOP_STEPS = STEPS_PER_BAR * HANGAR.chords.length;

let gameAudio: AudioContext | null = null;

export const getGameAudioContext = () => {
  if (!gameAudio && typeof window !== "undefined") {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    try {
      if (Ctor) gameAudio = new Ctor({ latencyHint: "interactive" });
    } catch {
      return null;
    }
  }
  return gameAudio;
};

const buildDriveCurve = (amount = 28): Float32Array<ArrayBuffer> => {
  const n = 256;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  for (let i = 0; i < n; i += 1) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
};

const buildReverbIR = (ac: AudioContext, seconds = 0.22): AudioBuffer => {
  const len = Math.max(1, Math.floor(ac.sampleRate * seconds));
  const ir = ac.createBuffer(2, len, ac.sampleRate);
  for (let ch = 0; ch < 2; ch += 1) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i += 1) {
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
  }
  return ir;
};

class MusicSynth {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private vocalPocketEQ: BiquadFilterNode | null = null;
  private ultFilter: BiquadFilterNode | null = null;
  private duckGain: GainNode | null = null;
  private accentGain: GainNode | null = null;
  private transportGain: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private ducked = false;
  private duckTimerId: number | null = null;
  private guitarBus: WaveShaperNode | null = null;
  private guitarGain: GainNode | null = null;
  private bassGain: GainNode | null = null;
  private arpGain: GainNode | null = null;
  private drumGain: GainNode | null = null;
  private leadGain: GainNode | null = null;
  private padGain: GainNode | null = null;

  private isRunning = false;
  private timerId: number | null = null;
  private nextNoteTime = 0;
  private step = 0;
  private stepsPlayed = 0;
  private mode: MusicMode = "menu";
  private stage: MusicStage = "city";
  private score = HANGAR;
  private intensity = 1; // 0..3
  private noiseBuffer: AudioBuffer | null = null;

  private volume = 0.42;
  private muted = false;

  constructor() {
    const s = loadSettings();
    this.volume = Math.max(0, Math.min(1, s.musicVolume ?? 0.42));
    this.publishDebug();
  }

  private publishDebug() {
    if (typeof window !== "undefined") {
      (window as unknown as { __musicDebug?: MusicDebugState }).__musicDebug = {
        mode: this.mode,
        stage: this.stage,
        bpm: this.score.bpm,
        intensity: this.intensity,
        isRunning: this.isRunning,
        stepsPlayed: this.stepsPlayed,
        ducked: this.ducked,
        contextState: this.ctx?.state ?? "uninitialized",
      };
    }
  }

  private initAudio() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => {});
      return;
    }
    this.ctx = getGameAudioContext();
    if (!this.ctx) return;
    if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => {});

    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.setValueAtTime(-13, this.ctx.currentTime);
    this.compressor.knee.setValueAtTime(10, this.ctx.currentTime);
    this.compressor.ratio.setValueAtTime(5.5, this.ctx.currentTime);
    this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
    this.compressor.release.setValueAtTime(0.14, this.ctx.currentTime);

    this.vocalPocketEQ = this.ctx.createBiquadFilter();
    this.vocalPocketEQ.type = "peaking";
    this.vocalPocketEQ.frequency.setValueAtTime(2400, this.ctx.currentTime);
    this.vocalPocketEQ.Q.setValueAtTime(0.95, this.ctx.currentTime);
    this.vocalPocketEQ.gain.setValueAtTime(0, this.ctx.currentTime);

    this.ultFilter = this.ctx.createBiquadFilter();
    this.ultFilter.type = "lowpass";
    this.ultFilter.frequency.setValueAtTime(18000, this.ctx.currentTime);
    this.ultFilter.Q.setValueAtTime(1.2, this.ctx.currentTime);

    this.duckGain = this.ctx.createGain();
    this.duckGain.gain.setValueAtTime(1.0, this.ctx.currentTime);

    this.accentGain = this.ctx.createGain();
    this.transportGain = this.ctx.createGain();
    this.transportGain.gain.value = 0;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.isMuted() ? 0 : this.volume * MIX_LEVEL;

    this.reverbSend = this.ctx.createGain();
    this.reverbSend.gain.value = 0.18;
    const rev = this.ctx.createConvolver();
    rev.buffer = buildReverbIR(this.ctx, 0.22);
    this.reverbSend.connect(rev).connect(this.compressor);
    this.compressor
      .connect(this.vocalPocketEQ)
      .connect(this.ultFilter)
      .connect(this.duckGain)
      .connect(this.accentGain)
      .connect(this.transportGain)
      .connect(this.masterGain)
      .connect(this.ctx.destination);

    // Stem buses
    this.bassGain = this.ctx.createGain();
    this.bassGain.gain.value = 0.74;
    this.bassGain.connect(this.compressor);

    this.guitarGain = this.ctx.createGain();
    this.guitarGain.gain.value = 0.28;
    this.guitarBus = this.ctx.createWaveShaper();
    this.guitarBus.curve = buildDriveCurve(30);
    this.guitarBus.oversample = "2x";
    this.guitarBus.connect(this.guitarGain).connect(this.compressor);
    this.guitarGain.connect(this.reverbSend);

    this.arpGain = this.ctx.createGain();
    this.arpGain.gain.value = 0.44;
    this.arpGain.connect(this.compressor);
    this.arpGain.connect(this.reverbSend);

    this.drumGain = this.ctx.createGain();
    this.drumGain.gain.value = 0.74;
    this.drumGain.connect(this.compressor);

    this.leadGain = this.ctx.createGain();
    this.leadGain.gain.value = 0.52;
    this.leadGain.connect(this.compressor);
    this.leadGain.connect(this.reverbSend);

    this.padGain = this.ctx.createGain();
    this.padGain.gain.value = 0.43;
    this.padGain.connect(this.compressor);
    this.padGain.connect(this.reverbSend);

    this.noiseBuffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.55, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    this.publishDebug();
  }

  start(mode: MusicMode = "stage", stage: MusicStage = "city") {
    this.initAudio();
    if (!this.ctx) return;
    if (this.isRunning && this.mode === mode && this.stage === stage) return;

    this.stage = stage;
    this.mode = mode;
    this.updateScore();
    this.intensity = mode === "boss" ? 3 : 0;
    this.step = 0;
    const now = this.ctx.currentTime;
    this.nextNoteTime = now + (this.isRunning ? 0.18 : 0.05);
    if (this.transportGain) {
      const gain = this.transportGain.gain;
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(0, now, 0.03);
      gain.setTargetAtTime(1, this.nextNoteTime, 0.045);
    }

    if (!this.isRunning) {
      this.isRunning = true;
      this.timerId = window.setInterval(() => this.scheduleNotes(), 35);
    }
    this.publishDebug();
  }

  stop() {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    this.isRunning = false;
    if (this.ctx && this.transportGain) {
      this.transportGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.transportGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    }
    this.publishDebug();
  }

  private updateScore() {
    this.score = this.mode === "menu" ? HANGAR
      : this.mode === "boss" ? (this.stage === "echo" ? ECHO_WARDEN_SCORE : BOSS) : STAGE_SCORES[this.stage];
  }

  setMode(mode: MusicMode) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.updateScore();
    if (mode === "boss") this.step = 0;
    this.publishDebug();
  }

  setIntensity(level: number) {
    const intensity = Math.max(0, Math.min(3, level));
    if (this.intensity === intensity) return;
    this.intensity = intensity;
    this.publishDebug();
  }

  accent(amount: number, hold: number) {
    if (!this.ctx || !this.accentGain || !this.isRunning) return;
    const now = this.ctx.currentTime;
    const gain = this.accentGain.gain;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(amount, now, 0.016);
    gain.setTargetAtTime(1, now + hold, 0.11);
  }

  /** Sidechain duck BGM volume + 2.4kHz vocal pocket whenever characters or announcer speak. */
  duck(duckFactor = 0.38, durationMs = 1400) {
    if (!this.ctx || !this.duckGain || !this.vocalPocketEQ) return;
    const now = this.ctx.currentTime;
    this.ducked = true;
    this.duckGain.gain.cancelScheduledValues(now);
    this.duckGain.gain.setValueAtTime(this.duckGain.gain.value, now);
    this.duckGain.gain.linearRampToValueAtTime(Math.max(0.18, Math.min(1, duckFactor)), now + 0.028);

    this.vocalPocketEQ.gain.cancelScheduledValues(now);
    this.vocalPocketEQ.gain.setValueAtTime(this.vocalPocketEQ.gain.value, now);
    this.vocalPocketEQ.gain.linearRampToValueAtTime(-6.5, now + 0.028);
    this.publishDebug();

    if (this.duckTimerId !== null) clearTimeout(this.duckTimerId);
    this.duckTimerId = window.setTimeout(() => {
      this.duckTimerId = null;
      this.ducked = false;
      if (this.ctx && this.duckGain && this.vocalPocketEQ) {
        const t = this.ctx.currentTime;
        this.duckGain.gain.cancelScheduledValues(t);
        this.duckGain.gain.setValueAtTime(this.duckGain.gain.value, t);
        this.duckGain.gain.linearRampToValueAtTime(1.0, t + 0.24);
        this.vocalPocketEQ.gain.cancelScheduledValues(t);
        this.vocalPocketEQ.gain.setValueAtTime(this.vocalPocketEQ.gain.value, t);
        this.vocalPocketEQ.gain.linearRampToValueAtTime(0, t + 0.24);
      }
      this.publishDebug();
    }, Math.max(180, durationMs));
  }

  /** Dramatic low-pass time-dilation sweep during Ultimate cut-in freeze frames. */
  triggerUltimateDrop(durationMs = 950) {
    if (!this.ctx || !this.ultFilter) return;
    const now = this.ctx.currentTime;
    const dur = Math.max(0.3, durationMs / 1000);
    this.accent(0.28, dur * 0.6);
    this.ultFilter.frequency.cancelScheduledValues(now);
    this.ultFilter.frequency.setValueAtTime(18000, now);
    this.ultFilter.frequency.exponentialRampToValueAtTime(360, now + 0.045);
    this.ultFilter.frequency.setValueAtTime(420, now + dur * 0.55);
    this.ultFilter.frequency.exponentialRampToValueAtTime(18000, now + dur);
  }

  setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    this.applyVolume();
    saveSettings({ musicVolume: this.volume });
  }

  getVolume(): number {
    return this.volume;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    this.applyVolume();
    return this.muted;
  }

  isMuted(): boolean {
    return this.muted || loadSettings().muted;
  }

  applyVolume() {
    if (!this.masterGain || !this.ctx) return;
    this.masterGain.gain.setTargetAtTime(this.isMuted() ? 0 : this.volume * MIX_LEVEL, this.ctx.currentTime, 0.035);
  }

  private scheduleNotes() {
    if (!this.ctx || this.ctx.state !== "running" || !this.isRunning) return;

    const now = this.ctx.currentTime;
    const stepTime = 60 / this.score.bpm / 4;
    if (this.nextNoteTime < now - stepTime) {
      const missed = Math.ceil((now - this.nextNoteTime) / stepTime);
      this.step = (this.step + missed) % LOOP_STEPS;
      this.nextNoteTime += missed * stepTime;
    }
    const audible = !this.isMuted() && this.volume > 0;
    while (this.nextNoteTime < now + 0.13) {
      if (audible) this.playStep(this.step, Math.max(this.nextNoteTime, now), stepTime);
      this.nextNoteTime += stepTime;
      this.step = (this.step + 1) % LOOP_STEPS;
      this.stepsPlayed += 1;
    }
    this.publishDebug();
  }

  private playStep(step: number, time: number, stepDur: number) {
    const score = this.score;
    const bar = Math.floor(step / STEPS_PER_BAR);
    const beat = step % STEPS_PER_BAR;
    const [root, third, top] = score.chords[bar];
    const boss = this.mode === "boss";
    const hangar = this.mode === "menu";
    const pressure = boss || this.intensity >= 2;
    const fighting = boss || this.intensity > 0;
    const finalBar = bar === score.chords.length - 1;
    const rootHz = midiHz(score.tonic + root);

    if (score.kicks.includes(beat) && (fighting || beat === 0 || beat === 8 || beat === 10)) {
      const emphasis = beat === 0 ? 0.78 : beat % 4 === 0 ? 0.61 : 0.48;
      this.playKick(time, hangar ? emphasis * 0.56 : emphasis);
    }
    if (fighting && (beat === 4 || beat === 12 || (pressure && finalBar && beat === 15))) {
      this.playSnare(time, boss ? 0.48 : 0.37);
    }
    if (fighting && (beat % 2 === 0 || (pressure && beat >= 9))) {
      this.playHiHat(time, (beat % 4 === 2 ? 0.19 : 0.095) * score.color);
    }
    if (beat === 0 && (boss && bar % 2 === 0 || this.intensity === 3 && bar % 4 === 0)) {
      this.playCrash(time, boss ? 0.27 : 0.18);
    }

    if (score.bass.includes(beat) && (fighting || beat % 4 === 0)) {
      const octave = beat % 4 !== 0 && !hangar ? 2 : 1;
      const bassVol = fighting ? (octave === 1 ? 0.43 : 0.29) : 0.21;
      this.playBass(rootHz * octave, time, stepDur * (fighting ? 1.12 : 2.6), bassVol);
    }

    const chordBeat = beat === 0 || beat === 8 || (pressure && (beat === 3 || beat === 6 || beat === 11 || beat === 14));
    if (fighting && score.grit > 0.3 && chordBeat) {
      const volume = score.grit * (pressure ? 0.33 : 0.21);
      this.playPowerChord(rootHz * 2, time, stepDur * (beat % 4 === 0 ? 2.4 : 0.95), volume);
    }

    if (beat === 0) {
      const intervals = [0, 7, third + 12, top + 12];
      const chordTones = intervals.map((interval) => midiHz(score.tonic + root + 12 + interval));
      this.playPad(chordTones, time, stepDur * 17.2, hangar ? 0.34 : boss ? 0.23 : 0.29, score.color);
    }

    if (beat % (pressure ? 2 : 4) === (hangar ? 2 : 1)) {
      const arpNotes = [0, 7, third + 12, top, 24, top, third + 12, 7];
      const note = arpNotes[(Math.floor(beat / 2) + bar * 3) % arpNotes.length];
      this.playArp(midiHz(score.tonic + root + 24 + note), time, stepDur * (hangar ? 2.4 : 1.5), hangar ? 0.16 : 0.19, score.color);
    }

    const phrase = score.motif.find(([at]) => at === beat);
    if (phrase && (hangar || fighting || bar % 2 === 0)) {
      const [, note, length] = phrase;
      const interval = finalBar && beat >= 12 ? third + 12 : note;
      const leadPitch = midiHz(score.tonic + root + (boss ? 24 : 36) + interval);
      const loudness = hangar ? 0.17 : fighting ? 0.19 : 0.11;
      this.playLead(leadPitch, time, stepDur * length, loudness, score.grit);
    }
  }

  private playKick(t: number, vol = 0.8) {
    if (!this.ctx || !this.drumGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.043);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.12);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(gain).connect(this.drumGain);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  private playSnare(t: number, vol = 0.5) {
    if (!this.ctx || !this.drumGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1900, t);
    filter.Q.setValueAtTime(0.9, t);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    src.connect(filter).connect(gain).connect(this.drumGain);
    if (this.reverbSend) gain.connect(this.reverbSend);
    src.start(t);
    src.stop(t + 0.17);

    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(210, t);
    osc.frequency.exponentialRampToValueAtTime(75, t + 0.09);
    og.gain.setValueAtTime(vol * 0.72, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    osc.connect(og).connect(this.drumGain);
    osc.start(t);
    osc.stop(t + 0.11);
  }

  private playHiHat(t: number, vol = 0.22) {
    if (!this.ctx || !this.drumGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(7800, t);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    src.connect(filter).connect(gain).connect(this.drumGain);
    src.start(t);
    src.stop(t + 0.05);
  }

  private playCrash(t: number, vol = 0.24) {
    if (!this.ctx || !this.drumGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(4200, t);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    src.connect(filter).connect(gain).connect(this.drumGain);
    if (this.reverbSend) gain.connect(this.reverbSend);
    src.start(t);
    src.stop(t + 0.44);
  }

  private playBass(freq: number, t: number, dur: number, vol = 0.42) {
    if (!this.ctx || !this.bassGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq, t);

    filter.type = "lowpass";
    filter.Q.setValueAtTime(3.2, t);
    filter.frequency.setValueAtTime(this.score.grit > 0.55 ? 680 : 370, t);
    filter.frequency.exponentialRampToValueAtTime(115, t + dur);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.007);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(filter).connect(gain).connect(this.bassGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private playPowerChord(rootFreq: number, t: number, dur: number, vol = 0.28) {
    if (!this.ctx || !this.guitarBus) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(980, t);
    filter.Q.setValueAtTime(0.8, t);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    filter.connect(gain).connect(this.guitarBus);
    for (const ratio of [1, 1.4983]) {
      const osc = this.ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(rootFreq * ratio, t);
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }
  }

  private playArp(freq: number, t: number, dur: number, vol: number, color: number) {
    if (!this.ctx || !this.arpGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq * 1.004, t);
    osc.frequency.exponentialRampToValueAtTime(freq, t + 0.018);

    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(1900 + color * 2300, t);
    lp.frequency.exponentialRampToValueAtTime(780, t + dur);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(lp).connect(gain).connect(this.arpGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private playLead(freq: number, t: number, dur: number, vol: number, grit: number) {
    if (!this.ctx || !this.leadGain) return;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const vib = this.ctx.createOscillator();
    const vibGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = grit >= 0.6 ? "sawtooth" : "triangle";
    osc2.type = grit >= 0.6 ? "triangle" : "sine";
    osc1.frequency.setValueAtTime(freq * 0.98, t);
    osc1.frequency.exponentialRampToValueAtTime(freq, t + 0.032);
    osc2.frequency.setValueAtTime(freq * 1.003, t);

    vib.type = "sine";
    vib.frequency.setValueAtTime(5.2, t);
    vibGain.gain.setValueAtTime(0.1, t);
    vibGain.gain.linearRampToValueAtTime(freq * 0.008, t + Math.min(0.18, dur * 0.58));
    vib.connect(vibGain);
    vibGain.connect(osc1.frequency);
    vibGain.connect(osc2.frequency);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1800 + grit * 1100, t);
    filter.Q.setValueAtTime(0.65, t);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.026);
    gain.gain.linearRampToValueAtTime(vol * 0.73, t + dur * 0.56);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain).connect(this.leadGain);

    osc1.start(t);
    osc2.start(t);
    vib.start(t);
    osc1.stop(t + dur + 0.02);
    osc2.stop(t + dur + 0.02);
    vib.stop(t + dur + 0.02);
  }

  private playPad(chord: number[], t: number, dur: number, vol: number, color: number) {
    const audio = this.ctx;
    if (!audio || !this.padGain) return;
    const filter = audio.createBiquadFilter();
    const gain = audio.createGain();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(500 + color * 300, t);
    filter.frequency.linearRampToValueAtTime(710 + color * 1100, t + dur * 0.53);
    filter.frequency.linearRampToValueAtTime(560, t + dur);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(vol / chord.length, t + dur * 0.19);
    gain.gain.linearRampToValueAtTime(vol / chord.length * 0.72, t + dur * 0.72);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    filter.connect(gain).connect(this.padGain);
    chord.forEach((frequency, index) => {
      const osc = audio.createOscillator();
      osc.type = index % 2 === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(frequency, t);
      osc.detune.setValueAtTime(index % 2 === 0 ? 2.1 : -2.1, t);
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    });
  }
}

export const music = new MusicSynth();

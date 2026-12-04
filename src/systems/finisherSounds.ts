import type { AerialFinisher } from "./aerialFinishers";

export type FinisherId = AerialFinisher["id"];
export type FinisherSoundKind = "windup" | "hit" | "release" | "counter" | "chip";
export type FinisherSoundTiming = {
  windup: number;
  gather: number;
  plant: number;
  slow: number;
  accent: number;
};

export const FINISHER_SAMPLE_RATE = 24000;

type Layer = {
  level: number;
  attack?: number;
  delay?: number;
  pan?: number;
  panTo?: number;
};
type Tone = Layer & { harmonics?: number; bend?: number };
type Noise = Layer & { q?: number };
type Synth = {
  tone: (from: number, to: number, duration: number, options: Tone) => void;
  noise: (from: number, to: number, duration: number, options: Noise) => void;
};

function windup({ tone, noise }: Synth, id: FinisherId, { windup: length, gather, plant }: FinisherSoundTiming) {
  const l = length;
  switch (id) {
    case "silver-rail":
      tone(1250, 732, .035, { level: .22, harmonics: .31, pan: -.26 });
      tone(245, 1530, l * .98, { level: .28, attack: l * .65, harmonics: .18, pan: -.38, panTo: .13 });
      noise(970, 5650, l * (1 - gather), { level: .53, attack: l * .35, delay: l * gather, q: 1.4, pan: -.30, panTo: .44 });
      tone(1840, 1920, l * (1 - plant), { level: .19, delay: l * plant, attack: .005, pan: .30 });
      break;
    case "silver-crescents":
      tone(538, 720, l * .92, { level: .28, attack: l * .35, harmonics: .20, pan: -.52, panTo: -.06 });
      tone(841, 1100, l * (1 - gather), { level: .27, attack: .025, delay: l * gather, pan: .52, panTo: .06 });
      noise(2760, 4720, l * .58, { level: .27, attack: l * .16, q: 1.9, pan: -.50, panTo: .20 });
      noise(2960, 5150, l * (1 - plant), { level: .35, attack: .012, delay: l * plant, q: 1.9, pan: .38, panTo: 0 });
      break;
    case "forge-meteor":
      noise(3490, 630, l * .98, { level: .54, attack: l * .68, q: .75, pan: -.51, panTo: .06 });
      tone(371, 115, l * .99, { level: .43, attack: l * .48, harmonics: .53, bend: .68, pan: -.34, panTo: 0 });
      noise(840, 195, l * (1 - gather), { level: .61, attack: l * .29, delay: l * gather, q: 1.22, pan: -.21 });
      tone(225, 69, l * (1 - plant), { level: .24, delay: l * plant, attack: .017, harmonics: .35 });
      break;
    case "forge-eruption":
      tone(493, 332, .080, { level: .30, harmonics: .42, pan: -.48 });
      noise(1550, 4350, l * .58, { level: .50, attack: .030, q: 1.72, pan: -.46, panTo: -.26 });
      tone(706, 443, .074, { level: .26, delay: l * gather, harmonics: .47, pan: .44 });
      noise(1620, 5200, l * (1 - gather), { level: .54, attack: .033, q: 1.61, delay: l * gather, pan: .49, panTo: .28 });
      tone(110, 237, l * (1 - plant), { level: .33, attack: .039, harmonics: .42, delay: l * plant });
      break;
    case "blood-cross":
      noise(1450, 3610, l * .71, { level: .51, attack: .029, q: 1.86, pan: -.52, panTo: .22 });
      tone(372, 207, l * .89, { level: .28, attack: .040, harmonics: .61, bend: .35 });
      noise(4400, 720, l * (1 - gather), { level: .54, attack: .019, delay: l * gather, q: 2.39, pan: .55, panTo: -.35 });
      tone(1470, 660, l * (1 - plant), { level: .18, delay: l * plant, attack: .003, pan: -.12 });
      break;
    case "blood-collapse":
      noise(4510, 490, l * .95, { level: .56, attack: l * .57, q: 1.25, pan: -.46, panTo: 0 });
      noise(2130, 240, l * (1 - gather * .65), { level: .41, attack: l * .35, delay: l * gather * .65, q: 1.7, pan: .49, panTo: 0 });
      tone(290, 70, l * .99, { level: .53, attack: l * .57, harmonics: .24, bend: 1.4 });
      tone(405, 105, l * (.97 - plant), { level: .19, attack: .006, delay: l * plant, bend: .50 });
      break;
  }
}

function contact({ tone, noise }: Synth, id: FinisherId, { slow, accent }: FinisherSoundTiming) {
  const hit = slow > 0;
  const air = hit ? 1 : .68;
  // Audible on a small speaker as well as on headphones: the upper body starts above the sub.
  const body = (from: number, to: number, duration: number, level: number, delay = 0, pan = 0) => {
    if (hit) tone(from, to, duration + slow * .45, { level, harmonics: .38, attack: .003, delay, pan, bend: .65 });
  };
  switch (id) {
    case "silver-rail":
      noise(6050, 1240, .096, { level: .69 * air, attack: .002, pan: -.28, panTo: .56, q: 1.44 });
      body(216, 85, .12, .59);
      tone(1890, 1790, .17 + slow * .5, { level: .26 * air, harmonics: .18, pan: .22 });
      tone(2874, 2600, .101, { level: .16 * air, attack: .003, delay: .004, pan: -.20 });
      noise(4140, 2400, .12, { level: .24 * air, delay: accent, pan: .47, panTo: .16, q: 2.05 });
      break;
    case "silver-crescents":
      noise(3780, 1120, .15, { level: .47 * air, attack: .004, q: 1.32, pan: -.12 });
      body(189, 92, .15, .57);
      tone(675, 526, .22, { level: .32 * air, pan: -.46, panTo: -.16, harmonics: .21 });
      tone(1056, 1420, .25 + slow * .32, { level: .28 * air, attack: .012, delay: accent * .27, pan: .51, panTo: .14 });
      tone(1311, 1682, .19, { level: .23 * air, attack: .012, delay: accent, harmonics: .15, pan: .23 });
      break;
    case "forge-meteor":
      noise(2980, 340, .23 + slow * .33, { level: .74 * air, attack: .003, q: .73 });
      body(192, 47, .24, .81);
      if (hit) tone(108, 36, .36, { level: .39, attack: .006, harmonics: .17 });
      tone(321, 106, .17, { level: .27 * air, attack: .006, harmonics: .55 });
      noise(1910, 450, .16, { level: .34 * air, attack: .007, delay: accent, pan: -.26, panTo: .37, q: 1.5 });
      break;
    case "forge-eruption":
      body(218, 75, .145, .63, 0, -.33);
      noise(2640, 755, .19 + slow * .26, { level: .63 * air, attack: .004, pan: -.47, panTo: -.22, q: .93 });
      body(284, 97, .15, .65, accent, .33);
      noise(4100, 681, .21 + slow * .27, { level: .66 * air, delay: accent, attack: .004, pan: .48, panTo: .23, q: 1.07 });
      tone(604, 278, .14, { level: .26 * air, delay: accent, harmonics: .43, pan: .35 });
      break;
    case "blood-cross":
      noise(5280, 800, .101, { level: .73 * air, attack: .002, pan: -.47, panTo: .41, q: 1.35 });
      body(205, 79, .13, .45, 0, -.26);
      noise(3370, 562, .175 + slow * .25, { level: .62 * air, attack: .002, delay: accent, pan: .46, panTo: -.42, q: 1.53 });
      body(273, 78, .142, .57, accent, .24);
      tone(1150, 291, .18, { level: .22 * air, delay: accent, harmonics: .50, pan: -.25 });
      break;
    case "blood-collapse":
      body(181, 57, .18, .60);
      noise(2035, 222, .23 + slow * .25, { level: .56 * air, attack: .003, q: 1.2 });
      tone(333, 77, .22 + slow * .60, { level: .39 * air, harmonics: .34, attack: .018, bend: 1.43 });
      noise(875, 250, Math.max(.04, accent * .39), { level: .37 * air, attack: .064, delay: accent * .58, q: 1.79, pan: .34, panTo: 0 });
      body(163, 53, .13, .72, accent);
      if (hit) noise(2845, 590, .106, { level: .47, delay: accent, attack: .005, q: 1.2 });
      break;
  }
}

function counter({ tone, noise }: Synth, id: FinisherId, full: boolean) {
  const level = full ? 1 : 0.67;
  switch (id) {
    case "silver-rail":
      noise(5300, 650, 0.10, { level: 0.68 * level, pan: -0.35, panTo: 0.56, q: 1.58 });
      tone(220, 72, 0.22, { level: 0.60 * level, harmonics: 0.49 });
      tone(1880, 1080, 0.14, { level: 0.36 * level, pan: -0.26 });
      tone(2920, 2160, 0.21, { level: 0.26 * level, delay: 0.045, pan: 0.39 });
      break;
    case "silver-crescents":
      noise(3850, 1040, 0.12, { level: 0.61, q: 1.6 });
      tone(930, 660, 0.17, { level: 0.29, pan: -0.48, panTo: 0 });
      tone(1190, 660, 0.20, { level: 0.30, pan: 0.48, panTo: 0 });
      tone(380, 141, 0.22, { level: 0.61, delay: 0.027, harmonics: 0.43 });
      break;
    case "forge-meteor":
      noise(full ? 3830 : 1910, full ? 435 : 760, 0.31, { level: 0.55 * level, attack: full ? 0.004 : 0.059, q: 1.25 });
      tone(full ? 260 : 440, full ? 62 : 178, 0.27, { level: 0.71 * level, harmonics: 0.57 });
      noise(4800, 2140, 0.19, { level: 0.33 * level, delay: 0.094, attack: 0.045, pan: -0.22, panTo: 0.32 });
      break;
    case "forge-eruption":
      tone(250, 85, 0.23, { level: 0.70, harmonics: 0.50, pan: -0.32 });
      noise(3100, 710, 0.19, { level: 0.61, pan: -0.51, panTo: -0.20 });
      tone(340, 90, 0.22, { level: 0.62, harmonics: 0.60, delay: 0.052, pan: 0.35 });
      noise(4300, 590, 0.21, { level: 0.55, delay: 0.052, pan: 0.49, panTo: 0.20 });
      break;
    case "blood-cross":
      noise(4300, 430, 0.15, { level: 0.71 * level, pan: -0.40, panTo: 0.38, q: 1.4 });
      noise(2640, 310, 0.22, { level: 0.57 * level, delay: 0.047, pan: 0.40, panTo: -0.37, q: 1.3 });
      tone(208, 67, 0.28, { level: 0.67 * level, harmonics: 0.62, delay: 0.022 });
      break;
    case "blood-collapse":
      tone(274, 41, 0.36, { level: 0.76, harmonics: 0.37, bend: 1.6 });
      noise(2450, 200, 0.26, { level: 0.65, q: 1.04 });
      noise(1200, 350, 0.22, { level: 0.54, delay: 0.085, attack: 0.092, pan: 0.44, panTo: 0 });
      tone(163, 54, 0.20, { level: 0.47, harmonics: 0.38, delay: 0.257 });
      break;
  }
}

export function renderFinisherSound(id: FinisherId, kind: FinisherSoundKind, timing: FinisherSoundTiming) {
  const rate = FINISHER_SAMPLE_RATE;
  const length = kind === "windup" ? timing.windup : Math.max(.49, timing.accent + .15 + timing.slow * .45);
  const frameCount = Math.ceil(rate * length);
  const left = new Float32Array(frameCount), right = new Float32Array(frameCount);
  let seed = 743127 ^ id.charCodeAt(id.length - 1);
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };

  function mix(duration: number, layer: Layer, sample: (t: number, i: number) => number) {
    const start = Math.round(rate * (layer.delay ?? 0));
    const count = Math.min(frameCount - start, Math.ceil(rate * duration));
    const attack = Math.min(duration * .89, layer.attack ?? .006);
    for (let i = 0; i < count; i++) {
      const time = i / rate, t = time / duration;
      const envelope = time < attack ? Math.sin(time / attack * Math.PI / 2)
        : Math.exp(-5.0 * (time - attack) / (duration - attack));
      const pan = (layer.pan ?? 0) + ((layer.panTo ?? layer.pan ?? 0) - (layer.pan ?? 0)) * t;
      const value = sample(t, i) * envelope * layer.level;
      left[start + i] += value * (.71 - pan * .39);
      right[start + i] += value * (.71 + pan * .39);
    }
  }

  const synth: Synth = {
    tone(from, to, duration, options) {
      let phase = 0;
      const harmonics = options.harmonics ?? 0;
      const bend = options.bend ?? 1;
      mix(duration, options, (t) => {
        phase += 2 * Math.PI / rate * (to + (from - to) * (1 - t) ** bend);
        return Math.sin(phase) + harmonics * (.62 * Math.sin(phase * 2.004) + .38 * Math.sin(phase * 3.017));
      });
    },
    noise(from, to, duration, options) {
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0 = 0, a1 = 0, a2 = 0;
      const ratio = to / from;
      const q = options.q ?? 1;
      mix(duration, options, (t, i) => {
        if (i % 16 === 0) {
          const angle = 2 * Math.PI / rate * from * ratio ** t;
          const alpha = Math.sin(angle) / (2 * q);
          b0 = alpha / (1 + alpha);
          a1 = -2 * Math.cos(angle) / (1 + alpha);
          a2 = (1 - alpha) / (1 + alpha);
        }
        const input = random();
        const output = b0 * (input - x2) - a1 * y1 - a2 * y2;
        x2 = x1; x1 = input; y2 = y1; y1 = output;
        return output * 2.1;
      });
    },
  };

  if (kind === "windup") windup(synth, id, timing);
  else if (kind === "counter" || kind === "chip") counter(synth, id, kind === "counter");
  else contact(synth, id, timing);
  const edge = Math.round(rate * .009);
  for (let i = 0; i < frameCount; i++) {
    const fade = Math.min(1, (frameCount - i - 1) / edge);
    left[i] = Math.tanh(left[i] * 1.45) * fade * .94;
    right[i] = Math.tanh(right[i] * 1.45) * fade * .94;
  }
  return { left, right };
}

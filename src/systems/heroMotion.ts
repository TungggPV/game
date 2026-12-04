export type HeroMotionState = "free" | "attack" | "cast" | "setUltimate" | "dash" | "hurt" | "sweep" | "down";

export const unit = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => value * value * (3 - 2 * value);

export function dashSpeedAt(progress: number) {
  const release = smooth(unit((progress - 0.38) / 0.62));
  return 1.10 - release * 0.66;
}

export function dashTravelBetween(from: number, to: number) {
  const integral = (t: number) => {
    const tail = unit((t - 0.38) / 0.62);
    return 1.1 * unit(t) - 0.66 * 0.62 * tail ** 3 * (1 - tail / 2);
  };
  return integral(to) - integral(from);
}

/** Analytic spring, stable at uneven frame rates and under short hitstop. */
export function settleScale(value: number, velocity: number, dt: number) {
  const stiffness = 21;
  const displacement = value - 1;
  const change = velocity + stiffness * displacement;
  const decay = Math.exp(-stiffness * dt);
  return {
    value: 1 + (displacement + change * dt) * decay,
    velocity: (velocity - stiffness * change * dt) * decay,
  };
}

export function actionFrame(time: number, length: number, release: number, count: number, contact: number, hold: number) {
  if (count <= 1) return 1;
  if (time < release) {
    return 1 + Math.min(contact - 2, Math.floor(unit(time / release) * (contact - 1)));
  }
  const recoveryStart = release + hold;
  if (time < recoveryStart || contact === count) return contact;
  const fraction = unit((time - recoveryStart) / Math.max(0.001, length - recoveryStart));
  return contact + 1 + Math.min(count - contact - 1, Math.floor(fraction * (count - contact)));
}

export function jumpFrame(count: number, airTime: number, vy: number, height: number, grounded: boolean) {
  if (grounded) return count;
  if (airTime < 0.046) return 1;
  const ascent = vy < -180 ? 0.16 + 0.30 * unit((vy + 970) / 790) : 0;
  const apex = vy >= -180 && vy <= 155 ? 0.47 + 0.17 * unit((vy + 180) / 335) : 0;
  const descent = vy > 155 ? 0.66 + 0.29 * unit((vy - 155) / 730) : 0;
  const phase = height < 45 && vy > 0 ? Math.max(0.88, descent) : ascent + apex + descent;
  return Math.min(count, 1 + Math.floor(phase * count));
}

type MotionInput = {
  state: HeroMotionState;
  time: number;
  length: number;
  releaseAt: number;
  combo: number;
  finisher: boolean;
  facing: number;
  run: number;
  vxFraction: number;
  vy: number;
  grounded: boolean;
  launch: number;
  landing: number;
  rigged: boolean;
  ultimate: boolean;
};

export function readHeroMotion(input: MotionInput) {
  const { state, time, length, releaseAt, combo, finisher, facing, run, vxFraction, vy, grounded, launch, landing, rigged, ultimate } = input;
  const attack = state === "attack";
  const cast = state === "cast" || state === "setUltimate";
  const acting = attack || cast;
  const charging = acting && time < releaseAt;
  const age = Math.max(0, time - releaseAt);
  const anticipation = charging ? smooth(unit(time / Math.max(0.001, releaseAt))) : 0;
  const impact = acting && !charging ? Math.exp(-age * (attack ? (finisher ? 11 : 15) : 9)) : 0;
  const dash = state === "dash" ? 0.43 + dashSpeedAt(time / Math.max(0.01, length)) * 0.52
    : state === "sweep" ? 0.48 + Math.min(0.4, Math.abs(vxFraction) * 0.35) : 0;
  const hurt = state === "hurt" ? 1 - smooth(unit(time / Math.max(0.1, length))) : 0;
  const collapse = state === "down" ? smooth(unit(time / 0.32)) : 0;
  const ascension = grounded ? 0 : unit(-vy / 950);
  const fall = grounded ? 0 : unit(vy / 900);
  const apex = grounded ? 0 : 1 - unit(Math.abs(vy) / 530);
  const strikeDirection = combo % 2 === 0 ? -1 : 1;
  const intensity = rigged ? 1 : 0.65;

  const lean = vxFraction * run * 0.067 + (fall - ascension) * 0.045 * facing
    + (attack ? (-anticipation * 0.11 + impact * (finisher ? 0.20 : 0.13)) * facing * intensity : 0)
    + (cast ? (-anticipation * 0.08 - impact * (ultimate ? 0.12 : 0.08)) * facing * intensity : 0)
    + (dash * 0.23 - hurt * 0.19 - collapse * 0.66) * facing * intensity;
  const offset = (attack ? (impact * (finisher ? 12 : 8) - anticipation * 6) * facing * intensity : 0)
    + (cast ? -impact * (ultimate ? 8 : 4) * facing * intensity : 0)
    - hurt * 5 * facing;
  const width = 1 + (attack ? anticipation * 0.02 + impact * 0.075 : 0) + dash * 0.08
    + landing * 0.055 + collapse * 0.095 - launch * 0.035;
  const height = 1 - landing * 0.085 - collapse * 0.27 + launch * 0.058
    - (attack ? anticipation * 0.043 + impact * 0.024 : 0)
    + (cast ? anticipation * 0.028 - impact * 0.031 : 0);

  return { run, anticipation, impact, dash, launch, landing, ascension, apex, fall, hurt, collapse, strikeDirection, attack, cast, ultimate, lean, offset, width, height };
}

export type HeroMotion = ReturnType<typeof readHeroMotion>;

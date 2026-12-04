import { unit, type HeroMotion } from "./heroMotion";

export type LocomotionStyle = "blade" | "furnace" | "shadow";

type LocomotionProfile = {
  style: LocomotionStyle;
  stride: number;
  stance: number;
  lift: number;
  bounce: number;
  crouch: number;
  carry: number;
  push: number;
  tuck: number;
  split: number;
  landing: number;
  pivotTime: number;
  pivotDip: number;
  turnRate: number;
  dashLean: number;
  dashDip: number;
  dashReach: number;
  dashCarry: number;
  dashRelease: number;
  trail: { offset: number; spacing: number; life: number; alpha: number };
};

const PROFILES: Record<string, LocomotionProfile> = {
  nova_blade: {
    style: "blade", stride: 1.36, stance: 0.53, lift: 0.19, bounce: 0.024, crouch: 0.036,
    carry: -0.30, push: 1.18, tuck: 0.23, split: 0.28, landing: 0.075,
    pivotTime: 0.16, pivotDip: 0.061, turnRate: 37,
    dashLean: 0.23, dashDip: 0.115, dashReach: 0.20, dashCarry: -0.57, dashRelease: 0.12,
    trail: { offset: 57, spacing: 31, life: 0.145, alpha: 0.30 },
  },
  crimson_flare: {
    style: "furnace", stride: 1.52, stance: 0.66, lift: 0.14, bounce: 0.049, crouch: 0.053,
    carry: 0.15, push: 0.61, tuck: 0.32, split: 0.11, landing: 0.16,
    pivotTime: 0.25, pivotDip: 0.125, turnRate: 25,
    dashLean: 0.30, dashDip: 0.21, dashReach: 0.25, dashCarry: 0.24, dashRelease: 0.165,
    trail: { offset: 47, spacing: 42, life: 0.16, alpha: 0.26 },
  },
  void_reaper: {
    style: "shadow", stride: 1.23, stance: 0.47, lift: 0.22, bounce: 0.014, crouch: 0.041,
    carry: 0.35, push: 0.93, tuck: 0.18, split: 0.38, landing: 0.09,
    pivotTime: 0.20, pivotDip: 0.078, turnRate: 31,
    dashLean: 0.16, dashDip: 0.17, dashReach: 0.33, dashCarry: 0.62, dashRelease: 0.19,
    trail: { offset: 79, spacing: 22, life: 0.23, alpha: 0.43 },
  },
};

export const heroLocomotion = (heroId: string): LocomotionProfile | undefined => PROFILES[heroId];

const smooth = (value: number) => value * value * (3 - 2 * value);
const cycle = (value: number) => value - Math.floor(value);

// Plant, push off, swing through and plant again. Distance advances phase so boots rest against a wall.
function step(phase: number, stance: number) {
  if (phase < stance) return { x: 1 - 2 * (phase / stance), y: 0 };
  const swing = (phase - stance) / (1 - stance);
  return { x: smooth(swing) * 2 - 1, y: Math.sin(swing * Math.PI) ** 1.25 };
}

export function readLocomotion(
  profile: LocomotionProfile,
  motion: HeroMotion,
  stride: number,
  dashTime: number | undefined,
  releaseAge: number,
  pivotTime: number,
  pivotPower: number,
) {
  const { style, stance, lift, bounce, crouch, carry, push, tuck, split, pivotDip, dashLean, dashDip, dashReach, dashCarry } = profile;
  const gait = Math.sin(stride * Math.PI * 2);
  const compression = 0.5 + 0.5 * Math.cos((stride - 0.062) * Math.PI * 4);
  const leading = step(stride, stance);
  const trailing = step(cycle(stride + 0.5), stance);
  const pivot = Math.sin(Math.PI * unit(pivotTime) ** 0.58) * pivotPower;
  const drive = dashTime === undefined ? 0 : smooth(unit(dashTime * 9)) * (1 - smooth(unit((dashTime - 0.36) / 0.64)) * 0.72);
  const brake = dashTime === undefined ? 0.72 * (1 - smooth(unit(releaseAge / profile.dashRelease)))
    : smooth(unit((dashTime - 0.53) / 0.47)) * 0.72;
  const kick = motion.launch * push;
  const folding = (motion.ascension * 0.61 + motion.apex * 0.94) * (1 - motion.launch * 0.65);
  const extension = kick * 0.44 + folding * split + motion.fall * split * 0.43;
  const landing = motion.landing;
  const run = motion.run * (1 - brake * 0.86) * (1 - pivot * 0.46);
  const strideLean = gait * run * (style === "furnace" ? 0.064 : 0.038);

  return {
    stance, strideLean,
    pivot,
    lean: run * (crouch + 0.037) + drive * dashLean - brake * 0.18 - pivot * 0.13 + kick * 0.05,
    lift: (1 - compression) * run * bounce + kick * 0.034 + folding * 0.013,
    bodyDip: run * (crouch + compression * bounce) + pivot * pivotDip + drive * dashDip + brake * dashDip * 0.38 + landing * profile.landing,
    leadX: leading.x * run + (extension * 0.83 + drive * dashReach + brake * 0.20 + pivot * 0.15) * 1.5,
    rearX: trailing.x * run - (extension + drive * dashReach + brake * 0.13 + pivot * 0.18) * 1.5,
    leadY: leading.y * run * lift + folding * tuck * (style === "shadow" ? 0.47 : 1.12) + drive * dashDip * 0.5,
    rearY: trailing.y * run * lift + folding * tuck * (style === "shadow" ? 1.24 : 0.68) + drive * dashDip * 0.59,
    guard: gait * run * (style === "furnace" ? 0.17 : 0.085) + folding * tuck * 0.43 - brake * 0.075,
    weapon: carry * (run * (0.82 + 0.24 * gait) + folding * 0.68 - kick * 0.35) + dashCarry * (drive + brake * 0.35) + pivot * carry * 1.36,
    cloth: (run * 0.075 + drive * 0.22 + brake * 0.078 + pivot * 0.13 + motion.fall * 0.11) * (style === "shadow" ? 1.42 : 0.65),
  };
}

export type LocomotionPose = ReturnType<typeof readLocomotion>;

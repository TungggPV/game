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
  tuck: number;
  split: number;
  pivotTime: number;
  pivotDip: number;
  dashLean: number;
  dashDip: number;
  dashReach: number;
  dashCarry: number;
};

const PROFILES: Record<string, LocomotionProfile> = {
  nova_blade: {
    style: "blade", stride: 1.38, stance: 0.53, lift: 0.17, bounce: 0.025, crouch: 0.026,
    carry: -0.27, tuck: 0.16, split: 0.28, pivotTime: 0.15, pivotDip: 0.045,
    dashLean: 0.20, dashDip: 0.12, dashReach: 0.16, dashCarry: -0.49,
  },
  crimson_flare: {
    style: "furnace", stride: 1.58, stance: 0.65, lift: 0.12, bounce: 0.058, crouch: 0.064,
    carry: 0.08, tuck: 0.26, split: 0.11, pivotTime: 0.24, pivotDip: 0.10,
    dashLean: 0.25, dashDip: 0.19, dashReach: 0.21, dashCarry: 0.19,
  },
  void_reaper: {
    style: "shadow", stride: 1.17, stance: 0.45, lift: 0.21, bounce: 0.019, crouch: 0.043,
    carry: 0.38, tuck: 0.11, split: 0.35, pivotTime: 0.19, pivotDip: 0.062,
    dashLean: 0.14, dashDip: 0.16, dashReach: 0.27, dashCarry: 0.60,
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
  dashTime: number,
  pivotTime: number,
  pivotPower: number,
) {
  const { style, stance, lift, bounce, crouch, carry, tuck, split, pivotDip, dashLean, dashDip, dashReach, dashCarry } = profile;
  const gait = Math.sin(stride * Math.PI * 2);
  const contacts = Math.cos(stride * Math.PI * 4) ** 2;
  const leading = step(stride, stance);
  const trailing = step(cycle(stride + 0.5), stance);
  const pivot = Math.sin(Math.PI * unit(pivotTime) ** 0.64) * pivotPower;
  const dash = smooth(unit(dashTime * 7)) * (1 - smooth(unit((dashTime - 0.45) / 0.55)));
  const brake = Math.sin(Math.PI * unit((dashTime - 0.41) / 0.59));
  const pulse = dash + 0.44 * brake;
  const air = motion.ascension * 0.82 + motion.apex * 0.64;
  const stretch = air * split;
  const landing = motion.landing;
  const drive = contacts * motion.run;

  return {
    stance,
    pivot,
    strideLean: gait * motion.run * (style === "furnace" ? 0.05 : 0.027),
    lean: motion.run * crouch + pivot * 0.12 + pulse * dashLean,
    lift: drive * bounce,
    bodyDip: motion.run * crouch + drive * bounce * 0.49 + pivot * pivotDip + pulse * dashDip + landing * (crouch + 0.023),
    leadX: leading.x * motion.run + (stretch * 0.83 + pulse * dashReach + pivot * 0.057) * 1.5,
    rearX: trailing.x * motion.run - (stretch + pulse * dashReach + pivot * 0.085) * 1.5,
    leadY: leading.y * motion.run * lift + air * tuck * (style === "shadow" ? 0.46 : 1.12) + dash * dashDip * 0.35,
    rearY: trailing.y * motion.run * lift + air * tuck * (style === "shadow" ? 1.23 : 0.65) + pulse * dashDip * 0.41,
    guard: gait * motion.run * (style === "furnace" ? 0.12 : 0.064) + air * tuck * 0.27,
    weapon: carry * (motion.run * (0.78 + 0.16 * gait) + air * 0.62) + dashCarry * pulse + pivot * carry * 0.88,
    cloth: (motion.run * 0.06 + pulse * 0.21 + pivot * 0.09 + motion.fall * 0.08) * (style === "shadow" ? 1.45 : 0.7),
  };
}

export type LocomotionPose = ReturnType<typeof readLocomotion>;

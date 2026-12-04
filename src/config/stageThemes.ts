export const STAGE_THEMES = ["city", "lab", "lava", "orbit", "void"] as const;
export type StageThemeId = (typeof STAGE_THEMES)[number];

export type ArenaThemeId = StageThemeId | "dojo" | "rift" | "forge" | "echo";

type ArenaLook = {
  edge: string;
  metal: string;
  light: string;
  line: string;
  glow: string;
  haze: string;
  particle: number;
  reflection: number;
};

export const ARENA_LOOKS: Record<ArenaThemeId, ArenaLook> = {
  city: { edge: "#091621", metal: "#304859", light: "#8af7f3", line: "#186776", glow: "rgba(42, 182, 203, .16)", haze: "rgba(10, 35, 54, .74)", particle: 0x91dce7, reflection: 0.16 },
  lab: { edge: "#091b1d", metal: "#355552", light: "#93ffd9", line: "#2a776b", glow: "rgba(67, 202, 162, .15)", haze: "rgba(8, 39, 37, .79)", particle: 0x8af2c7, reflection: 0.12 },
  lava: { edge: "#211414", metal: "#624138", light: "#ffc07d", line: "#965137", glow: "rgba(245, 100, 33, .22)", haze: "rgba(58, 24, 23, .76)", particle: 0xff9e58, reflection: 0.06 },
  orbit: { edge: "#10182d", metal: "#3c5074", light: "#b2c6ff", line: "#4a639c", glow: "rgba(104, 127, 238, .18)", haze: "rgba(18, 23, 58, .64)", particle: 0xa8b5ed, reflection: 0.1 },
  void: { edge: "#191127", metal: "#514060", light: "#edbcff", line: "#80549c", glow: "rgba(180, 95, 220, .19)", haze: "rgba(43, 15, 57, .73)", particle: 0xe4a9f2, reflection: 0.08 },
  rift: { edge: "#110e21", metal: "#403457", light: "#e9d2ff", line: "#874fb1", glow: "rgba(161, 99, 240, .24)", haze: "rgba(32, 16, 54, .63)", particle: 0xe5bcff, reflection: 0.12 },
  dojo: { edge: "#0b1824", metal: "#354e60", light: "#96f4fa", line: "#28697a", glow: "rgba(82, 177, 213, .16)", haze: "rgba(11, 32, 47, .74)", particle: 0x95d8e8, reflection: 0.11 },
  forge: { edge: "#111d24", metal: "#455760", light: "#ffd69f", line: "#a36540", glow: "rgba(238, 140, 61, .20)", haze: "rgba(19, 34, 41, .68)", particle: 0xffb768, reflection: 0.17 },
  echo: { edge: "#091518", metal: "#325254", light: "#b4fff2", line: "#527c78", glow: "rgba(97, 237, 211, .18)", haze: "rgba(8, 28, 32, .65)", particle: 0x83e5d6, reflection: 0.19 },
};

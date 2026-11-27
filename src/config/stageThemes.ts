export const STAGE_THEMES = ["city", "lab", "lava", "orbit", "void"] as const;
export type StageThemeId = (typeof STAGE_THEMES)[number];

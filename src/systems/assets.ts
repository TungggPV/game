import Phaser from "phaser";
import atlasMapJson from "../config/atlasMap.json";
import manifestJson from "../config/sprites.json";

export type SpriteEntry = { file: string; w?: number; h?: number; ax?: number };
export const MANIFEST = manifestJson as Record<string, SpriteEntry>;

type AtlasRef = { atlas: string; frame: string };
export const ATLAS_MAP = atlasMapJson as Record<string, AtlasRef>;
export const ATLAS_NAMES = Array.from(new Set(Object.values(ATLAS_MAP).map((v) => v.atlas))).sort();

export const spriteUrl = (key: string) => `/assets/game/${MANIFEST[key].file}`;

/** Resolve any sprite key into (textureKey, frameName) across packed WebGL atlases & standalone textures. */
export const texRef = (key: string): [string, string | undefined] => {
  const ref = ATLAS_MAP[key];
  return ref ? [ref.atlas, ref.frame] : [key, undefined];
};

/** Safe existence check that supports both standalone textures and packed atlas frames. */
export const hasTex = (scene: Phaser.Scene, key: string): boolean => {
  const ref = ATLAS_MAP[key];
  if (ref) {
    return scene.textures.exists(ref.atlas) && scene.textures.get(ref.atlas).has(ref.frame);
  }
  return scene.textures.exists(key);
};

const textureUrls = new Map<string, string>();

/** Share atlas art with the HTML interface without loading a second image bundle. */
export function textureDataUrl(scene: Phaser.Scene, key: string): string {
  const cached = textureUrls.get(key);
  if (cached) return cached;
  if (!hasTex(scene, key)) return "";
  const [texture, frameName] = texRef(key);
  const frame = scene.textures.getFrame(texture, frameName);
  if (!frame?.cutWidth || !frame.cutHeight || !frame.source.image) return "";
  const canvas = document.createElement("canvas");
  canvas.width = frame.cutWidth;
  canvas.height = frame.cutHeight;
  const context = canvas.getContext("2d");
  if (!context) return "";
  context.drawImage(frame.source.image as CanvasImageSource, frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight,
    0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL("image/png");
  textureUrls.set(key, url);
  return url;
}

/** Set an Image texture/frame only if changed, minimizing WebGL state churn. */
export const setTex = (img: Phaser.GameObjects.Image, key: string) => {
  const [t, f] = texRef(key);
  if (img.texture.key !== t || (f !== undefined && img.frame.name !== f)) {
    img.setTexture(t, f);
  }
  return img;
};

/** Spawn a Phaser Image resolving atlas frames transparently. */
export const addImg = (scene: Phaser.Scene, x: number, y: number, key: string) => {
  const [t, f] = texRef(key);
  return scene.add.image(x, y, t, f);
};

export type HeroPose =
  | "idle"
  | "idle_1"
  | "idle_2"
  | "idle_3"
  | "idle_4"
  | "idle_5"
  | "idle_6"
  | "idle_7"
  | "idle_8"
  | "walk_1"
  | "walk_2"
  | "walk_3"
  | "walk_4"
  | "walk_5"
  | "walk_6"
  | "walk_7"
  | "walk_8"
  | "walk_9"
  | "walk_10"
  | "walk_11"
  | "walk_12"
  | "walk_13"
  | "walk_14"
  | "walk_15"
  | "walk_16"
  | "walk_17"
  | "walk_18"
  | "walk_19"
  | "walk_20"
  | "walk_21"
  | "walk_22"
  | "walk_23"
  | "walk_24"
  | "idle_9"
  | "idle_10"
  | "idle_11"
  | "idle_12"
  | "idle_13"
  | "idle_14"
  | "idle_15"
  | "idle_16"
  | "jump"
  | "jump_1"
  | "jump_2"
  | "jump_3"
  | "jump_4"
  | "jump_5"
  | "jump_6"
  | "jump_7"
  | "jump_8"
  | "jump_rise"
  | "jump_apex"
  | "jump_fall"
  | "attack_slash"
  | "attack_slash_1"
  | "attack_slash_2"
  | "attack_slash_3"
  | "attack_c1_1"
  | "attack_c1_2"
  | "attack_c1_3"
  | "attack_c1_4"
  | "attack_c1_5"
  | "attack_c1_6"
  | "attack_c2_1"
  | "attack_c2_2"
  | "attack_c2_3"
  | "attack_c2_4"
  | "attack_c2_5"
  | "attack_c2_6"
  | "attack_c3_1"
  | "attack_c3_2"
  | "attack_c3_3"
  | "attack_c3_4"
  | "attack_c3_5"
  | "attack_c3_6"
  | "attack_blast"
  | "attack_blast_1"
  | "attack_blast_2"
  | "attack_blast_3"
  | "attack_blast_4"
  | "attack_blast_5"
  | "attack_blast_6"
  | "attack_blast_7"
  | "attack_blast_8"
  | "cast_ult_1"
  | "cast_ult_2"
  | "cast_ult_3"
  | "cast_ult_4"
  | "cast_ult_5"
  | "cast_ult_6"
  | "cast_ult_7"
  | "cast_ult_8"
  | "dash"
  | "dash_1"
  | "dash_2"
  | "dash_3"
  | "dash_4"
  | "dash_5"
  | "dash_6"
  | "hit_reaction"
  | "hit_reaction_1"
  | "hit_reaction_2"
  | "hit_reaction_3"
  | "hit_reaction_4";

export const heroKey = (heroId: string, pose: HeroPose, skinId?: string) => {
  if (skinId === "legendary") return `${heroId}_skin_${pose}`;
  if (skinId && skinId !== "default" && pose === "idle") return `${heroId}_${skinId}_idle`;
  return `${heroId}_${pose}`;
};

export const heroArtKey = (heroId: string, skinId?: string) => {
  if (skinId === "legendary") return `${heroId}_skin_art`;
  return skinId && skinId !== "default" ? heroKey(heroId, "idle", skinId) : `${heroId}_art`;
};

/** Horizontal foot anchor (0..1) so poses of different widths stand on the same spot. */
export const anchorX = (key: string) => MANIFEST[key]?.ax ?? 0.5;

/** All gameplay pose sprites are oriented facing right (+1). */
export const artFacesLeft = (_key: string) => false;

export const textureHeight = (key: string) => MANIFEST[key]?.h ?? 100;

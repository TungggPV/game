import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";

const UNUSED_DIST_DIRS = [
  "game",
  "skills",
  "sheets",
  "detail",
  "volt_sentinel",
  "emerald_phantom",
  "processed",
  "crimson_flare",
  "enemies",
  "backgrounds",
  "ui",
  "effects",
  "props",
  "tiles",
];

const UNUSED_HERO_SUBDIRS = ["dynamic", "sprites", "turnaround"];
const UNUSED_LOOSE_FILES = [
  "asset-manifest.json",
  "README_CUT_ASSETS.md",
  "items/health_pickup.png",
  "items/keycard.png",
  "items/treasure_chest.png",
];

function pruneUnusedPublicAssets(): Plugin {
  return {
    name: "prune-unused-public-assets",
    apply: "build",
    closeBundle() {
      const distAssets = path.resolve(__dirname, "dist", "assets");
      if (!fs.existsSync(distAssets)) return;

      for (const dir of UNUSED_DIST_DIRS) {
        fs.rmSync(path.join(distAssets, dir), { recursive: true, force: true });
      }
      for (const sub of UNUSED_HERO_SUBDIRS) {
        fs.rmSync(path.join(distAssets, "hero", sub), { recursive: true, force: true });
      }
      for (const file of UNUSED_LOOSE_FILES) {
        fs.rmSync(path.join(distAssets, file), { force: true });
      }
    },
  };
}

export default defineConfig({
  plugins: [pruneUnusedPublicAssets()],
});

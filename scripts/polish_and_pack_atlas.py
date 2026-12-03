"""Clean residual pockets/limb tears in game sprites, polish crispness, and pack WebGL 2048x2048 texture atlases.

Outputs:
  public/assets/atlases/game_atlas_0.webp .. game_atlas_N.webp
  public/assets/atlases/game_atlas_0.json .. game_atlas_N.json  (Phaser 3 JSON Hash)
  src/config/atlasMap.json  (spriteKey -> { "atlas": "game_atlas_N", "frame": "<filename>" })
"""

from __future__ import annotations

import hashlib
import json
import math
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
GAME_DIR = ROOT / "public" / "assets" / "game"
ATLAS_DIR = ROOT / "public" / "assets" / "atlases"
SPRITES_JSON = ROOT / "src" / "config" / "sprites.json"
ATLAS_MAP_JSON = ROOT / "src" / "config" / "atlasMap.json"

ATLAS_SIZE = 2048
PAD = 2  # 2px transparent padding around every sprite to prevent linear-filter bleed


def scrub_grey_pockets(arr: np.ndarray) -> None:
    """Remove enclosed neutral sheet-grey islands (e.g., arm-torso gaps on enemy frames)."""
    h, w = arr.shape[:2]
    if h < 48 or w < 48:
        return
    alpha = arr[..., 3]
    rgb = arr[..., :3].astype(np.float32)
    sat = rgb.max(axis=2) - rgb.min(axis=2)
    lum = rgb.mean(axis=2)

    cand = (alpha > 190) & (sat <= 15.0) & (lum >= 155.0) & (lum <= 242.0)
    if not np.any(cand):
        return

    vis = np.zeros((h, w), dtype=bool)
    for y in range(h):
        for x in np.nonzero(cand[y] & ~vis[y])[0]:
            if vis[y, x]:
                continue
            comp: list[tuple[int, int]] = []
            q = deque([(y, x)])
            vis[y, x] = True
            touches_border = False
            while q:
                cy, cx = q.popleft()
                comp.append((cy, cx))
                if cy == 0 or cy == h - 1 or cx == 0 or cx == w - 1:
                    touches_border = True
                for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                    if 0 <= ny < h and 0 <= nx < w and not vis[ny, nx] and cand[ny, nx]:
                        vis[ny, nx] = True
                        q.append((ny, nx))
            if touches_border or len(comp) < 24 or len(comp) > int(h * w * 0.16):
                continue
            ys = [p[0] for p in comp]
            xs = [p[1] for p in comp]
            mean_sat = float(sat[ys, xs].mean())
            std_lum = float(lum[ys, xs].std())
            # Pure sheet grey is very flat (low sat & low std)
            if mean_sat <= 9.5 and std_lum <= 9.5:
                arr[ys, xs, 3] = 0


def heal_narrow_limb_slits(arr: np.ndarray) -> None:
    """Close narrow (1..6px) accidental vertical transparent slits inside upper-body/thigh armor."""
    h, w = arr.shape[:2]
    if h < 48 or w < 48:
        return
    alpha = arr[..., 3]
    y_limit = int(h * 0.78)  # Never bridge true floor gap between boots at the very bottom
    opaque = alpha >= 190
    trans = alpha < 40

    to_fill: list[tuple[int, int, np.ndarray]] = []
    for y in range(2, y_limit):
        # Scan each transparent run in row y
        x = 1
        while x < w - 1:
            if not trans[y, x]:
                x += 1
                continue
            x0 = x
            while x < w - 1 and trans[y, x]:
                x += 1
            x1 = x - 1
            run_w = x1 - x0 + 1
            if 1 <= run_w <= 6 and opaque[y, x0 - 1] and opaque[y, x1 + 1]:
                # Check vertical seal above or below so genuine open neck/underarm holes aren't filled
                col_mid = (x0 + x1) // 2
                has_top = any(opaque[yy, col_mid] for yy in range(max(0, y - 5), y))
                has_bot = any(opaque[yy, col_mid] for yy in range(y + 1, min(h, y + 6)))
                if has_top and has_bot:
                    left_col = arr[y, x0 - 1].astype(np.float32)
                    right_col = arr[y, x1 + 1].astype(np.float32)
                    for fx in range(x0, x1 + 1):
                        t = (fx - (x0 - 1)) / float(run_w + 1)
                        c = np.clip(left_col * (1.0 - t) + right_col * t, 0, 255).astype(np.uint8)
                        c[3] = 255
                        to_fill.append((y, fx, c))
    for fy, fx, col in to_fill:
        arr[fy, fx] = col


def polish_fx_sprite(im: Image.Image, key: str) -> Image.Image:
    """Strip muddy AI sheet-grey rectangular halos from fx_* frames so ADD blending stays razor clean."""
    arr = np.array(im, dtype=np.float32)
    h, w = arr.shape[:2]
    if h < 16 or w < 16:
        return im

    rgb = arr[..., :3] / 255.0
    a = arr[..., 3] / 255.0
    max_c = rgb.max(axis=2)
    min_c = rgb.min(axis=2)
    sat = max_c - min_c

    # Normal-blend solid props (earth spire, ice monolith): flood-remove low-sat light-grey border haze
    if key.startswith(("fx_earth_spire", "fx_ice_monolith")):
        haze = (a > 0.02) & (sat < 0.16) & (min_c > 0.48) & (max_c < 0.94)
        vis = np.zeros((h, w), dtype=bool)
        q: deque[tuple[int, int]] = deque()
        for x in range(w):
            for y in (0, h - 1):
                if haze[y, x] and not vis[y, x]:
                    vis[y, x] = True
                    q.append((y, x))
        for y in range(h):
            for x in (0, w - 1):
                if haze[y, x] and not vis[y, x]:
                    vis[y, x] = True
                    q.append((y, x))
        while q:
            cy, cx = q.popleft()
            a[cy, cx] = 0.0
            for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                if 0 <= ny < h and 0 <= nx < w and not vis[ny, nx] and haze[ny, nx]:
                    vis[ny, nx] = True
                    q.append((ny, nx))
        arr[..., 3] = np.clip(a * 255.0, 0, 255)
        return Image.fromarray(arr.astype(np.uint8), "RGBA")

    # Soft rectangular edge vignette so no FX frame ever shows a hard box edge under ADD blend
    yy = np.linspace(-1.0, 1.0, h, dtype=np.float32)[:, None]
    xx = np.linspace(-1.0, 1.0, w, dtype=np.float32)[None, :]
    box_dist = np.maximum(np.abs(xx), np.abs(yy))
    edge_fade = np.clip((1.0 - box_dist) / 0.14, 0.0, 1.0)

    p98_sat = float(np.percentile(sat[a > 0.08], 98)) if np.any(a > 0.08) else 0.0
    if p98_sat < 0.16:
        # Monochrome white tint-mask FX (fx_slash_anim, fx_blast_anim, fx_hit, fx_ground_crack)
        lum = rgb.mean(axis=2)
        clean_a = a * (np.clip((lum - 0.56) / 0.38, 0.0, 1.0) ** 1.55) * edge_fade
        arr[..., :3] = 255.0
        arr[..., 3] = np.clip(clean_a * 255.0, 0, 255)
    else:
        # Colored elemental FX: preserve vivid saturated energy & blazing hot core, strip dull grey smoke box
        vivid = np.clip((sat - 0.05) / 0.22, 0.0, 1.0)
        hot_core = np.clip((min_c - 0.65) / 0.22, 0.0, 1.0) * np.clip((a - 0.55) / 0.35, 0.0, 1.0)
        energy_mask = np.maximum(vivid, hot_core) ** 1.4
        clean_a = a * energy_mask * edge_fade
        boosted_rgb = np.clip((rgb - 0.05) * 1.12 + 0.03, 0.0, 1.0)
        arr[..., :3] = boosted_rgb * 255.0
        arr[..., 3] = np.clip(clean_a * 255.0, 0, 255)

    return Image.fromarray(arr.astype(np.uint8), "RGBA")


HERO_PREFIXES = (
    "nova_blade_",
    "crimson_flare_",
    "volt_sentinel_",
    "emerald_phantom_",
    "obsidian_warden_",
    "cryo_archon_",
    "void_reaper_",
)

ENEMY_LIGHTS = {
    "crawler": (0.20, 0.83, 0.87),
    "mutant": (0.99, 0.38, 0.23),
    "hunter": (0.29, 0.66, 1.0),
    "aegis": (1.0, 0.75, 0.31),
    "boss": (1.0, 0.34, 0.17),
    "bomber": (1.0, 0.53, 0.14),
    "sniper": (0.96, 0.40, 0.86),
    "drone": (0.40, 0.98, 0.57),
    "aegis_prime": (0.63, 0.84, 1.0),
    "archon_zero": (0.76, 0.37, 1.0),
}

ENEMY_VARIANTS = {
    "bomber": "crawler",
    "sniper": "hunter",
    "drone": "hunter",
    "aegis_prime": "aegis",
    "archon_zero": "boss",
}


def grade_armor(im: Image.Image, light: tuple[float, float, float] | None = None) -> Image.Image:
    """Preserve sprite geometry while relighting armor plates and energy channels."""
    rgba = np.asarray(im, dtype=np.float32) / 255.0
    rgb = rgba[..., :3]
    lum = rgb @ np.array((0.28, 0.58, 0.14), dtype=np.float32)
    alpha = rgba[..., 3]
    rim = np.maximum(0, alpha - np.pad(alpha[:-1, :], ((1, 0), (0, 0))))
    rim *= np.clip((0.83 - lum) * 1.5, 0.0, 1.0)
    if light is None:
        rgb = rgb * 1.035 + 0.025 * np.sin(lum[..., None] * np.pi) + 0.06 * rim[..., None]
    else:
        # Isolate the original blue enamel and cyan cores independently of the neutral metal.
        accent = np.clip((rgb[..., 2] - rgb[..., 0] - 0.08) * 2.6, 0.0, 1.0)[..., None]
        intensity = np.clip((rgb.max(axis=-1) - 0.13) / 0.87, 0.0, 1.0)[..., None]
        light_rgb = np.array(light, dtype=np.float32)
        alloy = (lum[..., None] ** 1.22) * np.array((0.70, 0.76, 0.84), dtype=np.float32)
        channel = intensity * light_rgb + intensity ** 5 * (1 - light_rgb) * 0.78
        rgb = alloy * (1 - accent) + channel * accent + rim[..., None] * light_rgb * 0.14
    rgba[..., :3] = np.clip(rgb, 0, 1)
    return Image.fromarray(np.round(rgba * 255.0).astype(np.uint8), "RGBA")


def polish_sprite(path: Path, key: str, is_actor: bool) -> Image.Image:
    im = Image.open(path).convert("RGBA")
    if key.startswith("fx_"):
        return im
    if key.startswith(HERO_PREFIXES):
        return im if "_icon_" in key else grade_armor(im)
    if is_actor:
        arr = np.array(im, dtype=np.uint8)
        scrub_grey_pockets(arr)
        heal_narrow_limb_slits(arr)
        # Edge-preserving subtle crisp sharpen on opaque interior RGB only
        clean = Image.fromarray(arr, "RGBA")
        rgb = clean.convert("RGB").filter(ImageFilter.UnsharpMask(radius=0.8, percent=55, threshold=4))
        rgb_arr = np.array(rgb, dtype=np.uint8)
        mask = arr[..., 3] >= 200
        arr[mask, :3] = rgb_arr[mask]
        im = Image.fromarray(arr, "RGBA")
        family = next((name for name in ENEMY_LIGHTS if key == name or key.startswith(name + "_")), None)
        return grade_armor(im, ENEMY_LIGHTS[family]) if family else im
    return im


def main() -> None:
    with open(SPRITES_JSON, encoding="utf-8") as f:
        manifest: dict[str, dict] = json.load(f)

    ATLAS_DIR.mkdir(parents=True, exist_ok=True)
    old_pages = set(ATLAS_DIR.glob("game_atlas_*"))

    # Collect unique packable files (skip legacy bg_* maps since HD 3-layer backgrounds replace them)
    unique_items: dict[str, dict] = {}
    key_to_file: dict[str, str] = {}

    for key, entry in manifest.items():
        if key.startswith("bg_") or ("_art_" in key and key.rsplit("_", 1)[-1].isdigit()):
            continue
        fname = entry.get("file", f"{key}.png")
        entry["file"] = fname
        key_to_file[key] = fname
        if fname not in unique_items:
            p = GAME_DIR / fname
            if not p.exists():
                raise FileNotFoundError(f"Missing sprite file for {key}: {p}")
            is_actor = not key.startswith(("fx_", "item_", "prop_")) and "_icon_" not in key and not key.endswith("_art")
            im = polish_sprite(p, key=key, is_actor=is_actor)
            unique_items[fname] = {"img": im, "w": im.width, "h": im.height}

    for variant, base in ENEMY_VARIANTS.items():
        for key, entry in manifest.items():
            if key != base and not key.startswith(base + "_"):
                continue
            variant_key = variant + key[len(base):]
            source = Image.open(GAME_DIR / entry["file"]).convert("RGBA")
            im = grade_armor(source, ENEMY_LIGHTS[variant])
            frame = f"{variant_key}.png"
            unique_items[frame] = {"img": im, "w": im.width, "h": im.height}
            key_to_file[variant_key] = frame

    # Sort tallest first (FFD Shelf / MaxRects shelf packing) for tight 2048x2048 packing
    sorted_files = sorted(unique_items.keys(), key=lambda k: (-unique_items[k]["h"], -unique_items[k]["w"]))

    # Compute deterministic 8-char content digest across all packed sprites so atlas filenames bust HTTP/CDN cache automatically!
    hasher = hashlib.sha1(b"webp-armor-v1")
    for fname in sorted_files:
        it = unique_items[fname]
        hasher.update(fname.encode("utf-8"))
        hasher.update(f"{it['w']}x{it['h']}".encode("utf-8"))
        # Sample stride of RGBA bytes for fast (<50ms) deterministic content fingerprinting
        raw_b = it["img"].tobytes()
        hasher.update(raw_b[::97])
    batch_tag = hasher.hexdigest()[:8]

    pages: list[dict] = []
    cur_canvas = Image.new("RGBA", (ATLAS_SIZE, ATLAS_SIZE), (0, 0, 0, 0))
    cur_frames: dict[str, dict] = {}
    x = PAD
    y = PAD
    row_h = 0

    def flush_page() -> None:
        idx = len(pages)
        name = f"game_atlas_{idx}_{batch_tag}"
        image_path = ATLAS_DIR / f"{name}.webp"
        json_path = ATLAS_DIR / f"{name}.json"
        cur_canvas.save(image_path, quality=92, method=4, alpha_quality=100, exact=True)
        old_pages.discard(image_path)
        old_pages.discard(json_path)
        meta = {
            "frames": cur_frames,
            "meta": {
                "app": "ElementArmorAtlasPacker",
                "version": "1.0",
                "image": image_path.name,
                "format": "RGBA8888",
                "size": {"w": ATLAS_SIZE, "h": ATLAS_SIZE},
                "scale": "1",
            },
        }
        with open(json_path, "w", encoding="utf-8") as jf:
            json.dump(meta, jf, separators=(",", ":"))
        pages.append({"name": name, "count": len(cur_frames), "size_kb": image_path.stat().st_size // 1024})

    file_to_atlas: dict[str, str] = {}
    for fname in sorted_files:
        item = unique_items[fname]
        w, h = item["w"], item["h"]
        if x + w + PAD > ATLAS_SIZE:
            x = PAD
            y += row_h + PAD
            row_h = 0
        if y + h + PAD > ATLAS_SIZE:
            flush_page()
            cur_canvas = Image.new("RGBA", (ATLAS_SIZE, ATLAS_SIZE), (0, 0, 0, 0))
            cur_frames = {}
            x = PAD
            y = PAD
            row_h = 0

        cur_canvas.paste(item["img"], (x, y))
        cur_frames[fname] = {
            "frame": {"x": x, "y": y, "w": w, "h": h},
            "rotated": False,
            "trimmed": False,
            "spriteSourceSize": {"x": 0, "y": 0, "w": w, "h": h},
            "sourceSize": {"w": w, "h": h},
        }
        file_to_atlas[fname] = f"game_atlas_{len(pages)}_{batch_tag}"
        x += w + PAD
        row_h = max(row_h, h)

    if cur_frames:
        flush_page()

    atlas_map = {
        key: {"atlas": file_to_atlas[fname], "frame": fname}
        for key, fname in key_to_file.items()
    }
    with open(ATLAS_MAP_JSON, "w", encoding="utf-8") as amf:
        json.dump(atlas_map, amf, separators=(",", ":"))
    for old in old_pages:
        old.unlink()

    print(f"Packed {len(sorted_files)} unique sprites ({len(atlas_map)} manifest keys) into {len(pages)} atlases:")
    for pg in pages:
        print(f"  {pg['name']}: {pg['count']} frames ({pg['size_kb']} KB)")


if __name__ == "__main__":
    main()

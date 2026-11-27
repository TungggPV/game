"""Build 15 HD seamless multi-layer stage textures for Element Armor.

Reads the 5 AI-generated 16:9 vista artworks and generates per stage (`city`,
`lab`, `lava`, `orbit`, `void`) in `public/assets/backgrounds_hd/`:
  1. bg_<id>_vista.png  (1280x720 RGB)  -- seamless wraparound-blended skyline/skybox
  2. bg_<id>_mid.png    (1280x580 RGBA) -- parallax midground architecture & glowing props
  3. bg_<id>_deck.png   (1280x210 RGBA) -- realistic 2.5D perspective walkable deck (GROUND_Y = 568 = row 58)
"""

from __future__ import annotations

import math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "public" / "assets" / "backgrounds_hd"
ARTIFACTS_DIR = Path(r"C:\Users\ADMIN\.gemini\antigravity\brain\5758b681-aadb-4d9f-9bc6-719a159f9220")

STAGES = {
    "city": {
        "src": ARTIFACTS_DIR / "stage1_cyberpunk_bg_clean_1795687489049.jpg",
        "accent": (24, 230, 255),
        "accent2": (236, 72, 153),
        "metal_top": (48, 62, 84),
        "metal_walk": (28, 38, 56),
        "metal_front": (16, 22, 34),
        "rail": (72, 92, 122),
        "fog": (8, 16, 30),
    },
    "lab": {
        "src": ARTIFACTS_DIR / "stage2_bio_cybernetic_reactor_vista_v2_1795687491479.jpg",
        "accent": (55, 255, 176),
        "accent2": (245, 158, 11),
        "metal_top": (50, 74, 70),
        "metal_walk": (28, 46, 44),
        "metal_front": (14, 26, 25),
        "rail": (82, 108, 102),
        "fog": (6, 20, 18),
    },
    "lava": {
        "src": ARTIFACTS_DIR / "stage3_volcanic_forge_bg_1795687475314.jpg",
        "accent": (255, 110, 38),
        "accent2": (255, 210, 70),
        "metal_top": (76, 56, 48),
        "metal_walk": (44, 30, 26),
        "metal_front": (24, 14, 12),
        "rail": (106, 82, 70),
        "fog": (24, 10, 6),
    },
    "orbit": {
        "src": ARTIFACTS_DIR / "stage4_orbital_dreadnought_vista_1795687476012.jpg",
        "accent": (56, 189, 248),
        "accent2": (168, 85, 247),
        "metal_top": (84, 98, 122),
        "metal_walk": (46, 56, 76),
        "metal_front": (20, 26, 40),
        "rail": (122, 138, 164),
        "fog": (6, 12, 26),
    },
    "void": {
        "src": ARTIFACTS_DIR / "stage5_cosmic_void_singularity_bg_1795687476667.jpg",
        "accent": (217, 70, 239),
        "accent2": (245, 158, 11),
        "metal_top": (64, 42, 92),
        "metal_walk": (32, 18, 52),
        "metal_front": (14, 7, 26),
        "rail": (102, 74, 142),
        "fog": (10, 4, 22),
    },
}


def cover_resize(im: Image.Image, target_w: int, target_h: int) -> Image.Image:
    src_ratio = im.width / float(im.height)
    dst_ratio = target_w / float(target_h)
    if src_ratio > dst_ratio:
        new_h = target_h
        new_w = int(round(new_h * src_ratio))
    else:
        new_w = target_w
        new_h = int(round(new_w / src_ratio))
    resized = im.resize((new_w, new_h), Image.Resampling.LANCZOS)
    x0 = (new_w - target_w) // 2
    y0 = (new_h - target_h) // 2
    return resized.crop((x0, y0, x0 + target_w, y0 + target_h))


def build_seamless_vista(src_path: Path, fog_rgb: tuple[int, int, int]) -> Image.Image:
    """Resize vista to 1280x720, apply gentle horizontal wraparound cross-blend & horizon fog."""
    im = cover_resize(Image.open(src_path).convert("RGB"), 1280, 720)
    arr = np.array(im, dtype=np.float32)

    # Smooth 200px wraparound cosine blend so tileSprite scrolling has zero seam
    blend_w = 200
    roll = np.roll(arr, shift=blend_w // 2, axis=1)
    # Cross-fade centered across the seam (leftmost blend_w//2 and rightmost blend_w//2)
    t = np.linspace(0.0, 1.0, blend_w, dtype=np.float32)
    w = 0.5 - 0.5 * np.cos(t * math.pi)
    # Work on rolled buffer where seam is now at x = blend_w // 2, then shift or blend cleanly:
    orig = arr.copy()
    left = orig[:, :blend_w, :]
    right = orig[:, -blend_w:, :]
    # Linear cosine mix across [0..blend_w]: blends right tail cleanly into left start
    fade_l = (0.5 - 0.5 * np.cos(np.linspace(0.0, math.pi, blend_w, dtype=np.float32)))[None, :, None]
    seam_strip = right * (1.0 - fade_l) + left * fade_l
    out = orig.copy()
    out[:, :blend_w, :] = seam_strip
    # Re-center so seam transitions gradually inside first blend_w columns, matching column -1 == column 0
    # Ensure col 0 == seam_strip[:, -1]? No: at x=0 fade_l=0 -> right[:, 0], at x=blend_w-1 -> left[:, -1].
    # Better symmetric wraparound: take strip of width W+blend_w by overlapping right edge onto left edge!
    half = blend_w // 2
    alpha = (0.5 - 0.5 * np.cos(np.linspace(0.0, math.pi, blend_w, dtype=np.float32)))[None, :, None]
    rolled = np.roll(orig, shift=half, axis=1)
    # Seam is at x = half in rolled; replace [0:blend_w] with blend of original's right & left shifted properly:
    left_src = orig[:, :blend_w, :]
    right_src = orig[:, -blend_w:, :]
    # Wait: symmetric tileable crossfade on [0..blend_w] directly on `out`:
    # Let S(x) = orig(x) * s + orig((x + W//2)...) -> simplest mathematically exact tileable blend:
    # blend last `blend_w` pixels smoothly toward pixel 0 via rolled shifted overlap:
    src_shift = np.roll(orig, shift=640, axis=1)
    # Actually wraparound across [W - blend_w : W] and [0 : blend_w] works iff at x = W-1 value == value at x = 0!
    w_seam = np.linspace(0.0, 1.0, blend_w, dtype=np.float32)[None, :, None]
    w_seam = 0.5 - 0.5 * np.cos(w_seam * math.pi)
    # Blend leftmost half and rightmost half toward mirrored average ONLY at boundary? Even simpler:
    # Replace right end [W - blend_w : W] by blending toward left start wrapped clip [0 : blend_w]?Wait:
    # Take slice orig[:, :blend_w] and fade orig[:, -blend_w:] into orig[:, :blend_w] OVER the range [-blend_w : 0],
    # WAIT then at x=W-1 it matches orig[:, blend_w-1]! Instead copy orig[:, :blend_w] and overwrite x=[0..blend_w//2] & [W-blend_w//2..W]:
    p1 = orig[:, :half, :]  # col 0..half-1
    p2 = orig[:, -half:, :]  # col W-half..W-1
    # Blend p2's neighbor region orig[:, W-blend_w : W] -> wait:
    mid_avg = 0.5 * (orig[:, :1, :] + orig[:, -1:, :])
    arr_out = orig.copy()
    for i in range(half):
        k = 0.5 * (1.0 - math.cos((1.0 - i / float(half)) * math.pi))  # 1.0 at border, 0.0 at half
        arr_out[:, i, :] = arr_out[:, i, :] * (1.0 - k * 0.5) + orig[:, -1 - i, :] * (k * 0.5)
        arr_out[:, -1 - i, :] = orig[:, -1 - i, :] * (1.0 - k * 0.5) + orig[:, i, :] * (k * 0.5)
    # Guarantee exact boundary continuity between column 0 and column W-1:
    boundary = 0.5 * (orig[:, 0, :] + orig[:, -1, :])
    arr_out[:, 0, :] = boundary
    arr_out[:, -1, :] = boundary
    arr = arr_out

    # Gentle darkening toward horizon/floor (y = 480..720) so hero/enemy contrast pops!
    yy = np.linspace(0.0, 1.0, 720, dtype=np.float32)[:, None, None]
    fog_w = np.clip((yy - 0.60) / 0.40, 0.0, 1.0) ** 1.3 * 0.72
    fog = np.array(fog_rgb, dtype=np.float32)[None, None, :]
    arr = arr * (1.0 - fog_w) + fog * fog_w

    # Contrast depth: slightly soften background crispness so foreground heroes lead readability
    img_out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")
    return img_out


def build_midground(stage_id: str, cfg: dict) -> Image.Image:
    """Render seamless 1280x580 midground parallax silhouette architecture with rim lights."""
    w, h = 1280, 580
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im, "RGBA")
    ac = cfg["accent"]
    ac2 = cfg["accent2"]
    fg = cfg["fog"]

    sil = (max(0, fg[0] + 6), max(0, fg[1] + 8), max(0, fg[2] + 12), 232)
    sil_dark = (max(0, fg[0]), max(0, fg[1] + 2), max(0, fg[2] + 4), 245)
    rim = (*ac, 145)
    rim2 = (*ac2, 130)

    if stage_id == "city":
        # Distant viaduct arch beam + modular skyscraper buttresses & glowing signage panels (no text)
        d.rectangle([0, 445, w, 468], fill=sil_dark)
        d.line([0, 445, w, 445], fill=rim, width=2)
        for bx in range(0, w, 320):
            # Support pillar
            d.rectangle([bx + 42, 468, bx + 94, h], fill=sil_dark)
            d.rectangle([bx + 44, 472, bx + 50, h], fill=(*ac, 75))
            # Tall sleek midground cyber tower silhouette
            d.polygon([(bx + 150, h), (bx + 150, 200), (bx + 258, 175), (bx + 272, 210), (bx + 272, h)], fill=sil)
            d.line([(bx + 150, 200), (bx + 258, 175)], fill=rim, width=2)
            # Lit geometric holo-window accents (zero gibberish glyphs)
            for wy in range(230, 430, 26):
                col = (*ac, 115) if (wy // 26) % 2 == 0 else (*ac2, 105)
                d.rectangle([bx + 168, wy, bx + 206, wy + 8], fill=col)
                d.rectangle([bx + 216, wy, bx + 252, wy + 8], fill=(col[0], col[1], col[2], 70))
            # Streetlamp mast on viaduct
            lx = bx + 295
            d.rectangle([lx, 360, lx + 6, 445], fill=sil_dark)
            d.rectangle([lx - 14, 354, lx + 12, 362], fill=sil)
            d.ellipse([lx - 16, 356, lx + 4, 368], fill=(255, 240, 190, 210))
    elif stage_id == "lab":
        # Overhead steel gantry + riveted columns + glowing emerald coolant conduits
        d.rectangle([0, 70, w, 96], fill=sil_dark)
        d.rectangle([0, 108, w, 120], fill=(*ac, 120))
        d.rectangle([0, 120, w, 134], fill=sil)
        for bx in range(0, w, 320):
            # Heavy steel stanchion
            d.rectangle([bx + 24, 90, bx + 84, h], fill=sil)
            d.rectangle([bx + 26, 94, bx + 32, h], fill=rim)
            # Cross-truss diagonal braces
            d.line([(bx + 84, 150), (bx + 344, 340)], fill=sil_dark, width=10)
            d.line([(bx + 344, 150), (bx + 84, 340)], fill=sil_dark, width=10)
            # Midground bio-reactor cylinder silhouette
            vx = bx + 150
            d.rectangle([vx, 220, vx + 96, 520], fill=(10, 32, 30, 220), outline=rim, width=2)
            d.rectangle([vx + 10, 246, vx + 86, 490], fill=(*ac, 65))
            d.ellipse([vx + 22, 310, vx + 74, 410], fill=(*ac, 95))
            # Warning beacon amber stripe
            d.rectangle([bx + 38, 390, bx + 70, 404], fill=(*ac2, 180))
    elif stage_id == "lava":
        # Heavy basalt foundry buttresses + overhead iron beam + suspended chains & molten glow
        d.rectangle([0, 84, w, 118], fill=sil_dark)
        d.line([0, 118, w, 118], fill=rim, width=2)
        for bx in range(0, w, 320):
            # Notched forge pillar
            d.polygon([(bx + 18, h), (bx + 28, 118), (bx + 104, 118), (bx + 114, h)], fill=sil)
            d.line([(bx + 28, 118), (bx + 18, h)], fill=rim, width=2)
            # Glowing vertical magma vent slit inside pillar
            d.rectangle([bx + 56, 200, bx + 76, 480], fill=(*ac, 155))
            d.rectangle([bx + 61, 210, bx + 71, 470], fill=(*ac2, 185))
            # Suspended crucible chain links
            cx = bx + 220
            for cy in range(118, 355, 22):
                d.rounded_rectangle([cx - 6, cy, cx + 6, cy + 16], radius=4, outline=(52, 34, 28, 220), width=4)
            # Forge crucible cauldron silhouette with molten rim glow
            d.polygon([(cx - 32, 352), (cx + 32, 352), (cx + 22, 412), (cx - 22, 412)], fill=sil_dark, outline=rim, width=2)
            d.rectangle([cx - 24, 348, cx + 24, 355], fill=(*ac2, 210))
    elif stage_id == "orbit":
        # Outer hull truss ribs & sensor masts catching blue/violet orbital rim light
        d.rectangle([0, 430, w, 456], fill=sil_dark)
        d.line([0, 430, w, 430], fill=rim, width=2)
        for bx in range(0, w, 320):
            # Diagonal structural hull girder rib
            d.polygon([(bx + 20, h), (bx + 90, 120), (bx + 135, 120), (bx + 70, h)], fill=sil)
            d.line([(bx + 90, 120), (bx + 20, h)], fill=rim, width=2)
            # Comm dish / sensor array spire
            sx = bx + 235
            d.rectangle([sx - 4, 290, sx + 4, 430], fill=sil_dark)
            d.arc([sx - 28, 250, sx + 28, 306], start=20, end=160, fill=rim, width=4)
            d.ellipse([sx - 4, 268, sx + 4, 276], fill=(*ac2, 220))
            # Docked hull light beacons
            d.rectangle([bx + 150, 438, bx + 188, 444], fill=(*ac, 185))
    else:
        # Floating carved obsidian monolith pillars & floating rune rings
        for bx in range(0, w, 320):
            # Tall left floating obsidian obelisk (well clear of deck)
            ox = bx + 75
            d.polygon([(ox, 175), (ox + 32, 130), (ox + 64, 175), (ox + 54, 465), (ox + 10, 465)], fill=sil, outline=rim, width=2)
            # Etched glowing arcane runic core geometry inside obelisk
            d.polygon([(ox + 32, 220), (ox + 44, 260), (ox + 32, 300), (ox + 20, 260)], outline=(*ac, 210), width=2)
            d.line([(ox + 32, 310), (ox + 32, 415)], fill=(*ac2, 185), width=3)
            # Smaller levitating rune stone on right bay
            rx = bx + 230
            d.polygon([(rx, 295), (rx + 22, 265), (rx + 44, 295), (rx + 36, 420), (rx + 8, 420)], fill=sil_dark, outline=rim2, width=2)
            d.ellipse([rx - 14, 330, rx + 58, 352], outline=(*ac, 150), width=2)

    return im


def build_deck(stage_id: str, cfg: dict) -> Image.Image:
    """Build 1280x210 seamless 2.5D perspective walkable deck flush with GROUND_Y=568 (row 58)."""
    w, h = 1280, 210
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im, "RGBA")

    ac = cfg["accent"]
    ac2 = cfg["accent2"]
    top_col = cfg["metal_top"]
    walk_col = cfg["metal_walk"]
    front_col = cfg["metal_front"]
    rail_col = cfg["rail"]

    # Row geometry (deck sprite is positioned at y = 510 -> walk line GROUND_Y=568 is row 58!)
    rail_top = 8      # y=518
    walk_top = 38     # y=548 (back edge of walkable 2.5D floor plane)
    walk_bot = 74     # y=584 (front lip edge -> center of walk plane is row 56..58 = GROUND_Y 568!)

    # 1. Back Safety Guardrail / Battlement Parapet (rows 8..38)
    d.rectangle([0, rail_top, w, rail_top + 4], fill=(*rail_col, 235))
    d.line([0, rail_top, w, rail_top], fill=(min(255, rail_col[0] + 45), min(255, rail_col[1] + 45), min(255, rail_col[2] + 50), 220), width=1)
    d.rectangle([0, rail_top + 15, w, rail_top + 18], fill=(*rail_col, 195))
    for rx in range(0, w, 160):
        d.rectangle([rx + 4, rail_top - 2, rx + 12, walk_top], fill=(*rail_col, 240))
        d.rectangle([rx + 80, rail_top + 2, rx + 85, walk_top], fill=(*rail_col, 200))
        # Subtle glowing waypoint LED on stanchions
        d.rectangle([rx + 6, rail_top + 6, rx + 10, rail_top + 11], fill=(*ac, 230))

    # 2. 2.5D Perspective Walk Plane (rows 38..74) with specular vertical gradient
    walk_arr = np.zeros((walk_bot - walk_top, w, 4), dtype=np.uint8)
    rng = np.random.default_rng(42 + len(stage_id))
    for ry in range(walk_bot - walk_top):
        t = ry / float(max(1, walk_bot - walk_top - 1))
        # Slightly brighter brushed sheen across middle/front of walkway
        sheen = 1.0 + 0.25 * math.sin(t * math.pi)
        r = int(np.clip(walk_col[0] * (1 - t) + top_col[0] * t * 0.9 * sheen, 0, 255))
        g = int(np.clip(walk_col[1] * (1 - t) + top_col[1] * t * 0.9 * sheen, 0, 255))
        b = int(np.clip(walk_col[2] * (1 - t) + top_col[2] * t * 0.9 * sheen, 0, 255))
        grain = rng.integers(-4, 5, size=w)
        walk_arr[ry, :, 0] = np.clip(r + grain, 0, 255)
        walk_arr[ry, :, 1] = np.clip(g + grain, 0, 255)
        walk_arr[ry, :, 2] = np.clip(b + grain, 0, 255)
        walk_arr[ry, :, 3] = 255
    im.paste(Image.fromarray(walk_arr, "RGBA"), (0, walk_top))
    d = ImageDraw.Draw(im, "RGBA")

    # Back curb bevel + glowing floor track strip at row 50
    d.rectangle([0, walk_top, w, walk_top + 3], fill=(*rail_col, 235))
    d.rectangle([0, walk_top + 11, w, walk_top + 13], fill=(*ac, 145))

    # Perspective diagonal plate seams across walk surface (repeat seamlessly every 160px)
    for bx in range(0, w, 160):
        # Diagonal slant simulating depth perspective
        d.line([(bx + 10, walk_top), (bx, walk_bot)], fill=(8, 10, 16, 210), width=2)
        d.line([(bx + 12, walk_top), (bx + 2, walk_bot)], fill=(255, 255, 255, 38), width=1)
        d.line([(bx + 88, walk_top), (bx + 82, walk_bot)], fill=(8, 10, 16, 150), width=1)

    # 3. Beveled Front Platform Edge Lip (rows 74..86)
    d.rectangle([0, walk_bot, w, walk_bot + 5], fill=(min(255, top_col[0] + 35), min(255, top_col[1] + 38), min(255, top_col[2] + 45), 255))
    d.rectangle([0, walk_bot + 5, w, walk_bot + 10], fill=(*ac, 185))
    d.rectangle([0, walk_bot + 10, w, walk_bot + 13], fill=(5, 7, 12, 255))

    # 4. Deep Armored Undercarriage Bulkheads (rows 86..210)
    under_h = h - (walk_bot + 13)
    under_arr = np.zeros((under_h, w, 4), dtype=np.uint8)
    for ry in range(under_h):
        t = ry / float(max(1, under_h - 1))
        shade = 1.0 - t * 0.68
        under_arr[ry, :, 0] = int(front_col[0] * shade)
        under_arr[ry, :, 1] = int(front_col[1] * shade)
        under_arr[ry, :, 2] = int(front_col[2] * shade)
        under_arr[ry, :, 3] = 255
    im.paste(Image.fromarray(under_arr, "RGBA"), (0, walk_bot + 13))
    d = ImageDraw.Draw(im, "RGBA")

    # Modular structural bays, rivets & glowing core vents every 160px
    for bx in range(0, w, 160):
        # Hazard chevron stripes on Stage 2 & Stage 3 front trim
        if stage_id in ("lab", "lava"):
            for hx in range(bx + 14, bx + 146, 18):
                d.polygon([(hx, walk_bot), (hx + 8, walk_bot), (hx + 3, walk_bot + 6), (hx - 5, walk_bot + 6)], fill=(*ac2, 190))

        # Vertical bulkhead pillar seam
        d.rectangle([bx, walk_bot + 13, bx + 12, h], fill=(max(0, front_col[0] - 8), max(0, front_col[1] - 8), max(0, front_col[2] - 8), 255))
        d.line([bx + 12, walk_bot + 13, bx + 12, h], fill=(*top_col, 95), width=1)
        # Recessed sub-deck energy vent slit
        d.rounded_rectangle([bx + 28, walk_bot + 30, bx + 132, walk_bot + 52], radius=4, fill=(4, 6, 10, 240), outline=(*rail_col, 140), width=1)
        d.rectangle([bx + 36, walk_bot + 38, bx + 124, walk_bot + 44], fill=(*ac, 140))
        # Secondary horizontal lower girder bar & rivets
        d.rectangle([bx + 12, walk_bot + 68, bx + 160, walk_bot + 76], fill=(*walk_col, 230))
        for rx in (bx + 22, bx + 146):
            d.ellipse([rx - 2, walk_bot + 20, rx + 2, walk_bot + 24], fill=(*rail_col, 200))
            d.ellipse([rx - 2, walk_bot + 84, rx + 2, walk_bot + 88], fill=(*rail_col, 180))

    return im


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for stage_id, cfg in STAGES.items():
        if not cfg["src"].exists():
            raise FileNotFoundError(f"Missing generated vista artwork for {stage_id}: {cfg['src']}")
        vista = build_seamless_vista(cfg["src"], cfg["fog"])
        mid = build_midground(stage_id, cfg)
        deck = build_deck(stage_id, cfg)

        p_v = OUT_DIR / f"bg_{stage_id}_vista.png"
        p_m = OUT_DIR / f"bg_{stage_id}_mid.png"
        p_d = OUT_DIR / f"bg_{stage_id}_deck.png"
        vista.save(p_v, optimize=False, compress_level=6)
        mid.save(p_m, optimize=False, compress_level=6)
        deck.save(p_d, optimize=False, compress_level=6)
        print(f"Built HD stage '{stage_id}': vista={p_v.stat().st_size//1024}KB, mid={p_m.stat().st_size//1024}KB, deck={p_d.stat().st_size//1024}KB")


if __name__ == "__main__":
    main()

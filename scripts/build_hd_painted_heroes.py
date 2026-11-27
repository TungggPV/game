"""HD Painted 2D Anime-Mecha Hero Sprite Sheet Processor & High-FPS Motion Synthesizer.

Replaces geometric placeholder polygons with genuine painted 2D anime/mecha sprites
extracted from the 7 bespoke 2x2 chroma-key combat sheets + 7 HD splash illustrations:
  - <id>_art & <id>_art_1..12  (12-frame 420px animated Menu Character Select showcase)
  - <id>_idle & <id>_idle_1..16 (16-frame lively combat idle)
  - <id>_walk_1..24            (24-frame cross-legged articulated sprint from painted run poses)
  - <id>_jump & <id>_jump_1..8 (8-frame airborne arc)
  - <id>_attack_c1..c3_1..6    (18-frame 3-hit painted weapon combos with glowing slash arcs)
  - <id>_attack_blast_1..8     (8-frame skill projection)
  - <id>_cast_ult_1..8         (8-frame heroic ultimate surge)
  - <id>_dash_1..6             (6-frame high-speed jet dash)
  - <id>_hit_reaction_1..4     (4-frame hit recoil)
"""
from __future__ import annotations

import json
import math
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "public" / "assets" / "game"
MANIFEST_PATH = ROOT / "src" / "config" / "sprites.json"
ARTIFACT_DIR = Path(r"C:\Users\ADMIN\.gemini\antigravity\brain\5758b681-aadb-4d9f-9bc6-719a159f9220")
SCRATCH_DIR = ARTIFACT_DIR / "scratch"

HERO_SPECS: dict[str, dict] = {
    "nova_blade": {
        "art_src": "nova_blade_raw_v2_1795752362919.jpg",
        "sheet_src": "nova_blade_spritesheet_v2_1795759914199.jpg",
        "icons_src": "nova_blade_skills_1795761814536.jpg",
        "icons_chroma": "magenta",
        "chroma": "magenta",
        "idle_h": 182,
        "run_h": 190,
        "atk_h": 184,
        "glow": (40, 231, 255),
        "core": (235, 252, 255),
        "flip_q0": False,
        "leg_src": ("q0", 0.08, 0.49, 0.46, 20.0),
        "scrub_leg_cyan": True,
        "thigh_fill_rgb": (58, 86, 148),
        "thigh_hi_rgb": (218, 232, 250),
        "run_body": ("q1", 0.54, -12.0),
        "jump_body": ("q1", 0.54, -14.0),
    },
    "crimson_flare": {
        "art_src": "crimson_flare_raw_1795752340160.jpg",
        "sheet_src": "crimson_flare_spritesheet_v3_1795759981180.jpg",
        "icons_src": "crimson_flare_skill_icons_1795761818358.jpg",
        "icons_chroma": "green",
        "chroma": "green",
        "idle_h": 182,
        "run_h": 178,
        "atk_h": 182,
        "glow": (255, 118, 24),
        "core": (255, 244, 178),
        "flip_q0": False,
        "leg_src": ("q0", 0.53, 0.96, 0.49, -22.0),
        "scrub_leg_flame": True,
        "thigh_fill_rgb": (138, 36, 44),
        "thigh_hi_rgb": (222, 82, 62),
        "run_body": ("q1", 0.55, -9.5),
        "jump_body": ("q0", 0.56, 0.0),
        "keep_sash": True,
    },
    "volt_sentinel": {
        "art_src": "volt_sentinel_raw_1795752372445.jpg",
        "sheet_src": "volt_sentinel_sheet_1795759940361.jpg",
        "icons_src": "volt_sentinel_icons_1795761871575.jpg",
        "icons_chroma": "magenta",
        "chroma": "magenta",
        "idle_h": 172,
        "run_h": 172,
        "atk_h": 172,
        "glow": (255, 224, 46),
        "core": (255, 255, 224),
        "flip_q0": False,
        "leg_src": ("q0", 0.02, 0.35, 0.49, 31.0),
        "thigh_fill_rgb": (74, 84, 106),
        "thigh_hi_rgb": (236, 198, 66),
        "run_body": ("q1", 0.53, -14.0),
        "jump_body": ("q0", 0.53, 0.0),
    },
    "emerald_phantom": {
        "art_src": "emerald_phantom_raw_1795752347277.jpg",
        "sheet_src": "emerald_phantom_spritesheet_1795759900156.jpg",
        "icons_src": "emerald_phantom_skill_icons_v2_1795761848037.jpg",
        "icons_chroma": "magenta",
        "chroma": "magenta",
        "idle_h": 176,
        "run_h": 174,
        "atk_h": 176,
        "glow": (52, 245, 150),
        "core": (232, 255, 244),
        "flip_q0": False,
        "leg_src": ("q0", 0.50, 0.85, 0.53, -15.0),
        "thigh_fill_rgb": (54, 82, 74),
        "thigh_hi_rgb": (142, 218, 178),
        "run_body": ("q2", 0.56, -11.0),
        "jump_body": ("q0", 0.55, 0.0),
        "keep_left_cape": 0.34,
        "keep_emerald_blade": True,
    },
    "obsidian_warden": {
        "art_src": "obsidian_warden_raw_v3_1795752381676.jpg",
        "sheet_src": "obsidian_warden_spritesheet_2x2_v3_1795759947607.jpg",
        "icons_src": "obsidian_warden_skill_icons_2x2_1795761830204.jpg",
        "icons_chroma": "green",
        "chroma": "green",
        "idle_h": 198,
        "run_h": 196,
        "atk_h": 198,
        "glow": (255, 158, 27),
        "core": (255, 244, 184),
        "flip_q0": False,
        "leg_src": ("q0", 0.06, 0.37, 0.49, 9.0),
        "thigh_fill_rgb": (98, 76, 58),
        "thigh_hi_rgb": (188, 136, 82),
        "run_body": ("q0", 0.57, 3.5),
        "jump_body": ("q0", 0.57, 0.0),
        "keep_right_shield": 0.69,
        "keep_maul_box": (0.18, 0.43, 0.50, 0.78),
    },
    "cryo_archon": {
        "art_src": "cryo_archon_raw_1795752399660.jpg",
        "sheet_src": "cryo_archon_spritesheet_1795759955542.jpg",
        "icons_src": "cryo_archon_skill_icons_1795761877511.jpg",
        "icons_chroma": "green",
        "chroma": "green",
        "idle_h": 190,
        "run_h": 186,
        "atk_h": 186,
        "glow": (103, 232, 249),
        "core": (255, 255, 255),
        "flip_q0": False,
        "leg_src": ("q0", 0.34, 0.58, 0.49, -3.0),
        "thigh_fill_rgb": (132, 166, 212),
        "thigh_hi_rgb": (235, 245, 255),
        "run_body": ("q2", 0.56, 2.0),
        "jump_body": ("q0", 0.58, 0.0),
        "keep_left_cape": 0.33,
        "keep_right_shield": 0.67,
        "keep_right_shield_max_y": 0.82,
    },
    "void_reaper": {
        "art_src": "void_reaper_raw_1795752354387.jpg",
        "sheet_src": "void_reaper_sheet_v3_1795759958340.jpg",
        "icons_src": "void_reaper_skills_v3_1795761876594.jpg",
        "icons_chroma": "green",
        "chroma": "green",
        "idle_h": 194,
        "run_h": 192,
        "atk_h": 192,
        "glow": (232, 76, 255),
        "core": (252, 232, 255),
        "flip_q0": True,  # Q0 is 3/4-left; flipping makes hood eyes & scythe face strictly RIGHT (+1)!
        "leg_src": ("q2", 0.04, 0.44, 0.53, 29.0),
        "thigh_fill_rgb": (62, 46, 92),
        "thigh_hi_rgb": (142, 102, 188),
        "run_body": ("q0", 0.65, 4.0),
        "jump_body": ("q0", 0.65, 0.0),
        "keep_cloak_tatter": True,
    },
}


# ==============================================================================
# CHROMA EXTRACTION & DESPILL
# ==============================================================================

def chroma_cutout_rgba(rgb_arr: np.ndarray, mode: str) -> np.ndarray:
    arr = rgb_arr.astype(np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    if mode == "green":
        excess = g - np.maximum(r, b)
    else:
        excess = np.minimum(r, b) - g

    h, w = excess.shape
    bg_cand = excess > 26.0
    visited = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            if bg_cand[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if bg_cand[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and bg_cand[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    bg_mask = visited | (excess > 64.0)
    bg_pil = Image.fromarray((bg_mask.astype(np.uint8) * 255), mode="L")
    near_bg = np.asarray(bg_pil.filter(ImageFilter.MaxFilter(5)), dtype=np.float32) > 128.0

    alpha = np.ones((h, w), dtype=np.float32)
    alpha[bg_mask] = 0.0
    edge = near_bg & (~bg_mask)
    edge_a = np.clip(1.0 - (excess - 8.0) / 52.0, 0.0, 1.0)
    alpha[edge] = np.minimum(alpha[edge], edge_a[edge])

    out_r, out_g, out_b = r.copy(), g.copy(), b.copy()
    spill = near_bg & (excess > 0.0)
    if mode == "green":
        cap = np.maximum(out_r, out_b)
        out_g[spill] = np.minimum(out_g[spill], cap[spill])
    else:
        over = np.maximum(0.0, np.minimum(out_r, out_b) - out_g)
        out_r[spill] = np.clip(out_r[spill] - over[spill] * 0.96, 0.0, 255.0)
        out_b[spill] = np.clip(out_b[spill] - over[spill] * 0.96, 0.0, 255.0)

    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, 0] = np.clip(out_r, 0, 255).astype(np.uint8)
    rgba[:, :, 1] = np.clip(out_g, 0, 255).astype(np.uint8)
    rgba[:, :, 2] = np.clip(out_b, 0, 255).astype(np.uint8)
    rgba[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    rgba[rgba[:, :, 3] < 16] = 0
    return rgba


def trim_and_scale(rgba: np.ndarray, target_h: int, pad: int = 3) -> np.ndarray:
    # Keep largest connected opaque cluster + nearby weapon glow within 18px
    a_bin = Image.fromarray(((rgba[:, :, 3] >= 20).astype(np.uint8) * 255), mode="L")
    dil = np.asarray(a_bin.filter(ImageFilter.MaxFilter(19)), dtype=np.uint8) > 0
    h, w = dil.shape
    vis = np.zeros((h, w), dtype=bool)
    best_comp: list[tuple[int, int]] = []
    for y in range(h):
        for x in np.nonzero(dil[y] & ~vis[y])[0]:
            if vis[y, x]:
                continue
            comp: list[tuple[int, int]] = []
            q = deque([(y, x)])
            vis[y, x] = True
            while q:
                cy, cx = q.popleft()
                comp.append((cy, cx))
                for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                    if 0 <= ny < h and 0 <= nx < w and not vis[ny, nx] and dil[ny, nx]:
                        vis[ny, nx] = True
                        q.append((ny, nx))
            if len(comp) > len(best_comp):
                best_comp = comp

    clean = np.zeros_like(rgba)
    if best_comp:
        ys_c = [p[0] for p in best_comp]
        xs_c = [p[1] for p in best_comp]
        mask = np.zeros((h, w), dtype=bool)
        mask[ys_c, xs_c] = True
        clean[mask] = rgba[mask]
    else:
        clean = rgba.copy()

    ys, xs = np.where(clean[:, :, 3] >= 20)
    x0, x1 = max(0, int(xs.min()) - 4), min(w, int(xs.max()) + 5)
    y0, y1 = max(0, int(ys.min()) - 4), min(h, int(ys.max()) + 5)
    im = Image.fromarray(clean[y0:y1, x0:x1], mode="RGBA")
    nw = max(1, int(round(im.width * (target_h / max(1, im.height)))))
    resized = im.resize((nw, target_h), Image.Resampling.LANCZOS)
    # Subtle crisp unsharp pass on RGB interior so downscaled lineart pops!
    rgb_sh = resized.convert("RGB").filter(ImageFilter.UnsharpMask(radius=0.75, percent=65, threshold=3))
    out = np.asarray(resized, dtype=np.uint8).copy()
    rgb_arr = np.asarray(rgb_sh, dtype=np.uint8)
    solid = out[:, :, 3] >= 180
    out[solid, :3] = rgb_arr[solid]
    if pad > 0:
        out = np.pad(out, ((pad, pad), (pad, pad), (0, 0)), mode="constant", constant_values=0)
    return out


def find_split_gutter(full_rgba: np.ndarray, axis: int) -> int:
    """Finds the cleanest transparent split coordinate near the middle 35%..65% of axis (0=row Y, 1=col X)."""
    a = (full_rgba[:, :, 3] > 24).astype(np.int32)
    proj = a.sum(axis=1 if axis == 0 else 0)
    n = len(proj)
    lo, hi = int(n * 0.36), int(n * 0.64)
    mid = n // 2
    # Prefer lowest projection count, breaking ties by closeness to center
    best_i = min(range(lo, hi), key=lambda i: (int(proj[i]), abs(i - mid)))
    return best_i


def torso_anchor_x(arr: np.ndarray) -> float:
    """Computes horizontal center of heavy core torso mass (y = 28%..62%), ignoring thin protruding weapons."""
    h, w = arr.shape[:2]
    y0, y1 = int(h * 0.28), int(h * 0.64)
    sub_a = (arr[y0:y1, :, 3] >= 160).astype(np.float32)
    col_mass = sub_a.sum(axis=0)
    if col_mass.max() < 2.0:
        return 0.5
    # Weight by squared column thickness so thick torso dominates over thin horizontal blade/shaft!
    weights = col_mass ** 2.2
    cx = float(np.sum(np.arange(w, dtype=np.float32) * weights) / np.sum(weights))
    return round(max(0.18, min(0.82, cx / max(1, w))), 4)


# ==============================================================================
# SUB-PIXEL WARP & ARTICULATION HELPERS
# ==============================================================================

def _smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / max(1e-5, edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _bilinear_warp(padded: np.ndarray, sx: np.ndarray, sy: np.ndarray) -> np.ndarray:
    h, w = padded.shape[:2]
    x0 = np.floor(sx).astype(np.int32)
    y0 = np.floor(sy).astype(np.int32)
    x1 = x0 + 1
    y1 = y0 + 1
    valid = (x0 >= 0) & (x1 < w) & (y0 >= 0) & (y1 < h)
    wx = sx - x0
    wy = sy - y0

    # Pre-multiply RGB by alpha before bilinear interpolation to prevent dark halo bleed!
    fa = padded[:, :, 3:4].astype(np.float32) / 255.0
    pm = np.concatenate([padded[:, :, :3].astype(np.float32) * fa, fa * 255.0], axis=2)

    oh, ow = sx.shape
    out_pm = np.zeros((oh, ow, 4), dtype=np.float32)
    cx0 = np.clip(x0, 0, w - 1)
    cx1 = np.clip(x1, 0, w - 1)
    cy0 = np.clip(y0, 0, h - 1)
    cy1 = np.clip(y1, 0, h - 1)
    for c in range(4):
        ch = pm[:, :, c]
        v00 = np.where(valid, ch[cy0, cx0], 0.0)
        v10 = np.where(valid, ch[cy0, cx1], 0.0)
        v01 = np.where(valid, ch[cy1, cx0], 0.0)
        v11 = np.where(valid, ch[cy1, cx1], 0.0)
        out_pm[:, :, c] = (v00 * (1.0 - wx) + v10 * wx) * (1.0 - wy) + (v01 * (1.0 - wx) + v11 * wx) * wy

    out = np.zeros((oh, ow, 4), dtype=np.uint8)
    out_a = out_pm[:, :, 3]
    vis = out_a > 12.0
    inv_a = np.where(vis, 255.0 / np.maximum(1.0, out_a), 0.0)
    for c in range(3):
        out[:, :, c] = np.clip(out_pm[:, :, c] * inv_a, 0, 255).astype(np.uint8)
    # Keep crisp painted silhouette edges
    sharp_a = np.where(out_a > 95.0, np.clip((out_a - 95.0) * 2.1 + 115.0, 0.0, 255.0), out_a * 0.7)
    out[:, :, 3] = np.where(sharp_a >= 16.0, sharp_a, 0.0).astype(np.uint8)
    return out


def _alpha_over(dst: np.ndarray, src: np.ndarray) -> None:
    sa = src[:, :, 3:4].astype(np.float32) / 255.0
    da = dst[:, :, 3:4].astype(np.float32) / 255.0
    out_a = sa + da * (1.0 - sa)
    mask = out_a[:, :, 0] > 1e-4
    for c in range(3):
        sc = src[:, :, c].astype(np.float32)
        dc = dst[:, :, c].astype(np.float32)
        dst[mask, c] = np.clip(
            (sc[mask] * sa[mask, 0] + dc[mask] * da[mask, 0] * (1.0 - sa[mask, 0])) / out_a[mask, 0],
            0,
            255,
        ).astype(np.uint8)
    dst[:, :, 3] = np.clip(out_a[:, :, 0] * 255.0, 0, 255).astype(np.uint8)


def _crop_union(frames: list[np.ndarray], pivot_x: float, pad: int = 2) -> tuple[list[np.ndarray], float]:
    """Crops a sequence of frames to their tight union box so ax stays 100% locked with zero foot jitter."""
    union_a = np.zeros(frames[0].shape[:2], dtype=bool)
    for fr in frames:
        union_a |= fr[:, :, 3] >= 16
    ys, xs = np.where(union_a)
    h, w = frames[0].shape[:2]
    x0 = max(0, int(xs.min()) - pad)
    x1 = min(w, int(xs.max()) + 1 + pad)
    y0 = max(0, int(ys.min()) - pad)
    y1 = min(h, int(ys.max()) + 1)
    cropped = [fr[y0:y1, x0:x1].copy() for fr in frames]
    ax = round(max(0.15, min(0.85, (pivot_x - x0) / max(1, x1 - x0))), 4)
    return cropped, ax


def _warp_leg_limb(
    leg_img: np.ndarray,
    hip_x: float,
    hip_y: float,
    knee_y: float,
    thigh_deg: float,
    shin_deg: float,
    dx_hip: float,
    dy_hip: float,
) -> np.ndarray:
    h, w = leg_img.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    w_hip = _smoothstep(hip_y - 4.0, hip_y + 8.0, yy)
    w_shin = _smoothstep(knee_y - 6.0, knee_y + 6.0, yy)

    th1 = np.radians(thigh_deg) * w_hip
    th2 = np.radians(thigh_deg + shin_deg) * w_hip
    c1, s1 = np.cos(th1), np.sin(th1)
    c2, s2 = np.cos(th2), np.sin(th2)

    l_thigh = knee_y - hip_y
    thx = hip_x + dx_hip * w_hip
    thy = hip_y + dy_hip * w_hip
    # Positive thigh_deg swings leg FORWARD (+X)!
    tkx = thx + l_thigh * np.sin(np.radians(thigh_deg)) * w_hip
    tky = thy + l_thigh * np.cos(np.radians(thigh_deg)) * w_hip

    dx1, dy1 = xx - thx, yy - thy
    sx1 = hip_x + (dx1 * c1 - dy1 * s1)
    sy1 = hip_y + (dx1 * s1 + dy1 * c1)

    dx2, dy2 = xx - tkx, yy - tky
    sx2 = hip_x + (dx2 * c2 - dy2 * s2)
    sy2 = knee_y + (dx2 * s2 + dy2 * c2)

    sx = sx1 * (1.0 - w_shin) + sx2 * w_shin
    sy = sy1 * (1.0 - w_shin) + sy2 * w_shin
    out = _bilinear_warp(leg_img, sx, sy)
    out[: int(hip_y - 4), :, 3] = 0
    return out


# ==============================================================================
# MOTION SEQUENCE SYNTHESIZERS (FROM GENUINE PAINTED POSES!)
# ==============================================================================

def build_animated_splash_12(art_rgba: np.ndarray, glow_rgb: tuple[int, int, int]) -> list[np.ndarray]:
    """Synthesizes 12-frame 420px Live2D-style animated splash portrait for MenuScene."""
    padded = np.pad(art_rgba, ((10, 4), (12, 12), (0, 0)), mode="constant", constant_values=0)
    h, w = padded.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cx = w * 0.5

    # Upper torso/head breathing + outer cape/wing/hair billowing wave
    w_upper = 1.0 - _smoothstep(h * 0.52, h * 0.86, yy)
    w_outer = _smoothstep(w * 0.14, w * 0.36, np.abs(xx - cx))

    # Detect glowing emissive pixels (cyan/lava/yellow/emerald/magenta) to pulse weapon & visor luminosity!
    rgb_f = padded[:, :, :3].astype(np.float32)
    a_f = padded[:, :, 3].astype(np.float32) / 255.0
    g_vec = np.array(glow_rgb, dtype=np.float32)
    g_norm = g_vec / max(1.0, float(np.linalg.norm(g_vec)))
    px_norm = np.maximum(1.0, np.linalg.norm(rgb_f, axis=2))
    cos_sim = np.sum(rgb_f * g_norm[None, None, :], axis=2) / px_norm
    lum = rgb_f.max(axis=2)
    emissive_w = np.clip((cos_sim - 0.82) * 5.0, 0.0, 1.0) * np.clip((lum - 135.0) / 95.0, 0.0, 1.0) * a_f

    frames: list[np.ndarray] = []
    for k in range(12):
        ph = (k / 12.0) * math.pi * 2.0
        s = math.sin(ph)
        c = math.cos(ph)
        wave = np.sin(ph - yy * 0.025) * 3.4 * w_outer * (0.4 + 0.6 * w_upper)
        dy = -s * 3.2 * w_upper + np.cos(ph - xx * 0.02) * 1.8 * w_outer
        dx = c * 1.2 * w_upper + wave

        warped = _bilinear_warp(padded, xx - dx, yy - dy)
        # Pulse weapon/visor glow
        pulse = 0.5 + 0.5 * math.sin(ph * 2.0)
        if pulse > 0.05:
            ew = _bilinear_warp(
                np.stack([emissive_w * 255] * 4, axis=2).astype(np.uint8), xx - dx, yy - dy
            )[:, :, 0].astype(np.float32) / 255.0
            boost = ew[:, :, None] * pulse * 0.42
            warped[:, :, :3] = np.clip(
                warped[:, :, :3].astype(np.float32) + np.array(glow_rgb, dtype=np.float32)[None, None, :] * boost + 45.0 * boost,
                0,
                255,
            ).astype(np.uint8)

        # Resize cleanly back to exact h=420
        im = Image.fromarray(warped, mode="RGBA")
        # Crop horizontal padding consistently
        frames.append(warped)

    cropped, _ = _crop_union(frames, cx, pad=2)
    final_12: list[np.ndarray] = []
    for fr in cropped:
        im = Image.fromarray(fr, mode="RGBA")
        nw = max(1, int(round(im.width * (420 / max(1, im.height)))))
        final_12.append(np.asarray(im.resize((nw, 420), Image.Resampling.LANCZOS), dtype=np.uint8))
    return final_12


def build_idle_16(base_idle: np.ndarray, glow_rgb: tuple[int, int, int]) -> tuple[list[np.ndarray], float]:
    """Synthesizes 16-frame lively combat idle with planted boots, chest breathing, weapon sway & cape wave."""
    ax0 = torso_anchor_x(base_idle)
    pad_x, pad_y = 14, 12
    padded = np.pad(base_idle, ((pad_y, 2), (pad_x, pad_x), (0, 0)), mode="constant", constant_values=0)
    h, w = padded.shape[:2]
    pivot_x = ax0 * base_idle.shape[1] + pad_x
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)

    w_up = 1.0 - _smoothstep(h * 0.58, h * 0.84, yy)
    w_ext = _smoothstep(w * 0.14, w * 0.34, np.abs(xx - pivot_x)) * (1.0 - _smoothstep(h * 0.72, h * 0.92, yy))

    frames: list[np.ndarray] = []
    for k in range(16):
        ph = (k / 16.0) * math.pi * 2.0
        s = math.sin(ph)
        c = math.cos(ph)
        cape_rip = np.sin(ph - yy * 0.05) * 2.4 * w_ext
        dy = -s * 3.0 * w_up + c * 2.2 * w_ext
        dx = c * 1.4 * w_up + cape_rip
        fr = _bilinear_warp(padded, xx - dx, yy - dy)
        frames.append(fr)
    return _crop_union(frames, pivot_x, pad=2)


def extract_medallion_icons_4(raw_rgb: np.ndarray, mode: str, size: int = 128) -> list[np.ndarray]:
    """Splits a 2x2 painted RPG skill icon sheet and extracts 4 crisp 128x128 RGBA medallions (border-only flood cutout so interiors stay 100% solid!)."""
    arr = raw_rgb.astype(np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    excess_full = (g - np.maximum(r, b)) if mode == "green" else (np.minimum(r, b) - g)

    # Find cleanest horizontal and vertical gutters near 35%..65%
    fg_approx = (excess_full <= 32.0).astype(np.int32)
    h_tot, w_tot = fg_approx.shape
    proj_y = fg_approx.sum(axis=1)
    proj_x = fg_approx.sum(axis=0)
    sy = min(range(int(h_tot * 0.36), int(h_tot * 0.64)), key=lambda i: (int(proj_y[i]), abs(i - h_tot // 2)))
    sx = min(range(int(w_tot * 0.36), int(w_tot * 0.64)), key=lambda i: (int(proj_x[i]), abs(i - w_tot // 2)))

    quads = [
        raw_rgb[:sy, :sx],
        raw_rgb[:sy, sx:],
        raw_rgb[sy:, :sx],
        raw_rgb[sy:, sx:],
    ]

    icons_out: list[np.ndarray] = []
    for q_rgb in quads:
        qf = q_rgb.astype(np.float32)
        qr, qg, qb = qf[:, :, 0], qf[:, :, 1], qf[:, :, 2]
        ex = (qg - np.maximum(qr, qb)) if mode == "green" else (np.minimum(qr, qb) - qg)
        qh, qw = ex.shape
        bg_cand = ex > 24.0
        vis = np.zeros((qh, qw), dtype=bool)
        dq: deque[tuple[int, int]] = deque()
        for x in range(qw):
            for y in (0, qh - 1):
                if bg_cand[y, x] and not vis[y, x]:
                    vis[y, x] = True
                    dq.append((y, x))
        for y in range(qh):
            for x in (0, qw - 1):
                if bg_cand[y, x] and not vis[y, x]:
                    vis[y, x] = True
                    dq.append((y, x))
        while dq:
            cy, cx = dq.popleft()
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= ny < qh and 0 <= nx < qw and not vis[ny, nx] and bg_cand[ny, nx]:
                    vis[ny, nx] = True
                    dq.append((ny, nx))

        # Strictly exterior background -> interior artwork stays 100% opaque!
        bg_pil = Image.fromarray((vis.astype(np.uint8) * 255), mode="L")
        near_bg = np.asarray(bg_pil.filter(ImageFilter.MaxFilter(5)), dtype=np.float32) > 128.0
        alpha = np.ones((qh, qw), dtype=np.float32)
        alpha[vis] = 0.0
        edge = near_bg & (~vis)
        edge_a = np.clip(1.0 - (ex - 6.0) / 48.0, 0.0, 1.0)
        alpha[edge] = np.minimum(alpha[edge], edge_a[edge])

        or_, og, ob = qr.copy(), qg.copy(), qb.copy()
        spill = near_bg & (ex > 0.0)
        if mode == "green":
            cap = np.maximum(or_, ob)
            og[spill] = np.minimum(og[spill], cap[spill])
        else:
            over = np.maximum(0.0, np.minimum(or_, ob) - og)
            or_[spill] = np.clip(or_[spill] - over[spill] * 0.96, 0.0, 255.0)
            ob[spill] = np.clip(ob[spill] - over[spill] * 0.96, 0.0, 255.0)

        q_rgba = np.zeros((qh, qw, 4), dtype=np.uint8)
        q_rgba[:, :, 0] = np.clip(or_, 0, 255).astype(np.uint8)
        q_rgba[:, :, 1] = np.clip(og, 0, 255).astype(np.uint8)
        q_rgba[:, :, 2] = np.clip(ob, 0, 255).astype(np.uint8)
        q_rgba[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
        q_rgba[q_rgba[:, :, 3] < 20] = 0

        ys, xs = np.where(q_rgba[:, :, 3] >= 32)
        x0, x1 = max(0, int(xs.min()) - 2), min(qw, int(xs.max()) + 3)
        y0, y1 = max(0, int(ys.min()) - 2), min(qh, int(ys.max()) + 3)
        crop = Image.fromarray(q_rgba[y0:y1, x0:x1], mode="RGBA")

        inner = size - 4
        sc = min(inner / max(1, crop.width), inner / max(1, crop.height))
        tw = max(1, int(round(crop.width * sc)))
        th = max(1, int(round(crop.height * sc)))
        resized = crop.resize((tw, th), Image.Resampling.LANCZOS)
        sharp_rgb = resized.convert("RGB").filter(ImageFilter.UnsharpMask(radius=0.85, percent=75, threshold=3))
        r_arr = np.asarray(resized, dtype=np.uint8).copy()
        s_arr = np.asarray(sharp_rgb, dtype=np.uint8)
        solid = r_arr[:, :, 3] >= 180
        r_arr[solid, :3] = s_arr[solid]

        canvas = np.zeros((size, size, 4), dtype=np.uint8)
        ox = (size - tw) // 2
        oy = (size - th) // 2
        canvas[oy : oy + th, ox : ox + tw] = r_arr
        icons_out.append(canvas)

    return icons_out


def _extract_vertical_leg_template(
    quads: dict[str, np.ndarray],
    spec: dict,
    target_leg_len: int,
) -> tuple[np.ndarray, float, float, float]:
    """Extracts a clean painted single leg from the hero's sheet and straightens it to vertical (0 deg).
    Returns (leg_canvas_160x180, hx0, hy0, ky0).
    """
    q_name, xr0, xr1, yr0, straighten_deg = spec["leg_src"]
    src = quads[q_name]
    sh, sw = src.shape[:2]
    x0, x1 = int(sw * xr0), int(sw * xr1)
    y0 = int(sh * yr0)

    sub = np.zeros_like(src)
    sub[y0:, x0:x1] = src[y0:, x0:x1]
    if spec.get("scrub_leg_cyan"):
        # Remove cyan katana blade pixels crossing top of Nova Blade's thigh in q0
        r_c = sub[:, :, 0].astype(np.int32)
        g_c = sub[:, :, 1].astype(np.int32)
        b_c = sub[:, :, 2].astype(np.int32)
        is_cyan_blade = (np.arange(sh)[:, None] < int(sh * 0.68)) & (g_c > 165) & ((b_c - r_c) > 65)
        sub[is_cyan_blade, 3] = 0
    if spec.get("scrub_leg_flame"):
        r_f = sub[:, :, 0].astype(np.int32)
        g_f = sub[:, :, 1].astype(np.int32)
        b_f = sub[:, :, 2].astype(np.int32)
        is_flame = (np.arange(sh)[:, None] < int(sh * 0.63)) & (r_f > 225) & (g_f > 105) & ((r_f - b_f) > 125)
        sub[is_flame, 3] = 0
    if "keep_left_cape" in spec and q_name == "q2":
        # Exclude upper-left flowing cape corner when extracting leg from q2
        yy_l, xx_l = np.mgrid[0:sh, 0:sw]
        sub[(xx_l < int(sw * 0.27)) & (yy_l < int(sh * 0.70)), 3] = 0
    # Keep largest connected opaque component in the leg box so stray cape/sash tips aren't grabbed
    op = sub[:, :, 3] >= 40
    vis = np.zeros((sh, sw), dtype=bool)
    best: list[tuple[int, int]] = []
    for yy_i in range(y0, sh):
        for xx_i in np.nonzero(op[yy_i] & ~vis[yy_i])[0]:
            if vis[yy_i, xx_i]:
                continue
            comp: list[tuple[int, int]] = []
            dq = deque([(yy_i, xx_i)])
            vis[yy_i, xx_i] = True
            while dq:
                cy, cx = dq.popleft()
                comp.append((cy, cx))
                for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                    if y0 <= ny < sh and x0 <= nx < x1 and not vis[ny, nx] and op[ny, nx]:
                        vis[ny, nx] = True
                        dq.append((ny, nx))
            if len(comp) > len(best):
                best = comp

    leg_iso = np.zeros_like(src)
    if best:
        ys_b = [p[0] for p in best]
        xs_b = [p[1] for p in best]
        leg_iso[ys_b, xs_b] = src[ys_b, xs_b]
    else:
        leg_iso = sub

    # Find top hip joint center of extracted leg
    ys_all, xs_all = np.where(leg_iso[:, :, 3] >= 60)
    top_y = int(ys_all.min())
    top_band = leg_iso[top_y : min(sh, top_y + 12), :, 3] >= 60
    top_xs = np.where(top_band)[1]
    hip_cx = float(np.mean(top_xs)) if top_xs.size else float(x0 + x1) * 0.5
    hip_cy = float(top_y + 5)

    # Rotate around (hip_cx, hip_cy) by straighten_deg onto a centered vertical template canvas
    cw, ch = 160, 190
    hx0, hy0 = 80.0, 28.0
    yy, xx = np.mgrid[0:ch, 0:cw].astype(np.float32)
    th = math.radians(straighten_deg)
    ca, sa = math.cos(th), math.sin(th)
    dx, dy = xx - hx0, yy - hy0
    sx = hip_cx + dx * ca - dy * sa
    sy = hip_cy + dx * sa + dy * ca
    straight = _bilinear_warp(leg_iso, sx, sy)

    # Scale leg length cleanly to target_leg_len
    ys_s, xs_s = np.where(straight[:, :, 3] >= 50)
    cur_len = max(16, int(ys_s.max()) - int(hy0))
    scale = target_leg_len / float(cur_len)
    if abs(scale - 1.0) > 0.03:
        im = Image.fromarray(straight, mode="RGBA")
        nw = max(1, int(round(cw * min(1.18, max(0.84, scale)))))
        nh = max(1, int(round(ch * scale)))
        rs = np.asarray(im.resize((nw, nh), Image.Resampling.LANCZOS), dtype=np.uint8)
        can = np.zeros((ch, cw, 4), dtype=np.uint8)
        ox = (cw - nw) // 2
        oy = int(round(hy0 - hy0 * scale))
        sy0 = max(0, -oy)
        dy0 = max(0, oy)
        h_copy = min(nh - sy0, ch - dy0)
        sx0 = max(0, -ox)
        dx0 = max(0, ox)
        w_copy = min(nw - sx0, cw - dx0)
        can[dy0 : dy0 + h_copy, dx0 : dx0 + w_copy] = rs[sy0 : sy0 + h_copy, sx0 : sx0 + w_copy]
        straight = can

    # Reinforce full muscular armored cuisse (thigh guard) so ZERO hero ever has a thin or dark stick-thigh!
    ky0 = hy0 + target_leg_len * 0.47
    fill_rgb = spec.get("thigh_fill_rgb", (68, 86, 122))
    hi_rgb = spec.get("thigh_hi_rgb", (205, 222, 245))
    thigh_im = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    td = ImageDraw.Draw(thigh_im)
    top_hw = max(13, int(round(target_leg_len * 0.185)))
    bot_hw = max(10, int(round(target_leg_len * 0.142)))
    y_top_cap = int(round(hy0 - top_hw * 0.78))
    y_knee = int(round(ky0 + 2))
    # Crisp 2px dark anime outline + mid-tone armor cuisse + sculpted front/center thigh armor plate
    td.ellipse([int(hx0 - top_hw - 2), y_top_cap - 2, int(hx0 + top_hw + 2), int(hy0 + top_hw * 0.78) + 2], fill=(14, 18, 28, 255))
    td.polygon(
        [
            (int(hx0 - top_hw - 2), int(hy0)),
            (int(hx0 + top_hw + 2), int(hy0)),
            (int(hx0 + bot_hw + 2), y_knee),
            (int(hx0 - bot_hw - 2), y_knee),
        ],
        fill=(14, 18, 28, 255),
    )
    td.ellipse([int(hx0 - top_hw), y_top_cap, int(hx0 + top_hw), int(hy0 + top_hw * 0.78)], fill=(*fill_rgb, 255))
    td.polygon(
        [
            (int(hx0 - top_hw), int(hy0)),
            (int(hx0 + top_hw), int(hy0)),
            (int(hx0 + bot_hw), y_knee),
            (int(hx0 - bot_hw), y_knee),
        ],
        fill=(*fill_rgb, 255),
    )
    # Wide sculpted cuisse armor plate across center + front (+X) so thighs gleam properly under Default AND Gold/Neon skins!
    td.polygon(
        [
            (int(hx0 - top_hw * 0.42), int(hy0 - 2)),
            (int(hx0 + top_hw - 2), int(hy0 - 1)),
            (int(hx0 + bot_hw - 2), y_knee - 2),
            (int(hx0 - bot_hw * 0.35), y_knee - 2),
        ],
        fill=(*hi_rgb, 242),
    )
    thigh_arr = np.array(thigh_im, dtype=np.uint8)
    # Erase any narrow dark undersuit stick-pins in upper thigh of `straight` so the armored cuisse plate stays solid & bright,
    # while keeping 100% of painted knee-guard, shin, ankle, and boot from (ky0 - 6) downward!
    yy_t = np.arange(ch, dtype=np.float32)[:, None]
    upper_thigh_fade = 1.0 - _smoothstep(ky0 - 11.0, ky0 - 2.0, yy_t)
    lum_s = straight[:, :, :3].max(axis=2).astype(np.float32)
    dark_pin = (yy_t < (ky0 - 3.0)) & (lum_s < 82.0)
    straight_clean = straight.copy()
    straight_clean[:, :, 3] = np.clip(
        straight_clean[:, :, 3].astype(np.float32) * (1.0 - 0.85 * upper_thigh_fade * dark_pin.astype(np.float32)),
        0,
        255,
    ).astype(np.uint8)
    _alpha_over(thigh_arr, straight_clean)
    straight = thigh_arr

    # Anatomical Tapered Leg + Sabaton Boot Corridor Mask (keeps 100% pure painted shin, narrow ankle & boot while trimming stray cape/robe scraps!)
    yy_m, xx_m = np.mgrid[0:ch, 0:cw].astype(np.float32)
    rel_y = np.clip((yy_m - hy0) / max(1.0, float(target_leg_len)), 0.0, 1.25)
    w_back = np.where(
        rel_y < 0.80,
        (top_hw + 2.5) * (1.0 - 0.36 * rel_y),
        top_hw * 0.78,
    )
    w_front = np.where(
        rel_y < 0.78,
        (top_hw + 3.0) * (1.0 - 0.30 * rel_y),
        top_hw * 0.82 + (rel_y - 0.78) * 58.0,
    )
    in_corridor = (yy_m >= (y_top_cap - 3)) & (xx_m >= (hx0 - w_back)) & (xx_m <= (hx0 + w_front))
    straight[~in_corridor, 3] = 0
    return straight, hx0, hy0, ky0


def _pose_2joint_leg(
    leg_tpl: np.ndarray,
    hx0: float,
    hy0: float,
    ky0: float,
    out_shape: tuple[int, int],
    hip_dst: tuple[float, float],
    thigh_deg: float,
    knee_deg: float,
    shade: float = 1.0,
) -> np.ndarray:
    """Renders a TRUE 2-Segment Rigid Hinged Armored Limb (Thigh+KneeBall -> Shin+KneeGuard+Boot) onto out_shape.
    Eliminates 100% of bilinear knee fan-smear even at extreme -80 deg Figure-4 Passing folds!
    """
    oh, ow = out_shape
    yy, xx = np.mgrid[0:oh, 0:ow].astype(np.float32)
    hx_d, hy_d = hip_dst
    l1 = ky0 - hy0
    r_knee = max(11.0, l1 * 0.34)

    th1 = math.radians(thigh_deg)
    th2 = math.radians(thigh_deg + knee_deg)
    c1, s1 = math.cos(th1), math.sin(th1)
    c2, s2 = math.cos(th2), math.sin(th2)

    # Exact knee hinge center in destination space
    kx_d = hx_d + l1 * s1
    ky_d = hy_d + l1 * c1

    # 1. Rigid Thigh Segment (above ky0 + circular ball joint at ky0)
    dx1, dy1 = xx - hx_d, yy - hy_d
    sx1 = hx0 + (dx1 * c1 - dy1 * s1)
    sy1 = hy0 + (dx1 * s1 + dy1 * c1)
    thigh_w = _bilinear_warp(leg_tpl, sx1, sy1)
    keep_thigh = (sy1 <= ky0) | (((sx1 - hx0) ** 2 + (sy1 - ky0) ** 2) <= (r_knee ** 2))
    thigh_w[~keep_thigh, 3] = 0

    # 2. Rigid Shin + Knee-Guard + Boot Segment (below ky0 + circular knee-cap socket at ky0)
    dx2, dy2 = xx - kx_d, yy - ky_d
    sx2 = hx0 + (dx2 * c2 - dy2 * s2)
    sy2 = ky0 + (dx2 * s2 + dy2 * c2)
    shin_w = _bilinear_warp(leg_tpl, sx2, sy2)
    keep_shin = (sy2 >= ky0) | (((sx2 - hx0) ** 2 + (sy2 - ky0) ** 2) <= ((r_knee * 0.96) ** 2))
    shin_w[~keep_shin, 3] = 0

    # Composite Shin+KneeGuard cleanly with Thigh along the shared circular knee joint
    out = thigh_w
    _alpha_over(out, shin_w)

    if shade < 0.995:
        vis = out[:, :, 3] > 0
        # Cool atmospheric shadow tint on Far Leg so Left vs Right leg crossover reads instantaneously!
        out[vis, 0] = np.clip(out[vis, 0].astype(np.float32) * (shade * 0.94), 0, 255).astype(np.uint8)
        out[vis, 1] = np.clip(out[vis, 1].astype(np.float32) * (shade * 0.97), 0, 255).astype(np.uint8)
        out[vis, 2] = np.clip(out[vis, 2].astype(np.float32) * min(1.0, shade * 1.05), 0, 255).astype(np.uint8)
    return out


def _prepare_upper_and_fg(
    body_src: np.ndarray,
    cut_ratio: float,
    spec: dict,
) -> tuple[np.ndarray, np.ndarray]:
    """Splits body_src into:
      - upper_layer: torso, head, arms, cape/skirt with baked legs below cut_ratio cleanly removed!
      - fg_weapon_layer: low-hanging shields/mauls/halberd tips that stay IN FRONT of near_leg!
    """
    h, w = body_src.shape[:2]
    cut_y = int(h * cut_ratio)
    yy, xx = np.mgrid[0:h, 0:w]
    pelvis_cx = torso_anchor_x(body_src) * w
    # Anatomical V-shaped pelvic codpiece / belt curve (14px deeper at pelvis center so there is NEVER a flat horizontal waist cut!)
    v_drop = 14.0 * np.exp(-(((xx - pelvis_cx) / max(1.0, w * 0.13)) ** 2))
    cut_curve = cut_y + v_drop
    keep_upper = yy < cut_curve
    fg_mask = np.zeros((h, w), dtype=bool)

    if spec.get("keep_sash"):
        # Preserve Crimson Flare's bright orange waist sash/loincloth draping over the hips
        r = body_src[:, :, 0].astype(np.int32)
        g = body_src[:, :, 1].astype(np.int32)
        b = body_src[:, :, 2].astype(np.int32)
        is_sash = (yy < int(h * 0.74)) & (xx > int(w * 0.34)) & (xx < int(w * 0.62)) & (r > 165) & (g > 55) & ((r - b) > 95)
        keep_upper |= is_sash

    if "keep_left_cape" in spec:
        cx_lim = int(w * spec["keep_left_cape"])
        keep_upper |= (xx < cx_lim) & (yy < int(h * 0.80))

    if spec.get("keep_emerald_blade"):
        r = body_src[:, :, 0].astype(np.int32)
        g = body_src[:, :, 1].astype(np.int32)
        fg_mask |= (yy < int(h * 0.68)) & (g > 155) & ((g - r) > 55)

    if spec.get("keep_cloak_tatter"):
        # Void Reaper tattered upper cloak hem down to 72% on outer edges
        keep_upper |= (yy < int(h * 0.73)) & ((xx < int(w * 0.30)) | (xx > int(w * 0.70)))

    if "keep_right_shield" in spec:
        sx_lim = int(w * spec["keep_right_shield"])
        sy_lim = int(h * spec.get("keep_right_shield_max_y", 1.0))
        fg_mask |= (xx >= sx_lim) & (yy < sy_lim)

    if "keep_maul_box" in spec:
        mx0, mx1, my0, my1 = spec["keep_maul_box"]
        in_box = (xx >= int(w * mx0)) & (xx <= int(w * mx1)) & (yy >= int(h * my0)) & (yy <= int(h * my1))
        r = body_src[:, :, 0].astype(np.int32)
        b = body_src[:, :, 2].astype(np.int32)
        # Magma warmaul head has warm orange-brown glow vs cool grey leg steel
        fg_mask |= in_box & ((r - b) > 28)

    upper = body_src.copy()
    # Soft 5px feather at hip cut_y so pelvis armor overlaps articulated thighs seamlessly
    erase = (~keep_upper) & (~fg_mask)
    upper[erase, 3] = 0

    fg = np.zeros_like(body_src)
    fg[fg_mask] = body_src[fg_mask]
    return upper, fg


def _sample_run_gait(u: float) -> tuple[float, float]:
    """8-keyframe grounded, unmistakable stride gait at phase u in [0, 1):
      - Classic A-Frame Contact (u=0.00): straight extended front heel-strike (+39 deg, -2 deg) vs straight rear push-off (-37 deg, -8 deg)!
      - Figure-4 Passing (u=0.25): tall straight planted stance leg (-2 deg, -4 deg) vs high-knee folded recovery leg (+33 deg, -76 deg)!
    """
    keys = [
        (39.0, -2.0),    # 0.000 BOLD STRAIGHT FRONT HEEL-STRIKE (wide A-frame split!)
        (20.0, -18.0),   # 0.125 WEIGHT CUSHION DOWN ON PLANTED FRONT FOOT
        (-2.0, -4.0),    # 0.250 TALL STRAIGHT VERTICAL PLANTED PASSING LEG!
        (-21.0, -5.0),   # 0.375 POWERFUL GROUNDED DRIVE BACKWARD
        (-37.0, -9.0),   # 0.500 FULL REAR EXTENSION TOE PUSH-OFF (opposite leg strikes front!)
        (-16.0, -72.0),  # 0.625 REAR FOOT LIFTS HIGH OFF FLOOR (heel snap!)
        (33.0, -76.0),   # 0.750 HIGH-KNEE FIGURE-4 CROSSOVER (foot 24px above floor!)
        (43.0, -16.0),   # 0.875 FORWARD SHIN WHIP REACHING FOR NEXT STEP!
    ]
    n = len(keys)
    pos = (u % 1.0) * n
    i0 = int(math.floor(pos)) % n
    i1 = (i0 + 1) % n
    f = pos - math.floor(pos)
    s = 0.5 - 0.5 * math.cos(f * math.pi)
    t_deg = keys[i0][0] * (1.0 - s) + keys[i1][0] * s
    k_deg = keys[i0][1] * (1.0 - s) + keys[i1][1] * s
    return t_deg, k_deg


def build_walk_24(
    quads: dict[str, np.ndarray],
    spec: dict,
) -> tuple[list[np.ndarray], float]:
    """Synthesizes an IK Ground-Locked, 100% solid-hip 2-Leg Crossover 24-frame stride cycle:
      - IK Ground-Lock: planted stance boot sole touches floor_y on EVERY frame (ZERO floating scissor-legs!).
      - Hip socket tucked UP inside V-shaped painted pelvis codpiece & locked 1:1 with upper_w (ZERO waist gap!).
      - Far Leg shaded 0.52x vs 1.0x Near Leg so Left/Right crossover reads unmistakably even under Gold/Neon skins!
    """
    b_key, cut_ratio, unhunch_deg = spec["run_body"]
    body_src = quads[b_key]
    ax_b = torso_anchor_x(body_src)
    bh, bw = body_src.shape[:2]

    # Leg length reaches cleanly from tucked hip socket inside pelvis down to floor_y!
    cut_y_local = bh * cut_ratio
    leg_len = max(64, int(round((bh - cut_y_local) + 12)))
    leg_tpl, hx0, hy0, ky0 = _extract_vertical_leg_template(quads, spec, target_leg_len=leg_len)
    upper_raw, fg_raw = _prepare_upper_and_fg(body_src, cut_ratio, spec)

    max_h = bh + 44
    max_w = bw + 116
    cx_t = max_w // 2
    floor_y = max_h - 8

    def place_layer(arr: np.ndarray) -> np.ndarray:
        can = np.zeros((max_h, max_w, 4), dtype=np.uint8)
        px = int(round(ax_b * bw))
        xo = max(0, min(max_w - bw, cx_t - px))
        yo = max(0, floor_y - bh)
        can[yo : yo + bh, xo : xo + bw] = arr
        return can

    upper_c = place_layer(upper_raw)
    fg_c = place_layer(fg_raw)
    has_fg = bool(np.any(fg_c[:, :, 3] > 20))

    # Hip socket tucked 9px UP inside the painted V-pelvis so thighs NEVER detach from waist!
    hip_y_base = (floor_y - bh) + cut_y_local - 9.0
    yy, xx = np.mgrid[0:max_h, 0:max_w].astype(np.float32)
    w_cape = _smoothstep(cx_t - 10.0, cx_t - 48.0, xx) * (1.0 - _smoothstep(hip_y_base + 14.0, floor_y, yy))
    w_arm = np.clip(1.0 - np.abs(yy - (hip_y_base - bh * 0.20)) / (bh * 0.22), 0.0, 1.0)
    arm_side = np.clip((xx - cx_t) / (bh * 0.22), -1.2, 1.2)

    # Pass 1: Fast exact forward-kinematic stance-sole Y computation across all 24 frames for IK Ground-Lock!
    ys_tpl, xs_tpl = np.where(leg_tpl[:, :, 3] >= 48)
    shin_mask = ys_tpl >= ky0
    shin_dx = (xs_tpl[shin_mask] - hx0).astype(np.float32)
    shin_dy = (ys_tpl[shin_mask] - ky0).astype(np.float32)

    gait_samples: list[tuple[float, float, float, float, float]] = []
    raw_sole_y: list[float] = []
    l1_fk = ky0 - hy0
    for i in range(24):
        u_near = i / 24.0
        u_far = (u_near + 0.5) % 1.0
        c = math.cos(u_near * math.pi * 2.0)
        t_near, k_near = _sample_run_gait(u_near)
        t_far, k_far = _sample_run_gait(u_far)
        gait_samples.append((c, t_near, k_near, t_far, k_far))

        max_y = hip_y_base
        for hy_off, td_i, kd_i in ((-0.5, t_far, k_far), (0.0, t_near, k_near)):
            ky_i = (hip_y_base + hy_off) + l1_fk * math.cos(math.radians(td_i))
            th2_i = math.radians(td_i + kd_i)
            s2_i, c2_i = math.sin(th2_i), math.cos(th2_i)
            if shin_dy.size:
                y_pts = ky_i + (-shin_dx * s2_i + shin_dy * c2_i)
                max_y = max(max_y, float(y_pts.max()))
        raw_sole_y.append(max_y)

    # Circular 3-tap smooth so IK Ground-Lock is 100% silky sub-pixel smooth with zero quantization step
    smooth_sole_y = [
        0.22 * raw_sole_y[(i - 1) % 24] + 0.56 * raw_sole_y[i] + 0.22 * raw_sole_y[(i + 1) % 24]
        for i in range(24)
    ]

    frames: list[np.ndarray] = []
    for i in range(24):
        u_near = i / 24.0
        ph = u_near * math.pi * 2.0
        c, t_near, k_near, t_far, k_far = gait_samples[i]
        c2 = math.cos(ph * 2.0)

        # IK Ground-Lock: planted stance foot touches floor_y on every frame, naturally lowering pelvis on wide A-frame Contact
        # and vaulting pelvis cleanly upward over the straight Passing stance leg!
        dy_lock = float(floor_y) - smooth_sole_y[i]
        hip_y = hip_y_base + dy_lock

        # 1. Layer 0 (Back): Far Leg (deep 0.52x shadow so Left vs Right stride reads clearly even under Gold/Neon skins!)
        far_leg = _pose_2joint_leg(
            leg_tpl, hx0, hy0, ky0, (max_h, max_w), (cx_t - 3.5 - c * 2.5, hip_y - 0.5), t_far, k_far, shade=0.52
        )
        # 2. Layer 1 (Mid): Near Leg (1.0x full lit brightness!)
        near_leg = _pose_2joint_leg(
            leg_tpl, hx0, hy0, ky0, (max_h, max_w), (cx_t + 2.5 + c * 2.5, hip_y), t_near, k_near, shade=1.0
        )

        # 3. Layer 2 (Top): Upper Body + V-Pelvis Codpiece LOCKED 1:1 to hip_y (ZERO waist gap!)
        torso_deg = unhunch_deg + c2 * 2.0
        th_u = math.radians(torso_deg)
        cu, su = math.cos(th_u), math.sin(th_u)
        arm_dx = (-c * 7.8) * arm_side * w_arm
        arm_dy = (-c * 2.4) * arm_side * w_arm
        cape_dy = np.sin(ph * 2.0 - (cx_t - xx) * 0.08) * 4.2 * w_cape
        ux = xx - cx_t - arm_dx
        uy = yy - hip_y - arm_dy - cape_dy
        sx_u = cx_t + ux * cu + uy * su
        sy_u = hip_y_base - ux * su + uy * cu
        upper_w = _bilinear_warp(upper_c, sx_u, sy_u)

        comp = np.zeros((max_h, max_w, 4), dtype=np.uint8)
        _alpha_over(comp, far_leg)
        _alpha_over(comp, near_leg)
        _alpha_over(comp, upper_w)
        if has_fg:
            fg_w = _bilinear_warp(fg_c, sx_u, sy_u)
            _alpha_over(comp, fg_w)

        frames.append(comp)
    return _crop_union(frames, float(cx_t), pad=2)


def build_jump_8(
    quads: dict[str, np.ndarray],
    spec: dict,
) -> tuple[list[np.ndarray], float]:
    """Synthesizes 8-frame UPRIGHT HEROIC JUMP from upright q0 Idle + 2-joint legs:
      - Head & chest gaze UPWARD on launch/rise (-6 deg) and stay 100% UPRIGHT on apex/descent (NEVER bowing head down!).
      - Front knee tucks high heroically while back leg trails cleanly downward!
    """
    jb_key, cut_ratio, jb_base_deg = spec.get("jump_body", ("q0", 0.54, 0.0))
    idle_src = quads[jb_key]
    ax_i = torso_anchor_x(idle_src)
    ih, iw = idle_src.shape[:2]

    cut_y_local = ih * cut_ratio
    leg_len = max(62, int(round((ih - cut_y_local) + 12)))
    leg_tpl, hx0, hy0, ky0 = _extract_vertical_leg_template(quads, spec, target_leg_len=leg_len)
    upper_raw, fg_raw = _prepare_upper_and_fg(idle_src, cut_ratio, spec)

    max_h = ih + 38
    max_w = iw + 76
    cx_t = max_w // 2
    floor_y = max_h - 6

    def place_layer(arr: np.ndarray) -> np.ndarray:
        can = np.zeros((max_h, max_w, 4), dtype=np.uint8)
        px = int(round(ax_i * iw))
        xo = max(0, min(max_w - iw, cx_t - px))
        yo = max(0, floor_y - ih)
        can[yo : yo + ih, xo : xo + iw] = arr
        return can

    upper_c = place_layer(upper_raw)
    fg_c = place_layer(fg_raw)
    has_fg = bool(np.any(fg_c[:, :, 3] > 20))
    hip_y = (floor_y - ih) + cut_y_local - 8.0
    yy, xx = np.mgrid[0:max_h, 0:max_w].astype(np.float32)
    w_cape = _smoothstep(cx_t - 8.0, cx_t - 46.0, xx)

    # (torso_deg [negative = gazing UPWARD!], near_thigh, near_knee, far_thigh, far_knee, cape_lift)
    jump_specs = [
        (-3.5, 24.0, -44.0, -16.0, -26.0, 2.0),   # 1: Launch impulse
        (-6.5, 38.0, -74.0, -22.0, -14.0, 5.0),   # 2: Rising thrust (head gazing UP, front knee high!)
        (-6.0, 42.0, -78.0, -20.0, -18.0, 6.0),   # 3: High ascent
        (-4.0, 35.0, -68.0, -14.0, -26.0, 3.0),   # 4: Pre-apex
        (-2.0, 28.0, -56.0, -10.0, -30.0, 0.0),   # 5: Apex hover (regal upright poise)
        (0.0,  22.0, -36.0, -12.0, -22.0, -4.0),  # 6: Early descent (100% upright head!)
        (1.0,  18.0, -18.0, -14.0, -16.0, -6.0),  # 7: Landing reach (boots extend down, head upright!)
        (1.5,  20.0, -28.0, -16.0, -24.0, -3.0),  # 8: Touchdown brace
    ]

    frames: list[np.ndarray] = []
    for torso_deg, nt, nk, ft, fk, cape_dy in jump_specs:
        th = math.radians(jb_base_deg + torso_deg)
        ca, sa = math.cos(th), math.sin(th)
        ux = xx - cx_t
        uy = yy - hip_y - cape_dy * w_cape
        sx_u = cx_t + ux * ca + uy * sa
        sy_u = hip_y - ux * sa + uy * ca

        far_leg = _pose_2joint_leg(leg_tpl, hx0, hy0, ky0, (max_h, max_w), (cx_t - 3.5, hip_y - 1.0), ft, fk, shade=0.58)
        near_leg = _pose_2joint_leg(leg_tpl, hx0, hy0, ky0, (max_h, max_w), (cx_t + 3.0, hip_y), nt, nk, shade=1.0)
        upper_w = _bilinear_warp(upper_c, sx_u, sy_u)

        comp = np.zeros((max_h, max_w, 4), dtype=np.uint8)
        _alpha_over(comp, far_leg)
        _alpha_over(comp, near_leg)
        _alpha_over(comp, upper_w)
        if has_fg:
            fg_w = _bilinear_warp(fg_c, sx_u, sy_u)
            _alpha_over(comp, fg_w)
        frames.append(comp)
    return _crop_union(frames, float(cx_t), pad=2)


def _paint_crescent_arc(
    shape: tuple[int, int],
    center: tuple[float, float],
    r_outer: float,
    r_inner: float,
    a0_deg: float,
    a1_deg: float,
    glow_rgb: tuple[int, int, int],
    core_rgb: tuple[int, int, int],
    alpha: int = 230,
) -> np.ndarray:
    h, w = shape
    ss = 2
    im = Image.new("RGBA", (w * ss, h * ss), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    steps = 24
    outer: list[tuple[float, float]] = []
    inner: list[tuple[float, float]] = []
    c_outer: list[tuple[float, float]] = []
    c_inner: list[tuple[float, float]] = []
    for i in range(steps + 1):
        t = i / steps
        a = math.radians(a0_deg + (a1_deg - a0_deg) * t)
        taper = (math.sin(t * math.pi) ** 0.52)
        rm = (r_outer + r_inner) * 0.5
        hw = (r_outer - r_inner) * 0.5 * taper
        cx, cy = center[0] * ss, center[1] * ss
        outer.append((cx + math.cos(a) * (rm + hw) * ss, cy + math.sin(a) * (rm + hw) * ss))
        inner.append((cx + math.cos(a) * (rm - hw) * ss, cy + math.sin(a) * (rm - hw) * ss))
        c_outer.append((cx + math.cos(a) * (rm + hw * 0.42) * ss, cy + math.sin(a) * (rm + hw * 0.42) * ss))
        c_inner.append((cx + math.cos(a) * (rm - hw * 0.42) * ss, cy + math.sin(a) * (rm - hw * 0.42) * ss))

    d.polygon(outer + list(reversed(inner)), fill=(*glow_rgb, alpha))
    bloom = im.filter(ImageFilter.GaussianBlur(radius=5.0))
    cd = ImageDraw.Draw(bloom)
    cd.polygon(outer + list(reversed(inner)), fill=(*glow_rgb, min(255, int(alpha * 0.92))))
    cd.polygon(c_outer + list(reversed(c_inner)), fill=(*core_rgb, min(255, int(alpha * 0.98))))
    return np.asarray(bloom.resize((w, h), Image.Resampling.LANCZOS), dtype=np.uint8)


def build_combo_18(
    idle_img: np.ndarray,
    atk_img: np.ndarray,
    glow_rgb: tuple[int, int, int],
    core_rgb: tuple[int, int, int],
) -> tuple[list[np.ndarray], float]:
    """Synthesizes 3 x 6 = 18 melee combo frames transitioning from painted IDLE windup -> painted ATTACK strike + blazing crescent arcs!"""
    ax_i = torso_anchor_x(idle_img)
    ax_a = torso_anchor_x(atk_img)
    max_h = max(idle_img.shape[0], atk_img.shape[0]) + 46
    max_w = max(idle_img.shape[1], atk_img.shape[1]) + 96
    cx_t = int(max_w * 0.42)
    floor_y = max_h - 6

    def place(src: np.ndarray, ax: float) -> np.ndarray:
        sh, sw = src.shape[:2]
        can = np.zeros((max_h, max_w, 4), dtype=np.uint8)
        px = int(round(ax * sw))
        x_off = max(0, min(max_w - sw, cx_t - px))
        y_off = max(0, floor_y - sh)
        can[y_off : y_off + sh, x_off : x_off + sw] = src
        return can

    c_idle = place(idle_img, ax_i)
    c_atk = place(atk_img, ax_a)
    h, w = max_h, max_w
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    pivot_y = floor_y - atk_img.shape[0] * 0.44
    w_upper = 1.0 - _smoothstep(floor_y - atk_img.shape[0] * 0.34, floor_y - 4.0, yy)
    w_front = _smoothstep(cx_t - 12.0, cx_t + 36.0, xx)

    def make_combo_6(tilt_deg: float, lunge_px: float, arc_angles: tuple[float, float], arc_r: float) -> list[np.ndarray]:
        # 6 crisp keyframes: 1=Anticipation Coil, 2=Explosive Snap, 3=Peak Impact Cleave, 4=Arc Follow, 5=Settle, 6=Guard
        specs = [
            (c_idle, -8.5, -6.0, 2.0, 0.97, 0.0),
            (c_atk, tilt_deg - 4.0, lunge_px * 0.65, -1.0, 1.02, 0.68),
            (c_atk, tilt_deg, lunge_px, 0.0, 1.05, 1.00),
            (c_atk, tilt_deg + 4.5, lunge_px * 0.85, 1.5, 1.02, 0.55),
            (c_atk, tilt_deg * 0.4, lunge_px * 0.35, 1.0, 0.99, 0.0),
            (c_idle, 2.0, 2.0, 0.0, 1.00, 0.0),
        ]
        out: list[np.ndarray] = []
        for src_c, deg, lx_sh, ly_sh, sc, arc_a in specs:
            th = np.radians(deg * w_upper)
            ca, sa = np.cos(th), np.sin(th)
            loc_sc = 1.0 + (sc - 1.0) * w_front
            dx = (xx - cx_t - lx_sh * w_upper) / loc_sc
            dy = (yy - pivot_y - ly_sh * w_upper)
            fr = _bilinear_warp(src_c, cx_t + dx * ca + dy * sa, pivot_y - dx * sa + dy * ca)
            if arc_a > 0.05:
                arc_layer = _paint_crescent_arc(
                    (h, w),
                    (cx_t + 20.0 + lx_sh * 0.6, pivot_y - 8.0),
                    arc_r,
                    arc_r * 0.64,
                    arc_angles[0],
                    arc_angles[1],
                    glow_rgb,
                    core_rgb,
                    alpha=int(225 * arc_a),
                )
                _alpha_over(fr, arc_layer)
            out.append(fr)
        return out

    c1 = make_combo_6(0.0, 8.0, (-68.0, 42.0), atk_img.shape[0] * 0.46)
    c2 = make_combo_6(-10.5, 10.0, (54.0, -66.0), atk_img.shape[0] * 0.49)
    c3 = make_combo_6(8.5, 15.0, (-82.0, 56.0), atk_img.shape[0] * 0.54)
    return _crop_union(c1 + c2 + c3, float(cx_t), pad=2)


def build_dash_6(run_img: np.ndarray, unhunch_deg: float = -10.0) -> tuple[list[np.ndarray], float]:
    ax = torso_anchor_x(run_img)
    pad = 20
    padded = np.pad(run_img, ((16, 6), (pad, pad), (0, 0)), mode="constant", constant_values=0)
    h, w = padded.shape[:2]
    px = ax * run_img.shape[1] + pad
    py = h * 0.56
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dx0, dy0 = xx - px, yy - py
    w_up = 1.0 - _smoothstep(h * 0.62, h * 0.92, yy)

    specs = [
        (unhunch_deg + 2.0, 0.98, 0.99, -1.0),
        (unhunch_deg + 5.0, 1.04, 0.95, 3.5),
        (unhunch_deg + 7.0, 1.07, 0.94, 6.0),
        (unhunch_deg + 5.5, 1.05, 0.95, 4.5),
        (unhunch_deg + 3.0, 1.01, 0.98, 2.0),
        (unhunch_deg + 1.0, 0.99, 1.00, 0.0),
    ]
    frames: list[np.ndarray] = []
    for deg, sx_sc, sy_sc, shx in specs:
        th = np.radians(deg * w_up)
        ca, sa = np.cos(th), np.sin(th)
        lx = (dx0 - shx * w_up) / sx_sc
        ly = dy0 / sy_sc
        frames.append(_bilinear_warp(padded, px + lx * ca + ly * sa, py - lx * sa + ly * ca))
    return _crop_union(frames, px, pad=2)


def build_blast_and_ult_8(
    atk_img: np.ndarray,
    idle_img: np.ndarray,
    glow_rgb: tuple[int, int, int],
    is_ult: bool,
) -> tuple[list[np.ndarray], float]:
    src = atk_img
    ax = torso_anchor_x(src)
    pad = 24
    padded = np.pad(src, ((pad, 8), (pad, pad), (0, 0)), mode="constant", constant_values=0)
    h, w = padded.shape[:2]
    px = ax * src.shape[1] + pad
    py = h * 0.56
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dx0, dy0 = xx - px, yy - py
    w_up = 1.0 - _smoothstep(h * 0.64, h * 0.94, yy)

    if is_ult:
        specs = [
            (-5.0, -3.0, 5.0, 0.95),
            (-9.0, -1.0, 1.0, 0.99),
            (-12.0, 2.0, -5.0, 1.04),
            (-6.0, 5.0, -8.0, 1.07),
            (6.0, 8.0, -3.0, 1.08),
            (9.0, 6.0, 0.0, 1.04),
            (4.0, 2.5, 1.0, 1.01),
            (0.5, 0.0, 0.0, 1.00),
        ]
    else:
        specs = [
            (-4.5, -3.0, 1.0, 0.97),
            (-1.5, 1.0, 0.0, 1.00),
            (4.0, 5.5, -1.0, 1.04),
            (6.5, 8.0, -1.0, 1.06),
            (2.0, 4.0, 0.0, 1.03),
            (-3.0, -1.5, 1.0, 1.00),
            (-1.5, -0.5, 0.5, 1.00),
            (0.0, 0.0, 0.0, 1.00),
        ]

    frames: list[np.ndarray] = []
    for idx, (deg, shx, shy, sc) in enumerate(specs):
        th = np.radians(deg * w_up)
        ca, sa = np.cos(th), np.sin(th)
        lx = (dx0 - shx * w_up) / sc
        ly = (dy0 - shy * w_up) / sc
        fr = _bilinear_warp(padded, px + lx * ca + ly * sa, py - lx * sa + ly * ca)
        if idx in (2, 3, 4):
            vis = fr[:, :, 3] > 80
            fr[vis, :3] = np.clip(
                fr[vis, :3].astype(np.float32) * 1.06 + np.array(glow_rgb, dtype=np.float32) * 0.14,
                0,
                255,
            ).astype(np.uint8)
        frames.append(fr)
    return _crop_union(frames, px, pad=2)


def build_hurt_4(idle_img: np.ndarray) -> tuple[list[np.ndarray], float]:
    ax = torso_anchor_x(idle_img)
    pad = 16
    padded = np.pad(idle_img, ((pad, 4), (pad, pad), (0, 0)), mode="constant", constant_values=0)
    h, w = padded.shape[:2]
    px = ax * idle_img.shape[1] + pad
    py = h * 0.72
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dx0, dy0 = xx - px, yy - py
    w_up = 1.0 - _smoothstep(h * 0.68, h * 0.95, yy)

    specs = [(-12.5, -6.0, -1.0), (-9.0, -4.0, 2.5), (-4.5, -2.0, 3.0), (-1.2, -0.5, 1.0)]
    frames: list[np.ndarray] = []
    for deg, shx, shy in specs:
        th = np.radians(deg * w_up)
        ca, sa = np.cos(th), np.sin(th)
        lx = dx0 - shx * w_up
        ly = dy0 - shy * w_up
        frames.append(_bilinear_warp(padded, px + lx * ca + ly * sa, py - lx * sa + ly * ca))
    return _crop_union(frames, px, pad=2)


def _save_png(arr: np.ndarray, key: str, ax: float) -> dict[str, str | int | float]:
    import os
    import time

    fname = f"{key}.png"
    target = OUT_DIR / fname
    tmp = OUT_DIR / f".tmp_{fname}"
    im = Image.fromarray(arr, mode="RGBA")
    for attempt in range(6):
        try:
            im.save(tmp, optimize=True)
            os.replace(tmp, target)
            break
        except OSError:
            if attempt == 5:
                im.save(target, optimize=True)
            else:
                time.sleep(0.15)
    return {"file": fname, "w": int(arr.shape[1]), "h": int(arr.shape[0]), "ax": ax}


def main() -> None:
    import sys

    fast_rig = "--fast-rig" in sys.argv
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
    manifest: dict[str, dict] = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))

    contact_rows: list[tuple[str, list[np.ndarray]]] = []
    icon_rows: list[tuple[str, list[np.ndarray]]] = []

    for hid, spec in HERO_SPECS.items():
        print(f"[{hid}] Extracting painted 2x2 combat sheet{' (fast-rig)' if fast_rig else ', 4 HD skill icons & HD animated splash'}...")
        if not fast_rig:
            # 0. Extract 4 Hand-Painted 128x128 RPG Skill Medallion Icons (<id>_icon_{basic,skill1,skill2,ultimate})
            raw_icons = np.asarray(Image.open(ARTIFACT_DIR / spec["icons_src"]).convert("RGB"))
            medallions = extract_medallion_icons_4(raw_icons, spec["icons_chroma"], size=128)
            for slot_name, icon_arr in zip(("basic", "skill1", "skill2", "ultimate"), medallions):
                manifest[f"{hid}_icon_{slot_name}"] = _save_png(icon_arr, f"{hid}_icon_{slot_name}", 0.5)
            icon_rows.append((hid, medallions))

            # 1. Splash Art + 12-frame Animated Menu Showcase (<id>_art_1..12)
            raw_art = np.asarray(Image.open(ARTIFACT_DIR / spec["art_src"]).convert("RGB"))
            art_cut = chroma_cutout_rgba(raw_art, spec["chroma"])
            art_base = trim_and_scale(art_cut, target_h=420, pad=2)
            art_frames = build_animated_splash_12(art_base, spec["glow"])
            for idx, afr in enumerate(art_frames, 1):
                manifest[f"{hid}_art_{idx}"] = _save_png(afr, f"{hid}_art_{idx}", 0.5)
            # Canonical <id>_art shares <id>_art_1.png (also write <id>_art.png for direct compatibility)
            manifest[f"{hid}_art"] = _save_png(art_frames[0], f"{hid}_art", 0.5)

        # 2. Split 2x2 Painted Combat Sheet along cleanest chroma gutters
        raw_sheet = np.asarray(Image.open(ARTIFACT_DIR / spec["sheet_src"]).convert("RGB"))
        sheet_cut = chroma_cutout_rgba(raw_sheet, spec["chroma"])
        split_y = find_split_gutter(sheet_cut, axis=0)
        split_x = find_split_gutter(sheet_cut, axis=1)

        q0_raw = sheet_cut[:split_y, :split_x]
        q1_raw = sheet_cut[:split_y, split_x:]
        q2_raw = sheet_cut[split_y:, :split_x]
        q3_raw = sheet_cut[split_y:, split_x:]
        if spec.get("flip_q0"):
            q0_raw = np.ascontiguousarray(q0_raw[:, ::-1, :])

        q_idle = trim_and_scale(q0_raw, target_h=spec["idle_h"], pad=2)
        q_run_a = trim_and_scale(q1_raw, target_h=spec["run_h"], pad=2)
        q_run_b = trim_and_scale(q2_raw, target_h=spec["run_h"], pad=2)
        q_atk = trim_and_scale(q3_raw, target_h=spec["atk_h"], pad=2)
        quads = {"q0": q_idle, "q1": q_run_a, "q2": q_run_b, "q3": q_atk}

        # 3. Synthesize high-density smooth gameplay cycles from painted poses
        idle16, idle_ax = build_idle_16(q_idle, spec["glow"])
        for idx, fr in enumerate(idle16, 1):
            manifest[f"{hid}_idle_{idx}"] = _save_png(fr, f"{hid}_idle_{idx}", idle_ax)
        manifest[f"{hid}_idle"] = _save_png(idle16[0], f"{hid}_idle", idle_ax)

        walk24, walk_ax = build_walk_24(quads, spec)
        for idx, fr in enumerate(walk24, 1):
            manifest[f"{hid}_walk_{idx}"] = _save_png(fr, f"{hid}_walk_{idx}", walk_ax)

        jump8, jump_ax = build_jump_8(quads, spec)
        for idx, fr in enumerate(jump8, 1):
            manifest[f"{hid}_jump_{idx}"] = _save_png(fr, f"{hid}_jump_{idx}", jump_ax)
        manifest[f"{hid}_jump"] = dict(manifest[f"{hid}_jump_5"])
        manifest[f"{hid}_jump_rise"] = dict(manifest[f"{hid}_jump_2"])
        manifest[f"{hid}_jump_apex"] = dict(manifest[f"{hid}_jump_5"])
        manifest[f"{hid}_jump_fall"] = dict(manifest[f"{hid}_jump_7"])

        combo18, combo_ax = build_combo_18(q_idle, q_atk, spec["glow"], spec["core"])
        for c_idx in range(3):
            for f_idx in range(6):
                ckey = f"{hid}_attack_c{c_idx + 1}_{f_idx + 1}"
                manifest[ckey] = _save_png(combo18[c_idx * 6 + f_idx], ckey, combo_ax)
        manifest[f"{hid}_attack_slash"] = _save_png(combo18[2], f"{hid}_attack_slash", combo_ax)
        manifest[f"{hid}_attack_slash_1"] = dict(manifest[f"{hid}_attack_c1_3"])
        manifest[f"{hid}_attack_slash_2"] = dict(manifest[f"{hid}_attack_c2_3"])
        manifest[f"{hid}_attack_slash_3"] = dict(manifest[f"{hid}_attack_c3_3"])

        dash6, dash_ax = build_dash_6(q_run_a, unhunch_deg=float(spec["run_body"][2]))
        for idx, fr in enumerate(dash6, 1):
            manifest[f"{hid}_dash_{idx}"] = _save_png(fr, f"{hid}_dash_{idx}", dash_ax)
        manifest[f"{hid}_dash"] = dict(manifest[f"{hid}_dash_3"])

        blast8, blast_ax = build_blast_and_ult_8(q_atk, q_idle, spec["glow"], is_ult=False)
        for idx, fr in enumerate(blast8, 1):
            manifest[f"{hid}_attack_blast_{idx}"] = _save_png(fr, f"{hid}_attack_blast_{idx}", blast_ax)
        manifest[f"{hid}_attack_blast"] = dict(manifest[f"{hid}_attack_blast_3"])

        ult8, ult_ax = build_blast_and_ult_8(q_atk, q_idle, spec["glow"], is_ult=True)
        for idx, fr in enumerate(ult8, 1):
            manifest[f"{hid}_cast_ult_{idx}"] = _save_png(fr, f"{hid}_cast_ult_{idx}", ult_ax)

        hurt4, hurt_ax = build_hurt_4(q_idle)
        for idx, fr in enumerate(hurt4, 1):
            manifest[f"{hid}_hit_reaction_{idx}"] = _save_png(fr, f"{hid}_hit_reaction_{idx}", hurt_ax)
        manifest[f"{hid}_hit_reaction"] = dict(manifest[f"{hid}_hit_reaction_2"])

        contact_rows.append(
            (
                hid,
                [
                    idle16[0],
                    walk24[0],
                    walk24[6],
                    walk24[12],
                    walk24[18],
                    jump8[1],
                    jump8[4],
                    jump8[6],
                    combo18[14],
                ],
            )
        )
        print(f"   -> Done {hid}: idle={idle16[0].shape[1]}x{idle16[0].shape[0]} (ax={idle_ax}), walk24={walk24[0].shape[1]}x{walk24[0].shape[0]} (ax={walk_ax}), jump8={jump8[1].shape[1]}x{jump8[1].shape[0]} (ax={jump_ax})")

    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")

    # Build visual QA contact sheet of all 7 painted heroes, 2-leg crossover run & upright jump!
    cols = ["IDLE", "RUN_1 (R-LEAD)", "RUN_7 (PASS)", "RUN_13 (L-LEAD!)", "RUN_19 (PASS)", "JUMP_RISE", "JUMP_APEX", "JUMP_FALL", "COMBO_3"]
    cw, ch = 185, 208
    sheet = Image.new("RGBA", (145 + len(cols) * cw, 44 + len(contact_rows) * ch), (11, 20, 34, 255))
    sd = ImageDraw.Draw(sheet)
    for ci, cname in enumerate(cols):
        sd.text((150 + ci * cw + 14, 14), cname, fill=(160, 232, 255, 255))
    for ri, (hid, imgs) in enumerate(contact_rows):
        y_top = 42 + ri * ch
        sd.line([(10, y_top + ch - 14), (sheet.width - 10, y_top + ch - 14)], fill=(45, 80, 115, 255), width=1)
        sd.text((12, y_top + 82), hid.replace("_", "\n").upper(), fill=(255, 255, 255, 255))
        for ci, arr in enumerate(imgs):
            im = Image.fromarray(arr, mode="RGBA")
            sc = min(1.0, 174 / max(1, im.width), 186 / max(1, im.height))
            dw, dh = max(1, int(im.width * sc)), max(1, int(im.height * sc))
            if sc < 0.999:
                im = im.resize((dw, dh), Image.Resampling.LANCZOS)
            cx = 150 + ci * cw + cw // 2
            by = y_top + ch - 14
            sheet.alpha_composite(im, (cx - dw // 2, by - dh))

    sheet_out = SCRATCH_DIR / "all_7_painted_heroes_sheet.png"
    sheet.save(sheet_out)
    print(f"Saved HD painted contact sheet -> {sheet_out}")

    # Build visual QA contact sheet for all 28 painted HD skill icons!
    if icon_rows:
        ic_cols = ["J · BASIC", "K · SKILL 1", "L · SKILL 2", "U · ULTIMATE"]
        iw, ih = 152, 148
        ic_sheet = Image.new("RGBA", (150 + len(ic_cols) * iw, 44 + len(icon_rows) * ih), (9, 17, 29, 255))
        idraw = ImageDraw.Draw(ic_sheet)
        for ci, cname in enumerate(ic_cols):
            idraw.text((155 + ci * iw + 24, 14), cname, fill=(255, 228, 92, 255))
        for ri, (hid, icons) in enumerate(icon_rows):
            y_top = 42 + ri * ih
            idraw.text((14, y_top + 56), hid.replace("_", "\n").upper(), fill=(255, 255, 255, 255))
            for ci, ic_arr in enumerate(icons):
                ic_im = Image.fromarray(ic_arr, mode="RGBA")
                ic_sheet.alpha_composite(ic_im, (155 + ci * iw + (iw - 128) // 2, y_top + (ih - 128) // 2))
        ic_out = SCRATCH_DIR / "all_28_painted_skill_icons.png"
        ic_sheet.save(ic_out)
        print(f"Saved 28 HD painted skill icons contact sheet -> {ic_out}")


if __name__ == "__main__":
    main()

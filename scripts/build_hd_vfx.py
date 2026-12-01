"""Lossless HD Anime 2D VFX Extractor & 8-Frame Sequence Synthesizer.

Replaces low-res legacy fx_*.png thumbnails and jagged MS-Paint polygons with
crisp 220-340px hand-painted 2D anime VFX extracted from 4 bespoke HD 2x2 sheets:
  1. vfx_hd_slashes_impacts_1796094169675.jpg -> fx_slash_anim_1..8, fx_hit_1..8, fx_blast_anim_1..8, fx_ground_crack
  2. vfx_hd_fire_plasma_volt_1796094191305.jpg -> fx_fire_vortex_1..8, fx_nova_vortex_1..8, fx_meteor_1..8, fx_nova_pillar_1..8, fx_volt_bolt_1..8
  3. vfx_hd_wind_void_boom_1796094155706.jpg   -> fx_wind_tornado_1..8, fx_void_orb_1..8, fx_void_rift_1..8, fx_boom_fire_1..8, fx_boom_energy_1..8
  4. vfx_hd_earth_cryo_dome_1796094177739.jpg  -> fx_earth_spire_1..8, fx_ice_monolith_1..8, fx_cryo_blizzard_1..8, fx_volt_dome_1..8
"""
from __future__ import annotations

import json
import math
import os
import time
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "public" / "assets" / "game"
MANIFEST_PATH = ROOT / "src" / "config" / "sprites.json"
ARTIFACT_DIR = Path(r"C:\Users\ADMIN\.gemini\antigravity\brain\5758b681-aadb-4d9f-9bc6-719a159f9220")
SCRATCH_DIR = ARTIFACT_DIR / "scratch"

SHEETS = {
    "slashes": ARTIFACT_DIR / "vfx_hd_slashes_impacts_1796094169675.jpg",
    "fire_plasma_volt": ARTIFACT_DIR / "vfx_hd_fire_plasma_volt_1796094191305.jpg",
    "wind_void_boom": ARTIFACT_DIR / "vfx_hd_wind_void_boom_1796094155706.jpg",
    "earth_cryo_dome": ARTIFACT_DIR / "vfx_hd_earth_cryo_dome_1796094177739.jpg",
    "sakuga_slash": ARTIFACT_DIR / "vfx_sakuga_slash_strip_1796106401214.jpg",
    "sakuga_boom": ARTIFACT_DIR / "vfx_sakuga_explosion_strip_1796106400200.jpg",
    "projectiles": ARTIFACT_DIR / "vfx_hd_projectiles_pack_1796106418230.jpg",
    "particles_runes": ARTIFACT_DIR / "vfx_hd_particles_runes_pack_clean_1796106421892.jpg",
}


def _save_png(arr: np.ndarray, key: str, ax: float = 0.5) -> dict[str, str | int | float]:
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


def _find_gutter(energy_map: np.ndarray, axis: int, frac: float = 0.5, span: float = 0.10) -> int:
    proj = energy_map.sum(axis=1 if axis == 0 else 0)
    n = len(proj)
    lo, hi = max(1, int(n * (frac - span))), min(n - 1, int(n * (frac + span)))
    mid = int(n * frac)
    return min(range(lo, hi), key=lambda i: (float(proj[i]), abs(i - mid)))


def split_black_sheet_4(path: Path) -> list[np.ndarray]:
    rgb = np.asarray(Image.open(path).convert("RGB"), dtype=np.float32)
    lum = rgb.max(axis=2)
    fg = np.clip((lum - 18.0) / 40.0, 0.0, 1.0)
    sy = _find_gutter(fg, axis=0)
    sx = _find_gutter(fg, axis=1)
    u8 = rgb.astype(np.uint8)
    return [u8[:sy, :sx], u8[:sy, sx:], u8[sy:, :sx], u8[sy:, sx:]]


def split_grid_4x2(path: Path) -> list[np.ndarray]:
    """Splits a 4-column x 2-row black-bg sprite strip into 8 ordered cells cleanly."""
    rgb = np.asarray(Image.open(path).convert("RGB"), dtype=np.float32)
    lum = rgb.max(axis=2)
    fg = np.clip((lum - 16.0) / 36.0, 0.0, 1.0)
    sy = _find_gutter(fg, axis=0, frac=0.50, span=0.10)
    x1 = _find_gutter(fg, axis=1, frac=0.25, span=0.07)
    x2 = _find_gutter(fg, axis=1, frac=0.50, span=0.07)
    x3 = _find_gutter(fg, axis=1, frac=0.75, span=0.07)
    u8 = rgb.astype(np.uint8)
    xs = [0, x1, x2, x3, u8.shape[1]]
    ys = [(0, sy), (sy, u8.shape[0])]
    cells: list[np.ndarray] = []
    for y0, y1 in ys:
        for i in range(4):
            cells.append(u8[y0:y1, xs[i] : xs[i + 1]])
    return cells


def split_green_sheet_4(path: Path) -> list[np.ndarray]:
    rgb = np.asarray(Image.open(path).convert("RGB"), dtype=np.float32)
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    excess = g - np.maximum(r, b)
    fg = (excess <= 30.0).astype(np.float32)
    sy = _find_gutter(fg, axis=0)
    sx = _find_gutter(fg, axis=1)
    u8 = rgb.astype(np.uint8)
    return [u8[:sy, :sx], u8[:sy, sx:], u8[sy:, :sx], u8[sy:, sx:]]


def extract_luminous_black_bg(
    q_rgb: np.ndarray,
    *,
    white_tint_mask: bool = False,
    preserve_dark_core: bool = False,
    boost_sat: float = 1.06,
) -> np.ndarray:
    """Lossless extraction from pure #000000 black background with un-premultiplied glow RGB (ZERO grey halos!)."""
    arr = q_rgb.astype(np.float32)
    v = arr.max(axis=2) / 255.0
    # Strip faint JPEG dark compression dust below ~4.5% luminance cleanly
    t = np.clip((v - 0.045) / 0.88, 0.0, 1.0)
    alpha = np.power(t * t * (3.0 - 2.0 * t), 0.78)

    # Un-premultiply RGB so faint glow pixels retain full vivid chromatic hue instead of darkening toward mud!
    denom = np.maximum(0.11, alpha)[:, :, None]
    unmul = np.clip(arr / denom, 0.0, 255.0)

    if white_tint_mask:
        # Pure blazing white RGB so Phaser setTint(pal.main) produces vibrant saturated elemental hues!
        lum = np.clip(unmul.max(axis=2), 210.0, 255.0)
        unmul[:, :, 0] = lum
        unmul[:, :, 1] = lum
        unmul[:, :, 2] = lum
    elif boost_sat != 1.0:
        mean_c = unmul.mean(axis=2, keepdims=True)
        unmul = np.clip(mean_c + (unmul - mean_c) * boost_sat, 0.0, 255.0)

    # For black-hole singularity (fx_void_orb): flood-fill exterior black from borders, fill enclosed interior black core as opaque obsidian!
    if preserve_dark_core:
        h, w = alpha.shape
        dark = alpha < 0.22
        vis = np.zeros((h, w), dtype=bool)
        dq: deque[tuple[int, int]] = deque()
        for x in range(w):
            for y in (0, h - 1):
                if dark[y, x] and not vis[y, x]:
                    vis[y, x] = True
                    dq.append((y, x))
        for y in range(h):
            for x in (0, w - 1):
                if dark[y, x] and not vis[y, x]:
                    vis[y, x] = True
                    dq.append((y, x))
        while dq:
            cy, cx = dq.popleft()
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= ny < h and 0 <= nx < w and not vis[ny, nx] and dark[ny, nx]:
                    vis[ny, nx] = True
                    dq.append((ny, nx))
        interior_hole = dark & (~vis)
        # Keep only central large event-horizon cavity (filter tiny star speckles)
        ys_h, xs_h = np.where(interior_hole)
        if ys_h.size > 400:
            # Find biggest interior hole connected component
            h_vis = np.zeros((h, w), dtype=bool)
            best_c: list[tuple[int, int]] = []
            for y in range(h):
                for x in np.nonzero(interior_hole[y] & ~h_vis[y])[0]:
                    if h_vis[y, x]:
                        continue
                    comp: list[tuple[int, int]] = []
                    q2 = deque([(y, x)])
                    h_vis[y, x] = True
                    while q2:
                        cy, cx = q2.popleft()
                        comp.append((cy, cx))
                        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                            if 0 <= ny < h and 0 <= nx < w and not h_vis[ny, nx] and interior_hole[ny, nx]:
                                h_vis[ny, nx] = True
                                q2.append((ny, nx))
                    if len(comp) > len(best_c):
                        best_c = comp
            if len(best_c) > 400:
                cy_c = [p[0] for p in best_c]
                cx_c = [p[1] for p in best_c]
                core_mask = np.zeros((h, w), dtype=bool)
                core_mask[cy_c, cx_c] = True
                # Soft 3px feather around inner photon ring
                feather = np.asarray(Image.fromarray((core_mask.astype(np.uint8) * 255), mode="L").filter(ImageFilter.MaxFilter(5)), dtype=bool)
                alpha[core_mask] = 1.0
                unmul[core_mask, :] = np.array([3.0, 2.0, 9.0], dtype=np.float32)
                ring_edge = feather & (~core_mask)
                alpha[ring_edge] = np.maximum(alpha[ring_edge], 0.88)

    out = np.zeros((q_rgb.shape[0], q_rgb.shape[1], 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(unmul, 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    out[out[:, :, 3] < 8] = 0
    return out


def extract_chroma_green_vfx(q_rgb: np.ndarray, remove_interior_holes: bool = False) -> np.ndarray:
    arr = q_rgb.astype(np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    excess = g - np.maximum(r, b)
    h, w = excess.shape

    bg_cand = excess > 24.0
    if remove_interior_holes:
        bg_mask = bg_cand | (excess > 52.0)
    else:
        vis = np.zeros((h, w), dtype=bool)
        dq: deque[tuple[int, int]] = deque()
        for x in range(w):
            for y in (0, h - 1):
                if bg_cand[y, x] and not vis[y, x]:
                    vis[y, x] = True
                    dq.append((y, x))
        for y in range(h):
            for x in (0, w - 1):
                if bg_cand[y, x] and not vis[y, x]:
                    vis[y, x] = True
                    dq.append((y, x))
        while dq:
            cy, cx = dq.popleft()
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= ny < h and 0 <= nx < w and not vis[ny, nx] and bg_cand[ny, nx]:
                    vis[ny, nx] = True
                    dq.append((ny, nx))
        bg_mask = vis | (excess > 64.0)

    bg_pil = Image.fromarray((bg_mask.astype(np.uint8) * 255), mode="L")
    near_bg = np.asarray(bg_pil.filter(ImageFilter.MaxFilter(5)), dtype=np.float32) > 128.0
    alpha = np.ones((h, w), dtype=np.float32)
    alpha[bg_mask] = 0.0
    edge = near_bg & (~bg_mask)
    edge_a = np.clip(1.0 - (excess - 6.0) / 48.0, 0.0, 1.0)
    alpha[edge] = np.minimum(alpha[edge], edge_a[edge])

    or_, og, ob = r.copy(), g.copy(), b.copy()
    spill = near_bg & (excess > 0.0)
    og[spill] = np.minimum(og[spill], np.maximum(or_[spill], ob[spill]))
    # Extra gentle global despill on strong green outliers inside glowing semi-transparent edges
    soft_spill = (excess > 8.0) & (~bg_mask)
    og[soft_spill] = np.minimum(og[soft_spill], np.maximum(or_[soft_spill], ob[soft_spill]) + 6.0)

    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, 0] = np.clip(or_, 0, 255).astype(np.uint8)
    out[:, :, 1] = np.clip(og, 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip(ob, 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    out[out[:, :, 3] < 12] = 0
    return out


def trim_fit_box(rgba: np.ndarray, box_w: int, box_h: int, pad: int = 8, bottom_align: bool = False) -> np.ndarray:
    """Crops tight bounding box, resizes proportionally to fit inside (box_w-2*pad, box_h-2*pad), centers or bottom-aligns."""
    ys, xs = np.where(rgba[:, :, 3] >= 16)
    h, w = rgba.shape[:2]
    if not ys.size:
        return np.zeros((box_h, box_w, 4), dtype=np.uint8)
    x0, x1 = max(0, int(xs.min()) - 2), min(w, int(xs.max()) + 3)
    y0, y1 = max(0, int(ys.min()) - 2), min(h, int(ys.max()) + 3)
    crop = Image.fromarray(rgba[y0:y1, x0:x1], mode="RGBA")
    inner_w = box_w - pad * 2
    inner_h = box_h - pad * (1 if bottom_align else 2)
    sc = min(inner_w / max(1, crop.width), inner_h / max(1, crop.height))
    tw = max(1, int(round(crop.width * sc)))
    th = max(1, int(round(crop.height * sc)))
    resized = crop.resize((tw, th), Image.Resampling.LANCZOS)
    r_arr = np.asarray(resized, dtype=np.uint8).copy()
    sharp = np.asarray(resized.convert("RGB").filter(ImageFilter.UnsharpMask(radius=0.75, percent=55, threshold=3)), dtype=np.uint8)
    solid = r_arr[:, :, 3] >= 165
    r_arr[solid, :3] = sharp[solid]

    canvas = np.zeros((box_h, box_w, 4), dtype=np.uint8)
    ox = (box_w - tw) // 2
    oy = (box_h - th - 2) if bottom_align else (box_h - th) // 2
    canvas[oy : oy + th, ox : ox + tw] = r_arr
    return canvas


def _smoothstep(e0: float, e1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - e0) / max(1e-5, e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _bilinear_warp(rgba: np.ndarray, sx: np.ndarray, sy: np.ndarray) -> np.ndarray:
    h, w = rgba.shape[:2]
    x0 = np.floor(sx).astype(np.int32)
    y0 = np.floor(sy).astype(np.int32)
    x1 = x0 + 1
    y1 = y0 + 1
    valid = (x0 >= 0) & (x1 < w) & (y0 >= 0) & (y1 < h)
    wx = sx - x0
    wy = sy - y0
    fa = rgba[:, :, 3:4].astype(np.float32) / 255.0
    pm = np.concatenate([rgba[:, :, :3].astype(np.float32) * fa, fa * 255.0], axis=2)

    cx0, cx1 = np.clip(x0, 0, w - 1), np.clip(x1, 0, w - 1)
    cy0, cy1 = np.clip(y0, 0, h - 1), np.clip(y1, 0, h - 1)
    out_pm = np.zeros((h, w, 4), dtype=np.float32)
    for c in range(4):
        ch = pm[:, :, c]
        v00 = np.where(valid, ch[cy0, cx0], 0.0)
        v10 = np.where(valid, ch[cy0, cx1], 0.0)
        v01 = np.where(valid, ch[cy1, cx0], 0.0)
        v11 = np.where(valid, ch[cy1, cx1], 0.0)
        out_pm[:, :, c] = (v00 * (1.0 - wx) + v10 * wx) * (1.0 - wy) + (v01 * (1.0 - wx) + v11 * wx) * wy

    out = np.zeros((h, w, 4), dtype=np.uint8)
    oa = out_pm[:, :, 3]
    vis = oa > 6.0
    inv_a = np.where(vis, 255.0 / np.maximum(1.0, oa), 0.0)
    for c in range(3):
        out[:, :, c] = np.clip(out_pm[:, :, c] * inv_a, 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(oa, 0, 255).astype(np.uint8)
    return out


def _apply_soft_rim_fade(arr: np.ndarray, rim_frac: float = 0.05) -> np.ndarray:
    h, w = arr.shape[:2]
    yy = np.linspace(-1.0, 1.0, h, dtype=np.float32)[:, None]
    xx = np.linspace(-1.0, 1.0, w, dtype=np.float32)[None, :]
    d = np.maximum(np.abs(xx), np.abs(yy))
    fade = np.clip((1.0 - d) / rim_frac, 0.0, 1.0)
    out = arr.copy()
    out[:, :, 3] = np.clip(out[:, :, 3].astype(np.float32) * fade, 0, 255).astype(np.uint8)
    return out


def hue_shift_to_plasma(arr: np.ndarray) -> np.ndarray:
    """Shifts fiery orange-gold explosion/vortex art into blazing electric cyan-sapphire plasma cleanly."""
    f = arr.astype(np.float32)
    r, g, b, a = f[:, :, 0], f[:, :, 1], f[:, :, 2], f[:, :, 3]
    hot = np.clip((np.minimum(g, b) - 180.0) / 75.0, 0.0, 1.0)
    lum = np.clip(r * 0.45 + g * 0.45 + b * 0.1, 0.0, 255.0)
    nr = np.clip(lum * (0.18 + 0.82 * hot), 0, 255)
    ng = np.clip(lum * (0.86 + 0.14 * hot), 0, 255)
    nb = np.clip(np.maximum(lum * 1.15, g * 1.25), 0, 255)
    out = np.zeros_like(arr)
    out[:, :, 0] = nr.astype(np.uint8)
    out[:, :, 1] = ng.astype(np.uint8)
    out[:, :, 2] = nb.astype(np.uint8)
    out[:, :, 3] = a.astype(np.uint8)
    return out


# ==============================================================================
# 8-FRAME PROCEDURAL MOTION SYNTHESIZERS OVER GENUINE PAINTED HD VFX
# ==============================================================================

def synth_slash_8(base: np.ndarray) -> list[np.ndarray]:
    h, w = base.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cx, cy = w * 0.44, h * 0.50
    ang = np.arctan2(yy - cy, xx - cx)  # -pi .. pi, 0 is pure right (+X), -pi/2 top, +pi/2 bottom
    frames: list[np.ndarray] = []
    # Polar arc sweeps from top (-2.1 rad) across front (0) to bottom (+2.1 rad)!
    specs = [
        (-2.2, -0.3, 0.92, 0.95),
        (-2.2, 0.7, 0.97, 1.00),
        (-2.1, 2.2, 1.02, 1.06),
        (-1.4, 2.3, 1.04, 1.04),
        (-0.5, 2.4, 1.05, 0.92),
        (0.3, 2.4, 1.06, 0.72),
        (0.9, 2.5, 1.08, 0.48),
        (1.4, 2.6, 1.10, 0.25),
    ]
    for a0, a1, sc, br in specs:
        dx, dy = (xx - cx) / sc, (yy - cy) / sc
        fr = _bilinear_warp(base, cx + dx, cy + dy)
        mask = _smoothstep(a0 - 0.35, a0 + 0.2, ang) * (1.0 - _smoothstep(a1 - 0.25, a1 + 0.25, ang))
        fr[:, :, 3] = np.clip(fr[:, :, 3].astype(np.float32) * mask * br, 0, 255).astype(np.uint8)
        frames.append(_apply_soft_rim_fade(fr))
    return frames


def synth_radial_burst_8(base: np.ndarray, *, preserve_core: bool = False) -> list[np.ndarray]:
    h, w = base.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cx, cy = w * 0.5, h * 0.5
    rad = np.hypot(xx - cx, yy - cy) / (min(w, h) * 0.5)
    # 8-frame ignition -> peak expansion -> curling dissolve
    specs = [
        (0.55, 0.00, 1.12, 0.45),
        (0.78, 0.08, 1.18, 0.78),
        (0.96, 0.16, 1.12, 1.00),
        (1.03, 0.24, 1.04, 1.02),
        (1.07, 0.32, 0.96, 0.92),
        (1.10, 0.40, 0.88, 0.74),
        (1.13, 0.48, 0.78, 0.48),
        (1.16, 0.56, 0.65, 0.24),
    ]
    frames: list[np.ndarray] = []
    for sc, rot, glow_gain, op in specs:
        ca, sa = math.cos(rot), math.sin(rot)
        dx, dy = (xx - cx) / sc, (yy - cy) / sc
        sx = cx + dx * ca + dy * sa
        sy = cy - dx * sa + dy * ca
        fr = _bilinear_warp(base, sx, sy)
        if glow_gain != 1.0 and not preserve_core:
            fr[:, :, :3] = np.clip(fr[:, :, :3].astype(np.float32) * glow_gain, 0, 255).astype(np.uint8)
        # On fade frames (5..8), gently hollow out inner core while shockwave ring expands outward!
        if op < 0.8:
            hollow = _smoothstep(0.18 * (1.0 - op), 0.55 * (1.0 - op) + 0.1, rad)
            fr[:, :, 3] = np.clip(fr[:, :, 3].astype(np.float32) * op * (0.45 + 0.55 * hollow), 0, 255).astype(np.uint8)
        else:
            fr[:, :, 3] = np.clip(fr[:, :, 3].astype(np.float32) * op, 0, 255).astype(np.uint8)
        frames.append(_apply_soft_rim_fade(fr))
    return frames


def synth_blast_cone_8(base: np.ndarray) -> list[np.ndarray]:
    h, w = base.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cy = h * 0.5
    specs = [
        (0.68, 0.88, -14.0, 0.90),
        (0.86, 0.96, -8.0, 1.00),
        (0.98, 1.00, -2.0, 1.05),
        (1.00, 0.98, 2.0, 0.95),
        (1.02, 0.92, 4.0, 0.80),
        (1.03, 0.86, 4.0, 0.58),
        (1.04, 0.78, 2.0, 0.36),
        (1.04, 0.70, 0.0, 0.18),
    ]
    frames: list[np.ndarray] = []
    for k, (sx_sc, sy_sc, shx, op) in enumerate(specs):
        ph = k * 0.78
        ripple = np.sin(ph - xx * 0.06) * 2.5
        sx = (xx - w * 0.5 - shx) / sx_sc + w * 0.5
        sy = (yy - cy - ripple) / sy_sc + cy
        fr = _bilinear_warp(base, sx, sy)
        fr[:, :, 3] = np.clip(fr[:, :, 3].astype(np.float32) * op, 0, 255).astype(np.uint8)
        frames.append(_apply_soft_rim_fade(fr))
    return frames


def synth_vortex_or_pillar_8(base: np.ndarray, *, wave_amp: float = 4.2, rise_fade: bool = True) -> list[np.ndarray]:
    h, w = base.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cx = w * 0.5
    frames: list[np.ndarray] = []
    for k in range(8):
        ph = (k / 8.0) * math.pi * 2.0
        # Seamless looping helical wave traveling from ground upward
        dx = np.sin(ph + yy * 0.048) * wave_amp * _smoothstep(h * 0.96, h * 0.25, yy)
        dy = math.cos(ph) * 2.5
        sc_x = 0.96 + 0.06 * math.sin(ph)
        sx = cx + (xx - cx - dx) / sc_x
        sy = yy - dy
        fr = _bilinear_warp(base, sx, sy)
        pulse = 0.92 + 0.12 * math.sin(ph)
        fr[:, :, :3] = np.clip(fr[:, :, :3].astype(np.float32) * pulse, 0, 255).astype(np.uint8)
        if rise_fade:
            frames.append(_apply_soft_rim_fade(fr))
        else:
            frames.append(fr)
    return frames


def synth_volt_bolt_8(base: np.ndarray) -> list[np.ndarray]:
    h, w = base.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    frames: list[np.ndarray] = []
    for k in range(8):
        src = np.ascontiguousarray(base[:, ::-1, :]) if (k % 2 == 1) else base
        ph = (k / 8.0) * math.pi * 2.0
        jitter_x = np.sin(yy * 0.11 + ph * 2.0) * 5.0 + math.cos(ph * 3.0) * 3.0
        sc_x = 0.94 + 0.1 * ((k % 3) / 2.0)
        sx = w * 0.5 + (xx - w * 0.5 - jitter_x) / sc_x
        fr = _bilinear_warp(src, sx, yy)
        flash = 1.15 if k in (1, 3, 5) else 0.95
        fr[:, :, :3] = np.clip(fr[:, :, :3].astype(np.float32) * flash, 0, 255).astype(np.uint8)
        if k >= 6:
            fr[:, :, 3] = np.clip(fr[:, :, 3].astype(np.float32) * (0.72 if k == 6 else 0.42), 0, 255).astype(np.uint8)
        frames.append(_apply_soft_rim_fade(fr))
    return frames


def synth_meteor_8(base: np.ndarray) -> list[np.ndarray]:
    h, w = base.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    frames: list[np.ndarray] = []
    # Diagonal comet tail streaks toward top-left; flicker ripples along tail!
    dist_tl = ((w - xx) + (h - yy)) * 0.04
    for k in range(8):
        ph = (k / 8.0) * math.pi * 2.0
        turb = np.sin(ph + dist_tl) * 3.5
        sc = 0.96 + 0.05 * math.sin(ph)
        sx = w * 0.5 + (xx - w * 0.5 - turb * 0.6) / sc
        sy = h * 0.5 + (yy - h * 0.5 - turb * 0.6) / sc
        fr = _bilinear_warp(base, sx, sy)
        fr[:, :, :3] = np.clip(fr[:, :, :3].astype(np.float32) * (0.95 + 0.12 * math.sin(ph)), 0, 255).astype(np.uint8)
        frames.append(_apply_soft_rim_fade(fr))
    return frames


def synth_rotating_disc_8(base: np.ndarray, *, preserve_core: bool = False) -> list[np.ndarray]:
    h, w = base.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cx, cy = w * 0.5, h * 0.5
    frames: list[np.ndarray] = []
    for k in range(8):
        ph = (k / 8.0) * math.pi * 2.0
        # Gentle harmonic swirl/pulse so non-circular accretion disks & mandalas loop seamlessly
        rot = ph * 0.125 if preserve_core else ph * 0.25
        ca, sa = math.cos(rot), math.sin(rot)
        sc = 0.96 + 0.05 * math.sin(ph)
        dx, dy = (xx - cx) / sc, (yy - cy) / sc
        sx = cx + dx * ca + dy * sa
        sy = cy - dx * sa + dy * ca
        fr = _bilinear_warp(base, sx, sy)
        if not preserve_core:
            fr[:, :, :3] = np.clip(fr[:, :, :3].astype(np.float32) * (0.94 + 0.12 * math.sin(ph)), 0, 255).astype(np.uint8)
        frames.append(_apply_soft_rim_fade(fr))
    return frames


def synth_erupt_solid_8(base: np.ndarray) -> list[np.ndarray]:
    """8-frame upward volcanic/glacial crystal eruption anchored cleanly to floor_y (for NORMAL blend)."""
    h, w = base.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cx = w * 0.5
    # (y_scale, x_scale, glow_mul, opacity)
    specs = [
        (0.45, 0.92, 1.15, 0.92),
        (0.78, 0.97, 1.12, 1.00),
        (1.02, 1.01, 1.08, 1.00),
        (1.00, 1.00, 1.02, 1.00),
        (1.00, 1.00, 1.00, 1.00),
        (0.99, 1.00, 0.98, 0.96),
        (0.95, 1.02, 0.94, 0.72),
        (0.88, 1.04, 0.90, 0.40),
    ]
    frames: list[np.ndarray] = []
    for sy_sc, sx_sc, gl, op in specs:
        sx = cx + (xx - cx) / sx_sc
        sy = (h - 2) - ((h - 2) - yy) / sy_sc
        fr = _bilinear_warp(base, sx, sy)
        fr[:, :, :3] = np.clip(fr[:, :, :3].astype(np.float32) * gl, 0, 255).astype(np.uint8)
        fr[:, :, 3] = np.clip(fr[:, :, 3].astype(np.float32) * op, 0, 255).astype(np.uint8)
        frames.append(fr)
    return frames


def synth_void_rift_8(base: np.ndarray) -> list[np.ndarray]:
    h, w = base.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cx, cy = w * 0.5, h * 0.5
    specs = [
        (0.48, 0.52, 0.0, 0.72),
        (0.82, 0.86, 0.04, 0.96),
        (1.02, 1.02, 0.0, 1.00),
        (1.05, 0.98, -0.04, 1.02),
        (1.00, 1.04, 0.03, 0.98),
        (0.94, 0.94, -0.02, 0.85),
        (0.84, 0.72, 0.02, 0.58),
        (0.72, 0.45, 0.0, 0.30),
    ]
    frames: list[np.ndarray] = []
    for sc_x, sc_y, rot, op in specs:
        ca, sa = math.cos(rot), math.sin(rot)
        dx, dy = (xx - cx) / sc_x, (yy - cy) / sc_y
        fr = _bilinear_warp(base, cx + dx * ca + dy * sa, cy - dx * sa + dy * ca)
        fr[:, :, 3] = np.clip(fr[:, :, 3].astype(np.float32) * op, 0, 255).astype(np.uint8)
        frames.append(_apply_soft_rim_fade(fr))
    return frames


def synth_dome_8(base: np.ndarray) -> list[np.ndarray]:
    h, w = base.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    frames: list[np.ndarray] = []
    for k in range(8):
        ph = (k / 8.0) * math.pi * 2.0
        jitter = np.sin(ph + yy * 0.08 + xx * 0.04) * 2.2
        fr = _bilinear_warp(base, xx - jitter, yy - math.cos(ph) * 1.5)
        pulse = 0.90 + 0.16 * math.sin(ph * 2.0)
        fr[:, :, :3] = np.clip(fr[:, :, :3].astype(np.float32) * pulse, 0, 255).astype(np.uint8)
        frames.append(_apply_soft_rim_fade(fr))
    return frames


def fit_strip_frames(raw_frames: list[np.ndarray], box_w: int, box_h: int, pad: int = 12) -> list[np.ndarray]:
    """Fits 8 extracted animation frames using ONE uniform scale derived from their largest extent so small ignition/dissolve frames retain true anime animation proportions!"""
    max_cw = 1
    max_ch = 1
    bboxes: list[tuple[int, int, int, int] | None] = []
    for rgba in raw_frames:
        ys, xs = np.where(rgba[:, :, 3] >= 16)
        if not ys.size:
            bboxes.append(None)
            continue
        x0, x1 = int(xs.min()), int(xs.max()) + 1
        y0, y1 = int(ys.min()), int(ys.max()) + 1
        bboxes.append((x0, y0, x1, y1))
        max_cw = max(max_cw, x1 - x0)
        max_ch = max(max_ch, y1 - y0)

    inner_w = box_w - pad * 2
    inner_h = box_h - pad * 2
    sc = min(inner_w / max(1, max_cw), inner_h / max(1, max_ch))

    out_frames: list[np.ndarray] = []
    for rgba, bb in zip(raw_frames, bboxes):
        if bb is None:
            out_frames.append(np.zeros((box_h, box_w, 4), dtype=np.uint8))
            continue
        x0, y0, x1, y1 = bb
        crop = Image.fromarray(rgba[y0:y1, x0:x1], mode="RGBA")
        tw = max(1, int(round(crop.width * sc)))
        th = max(1, int(round(crop.height * sc)))
        resized = crop.resize((tw, th), Image.Resampling.LANCZOS)
        r_arr = np.asarray(resized, dtype=np.uint8).copy()
        sharp = np.asarray(resized.convert("RGB").filter(ImageFilter.UnsharpMask(radius=0.75, percent=50, threshold=3)), dtype=np.uint8)
        solid = r_arr[:, :, 3] >= 165
        r_arr[solid, :3] = sharp[solid]
        canvas = np.zeros((box_h, box_w, 4), dtype=np.uint8)
        ox = (box_w - tw) // 2
        oy = (box_h - th) // 2
        canvas[oy : oy + th, ox : ox + tw] = _apply_soft_rim_fade(r_arr, rim_frac=0.04)
        out_frames.append(canvas)
    return out_frames


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
    manifest: dict[str, dict] = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))

    # 1. Split & extract true 8-frame sakuga slash & explosion strips!
    slash_cells = split_grid_4x2(SHEETS["sakuga_slash"])
    sakuga_slash_raw = [extract_luminous_black_bg(c, white_tint_mask=True) for c in slash_cells]
    sakuga_slash_frames = fit_strip_frames(sakuga_slash_raw, 240, 240, pad=10)

    boom_cells = split_grid_4x2(SHEETS["sakuga_boom"])
    sakuga_boom_raw = [extract_luminous_black_bg(c, boost_sat=1.1) for c in boom_cells]
    sakuga_boom_fire_frames = fit_strip_frames(sakuga_boom_raw, 256, 256, pad=12)
    sakuga_boom_energy_frames = [hue_shift_to_plasma(f) for f in sakuga_boom_fire_frames]

    # 2. Extract 4 right-facing HD anime projectiles + 4 utility VFX assets
    q_proj = split_black_sheet_4(SHEETS["projectiles"])
    proj_plasma = trim_fit_box(extract_luminous_black_bg(q_proj[0], boost_sat=1.1), 220, 132, pad=8)
    proj_volt = trim_fit_box(extract_luminous_black_bg(q_proj[1], boost_sat=1.12), 220, 132, pad=8)
    proj_cryo = trim_fit_box(extract_luminous_black_bg(q_proj[2], boost_sat=1.1), 220, 132, pad=8)
    proj_wind = trim_fit_box(extract_luminous_black_bg(q_proj[3], boost_sat=1.12), 220, 132, pad=8)

    q_pr = split_black_sheet_4(SHEETS["particles_runes"])
    smoke_plume = trim_fit_box(extract_luminous_black_bg(q_pr[0], boost_sat=1.0), 160, 160, pad=8)
    crystal_shard = trim_fit_box(extract_luminous_black_bg(q_pr[1], boost_sat=1.0), 64, 108, pad=6)
    arcane_rune = trim_fit_box(extract_luminous_black_bg(q_pr[2], white_tint_mask=True), 280, 280, pad=10)
    plasma_beam_core = trim_fit_box(extract_luminous_black_bg(q_pr[3], white_tint_mask=True), 260, 140, pad=8)

    # 3. Split & extract existing HD VFX sheets
    q_s = split_black_sheet_4(SHEETS["slashes"])
    hit_base = trim_fit_box(extract_luminous_black_bg(q_s[1], white_tint_mask=True), 220, 220, pad=10)
    blast_base = trim_fit_box(extract_luminous_black_bg(q_s[2], white_tint_mask=True), 260, 190, pad=18)
    crack_base = trim_fit_box(extract_luminous_black_bg(q_s[3], white_tint_mask=True), 280, 130, pad=8)

    q_fpv = split_black_sheet_4(SHEETS["fire_plasma_volt"])
    fire_vortex_base = trim_fit_box(extract_luminous_black_bg(q_fpv[0], boost_sat=1.1), 240, 260, pad=10, bottom_align=True)
    meteor_base = trim_fit_box(extract_luminous_black_bg(q_fpv[1], boost_sat=1.1), 220, 220, pad=10)
    nova_pillar_base = trim_fit_box(extract_luminous_black_bg(q_fpv[2], boost_sat=1.08), 220, 320, pad=10, bottom_align=True)
    volt_bolt_base = trim_fit_box(extract_luminous_black_bg(q_fpv[3], boost_sat=1.1), 200, 320, pad=10, bottom_align=True)

    q_wvb = split_black_sheet_4(SHEETS["wind_void_boom"])
    wind_tornado_base = trim_fit_box(extract_luminous_black_bg(q_wvb[0], boost_sat=1.1), 230, 270, pad=10, bottom_align=True)
    void_orb_base = trim_fit_box(extract_luminous_black_bg(q_wvb[1], preserve_dark_core=True, boost_sat=1.1), 220, 220, pad=10)
    void_rift_base = trim_fit_box(extract_luminous_black_bg(q_wvb[2], boost_sat=1.12), 240, 240, pad=10)

    q_ecd = split_green_sheet_4(SHEETS["earth_cryo_dome"])
    earth_spire_base = trim_fit_box(extract_chroma_green_vfx(q_ecd[0], remove_interior_holes=False), 230, 240, pad=8, bottom_align=True)
    ice_monolith_base = trim_fit_box(extract_chroma_green_vfx(q_ecd[1], remove_interior_holes=False), 220, 240, pad=8, bottom_align=True)
    cryo_blizzard_base = trim_fit_box(extract_chroma_green_vfx(q_ecd[2], remove_interior_holes=True), 260, 260, pad=10)
    volt_dome_base = trim_fit_box(extract_chroma_green_vfx(q_ecd[3], remove_interior_holes=True), 280, 196, pad=10, bottom_align=True)

    # Hue-shifted glowing cyan-sapphire plasma vortex
    nova_vortex_base = hue_shift_to_plasma(fire_vortex_base)

    # 4. Synthesize & assign 8-frame animations for all 17 fx_* families + new projectiles & decals
    sequences: dict[str, list[np.ndarray]] = {
        "fx_slash_anim": sakuga_slash_frames,
        "fx_hit": synth_radial_burst_8(hit_base),
        "fx_blast_anim": synth_blast_cone_8(blast_base),
        "fx_fire_vortex": synth_vortex_or_pillar_8(fire_vortex_base, wave_amp=5.0),
        "fx_nova_vortex": synth_vortex_or_pillar_8(nova_vortex_base, wave_amp=5.0),
        "fx_meteor": synth_meteor_8(meteor_base),
        "fx_nova_pillar": synth_vortex_or_pillar_8(nova_pillar_base, wave_amp=3.2),
        "fx_volt_bolt": synth_volt_bolt_8(volt_bolt_base),
        "fx_wind_tornado": synth_vortex_or_pillar_8(wind_tornado_base, wave_amp=6.0),
        "fx_void_orb": synth_rotating_disc_8(void_orb_base, preserve_core=True),
        "fx_void_rift": synth_void_rift_8(void_rift_base),
        "fx_boom_fire": sakuga_boom_fire_frames,
        "fx_boom_energy": sakuga_boom_energy_frames,
        "fx_earth_spire": synth_erupt_solid_8(earth_spire_base),
        "fx_ice_monolith": synth_erupt_solid_8(ice_monolith_base),
        "fx_cryo_blizzard": synth_rotating_disc_8(cryo_blizzard_base, preserve_core=False),
        "fx_volt_dome": synth_dome_8(volt_dome_base),
    }

    for fam, frames in sequences.items():
        for idx, arr in enumerate(frames, 1):
            k = f"{fam}_{idx}"
            manifest[k] = _save_png(arr, k, 0.5)
        print(f"   -> Built {fam}_1..8 ({frames[0].shape[1]}x{frames[0].shape[0]})")

    standalone = {
        "fx_ground_crack": _apply_soft_rim_fade(crack_base),
        "fx_slash1": sakuga_slash_frames[2],
        "fx_slash2": sakuga_slash_frames[3],
        "fx_proj_plasma": _apply_soft_rim_fade(proj_plasma, 0.03),
        "fx_proj_volt": _apply_soft_rim_fade(proj_volt, 0.03),
        "fx_proj_cryo": _apply_soft_rim_fade(proj_cryo, 0.03),
        "fx_proj_wind": _apply_soft_rim_fade(proj_wind, 0.03),
        "fx_smoke_plume": _apply_soft_rim_fade(smoke_plume, 0.04),
        "fx_crystal_shard": _apply_soft_rim_fade(crystal_shard, 0.03),
        "fx_arcane_rune": _apply_soft_rim_fade(arcane_rune, 0.03),
        "fx_plasma_beam_core": _apply_soft_rim_fade(plasma_beam_core, 0.04),
    }
    for key, arr in standalone.items():
        manifest[key] = _save_png(arr, key, 0.5)
        print(f"   -> Built {key} ({arr.shape[1]}x{arr.shape[0]})")

    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")

    # 5. Render dark Neon-backdrop visual audit sheet for the newly rebuilt V2 families + projectiles + decals
    audit_rows: list[tuple[str, list[np.ndarray]]] = [
        ("FX_SLASH_ANIM (2,4,6)", [sakuga_slash_frames[1], sakuga_slash_frames[3], sakuga_slash_frames[5]]),
        ("FX_BOOM_FIRE (2,4,6)", [sakuga_boom_fire_frames[1], sakuga_boom_fire_frames[3], sakuga_boom_fire_frames[5]]),
        ("FX_BOOM_ENERGY (2,4,6)", [sakuga_boom_energy_frames[1], sakuga_boom_energy_frames[3], sakuga_boom_energy_frames[5]]),
        ("FX_PROJ PLASMA/VOLT/CRYO", [standalone["fx_proj_plasma"], standalone["fx_proj_volt"], standalone["fx_proj_cryo"]]),
        ("FX_PROJ WIND / RUNE / BEAM", [standalone["fx_proj_wind"], standalone["fx_arcane_rune"], standalone["fx_plasma_beam_core"]]),
        ("FX_SMOKE / CRYSTAL / CRACK", [standalone["fx_smoke_plume"], standalone["fx_crystal_shard"], standalone["fx_ground_crack"]]),
    ]
    cw, ch = 200, 150
    sheet = Image.new("RGBA", (220 + 3 * cw, 44 + len(audit_rows) * ch), (11, 19, 34, 255))
    sd = ImageDraw.Draw(sheet)
    for ri, (label, samples) in enumerate(audit_rows):
        y0 = 42 + ri * ch
        sd.line([(8, y0 + ch - 4), (sheet.width - 8, y0 + ch - 4)], fill=(34, 62, 92, 255), width=1)
        sd.text((12, y0 + 62), label, fill=(255, 255, 255, 255))
        for ci, arr in enumerate(samples):
            im = Image.fromarray(arr, mode="RGBA")
            sc = min(1.0, (cw - 20) / max(1, im.width), (ch - 18) / max(1, im.height))
            dw, dh = max(1, int(im.width * sc)), max(1, int(im.height * sc))
            if sc < 0.999:
                im = im.resize((dw, dh), Image.Resampling.LANCZOS)
            cx = 220 + ci * cw + cw // 2
            cy = y0 + ch // 2
            sheet.alpha_composite(im, (cx - dw // 2, cy - dh // 2))

    audit_path = SCRATCH_DIR / "vfx_v2_audit.png"
    sheet.save(audit_path)
    print(f"Saved HD VFX V2 audit -> {audit_path}")


if __name__ == "__main__":
    main()

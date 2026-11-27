"""Complete 7-Hero Visual Overhaul Generator (`redraw_all_heroes.py`).

1. Extracts & despills the 7 bespoke HD AI splash illustrations (`<id>_art.png`).
2. Renders 80 articulated cel-shaded pose sprites per hero (`560` frames total)
   using 7 completely distinct skeletons, silhouettes, postures, and weapons.
3. Renders 28 bespoke 96x96 cel-shaded skill icons matching each hero's weapon & kit.
4. Updates `src/config/sprites.json` with exact `w`, `h`, and foot-locked `ax`.
5. Exports visual QA contact sheets for inspection.
"""
from __future__ import annotations

import json
import math
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from hero_blueprints import HERO_RIG_SPECS, PoseAngles, render_hero_pose
from hero_rig_engine import CelCanvas, hex_rgb, mix_rgb

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "public" / "assets" / "game"
MANIFEST_PATH = ROOT / "src" / "config" / "sprites.json"
ARTIFACT_DIR = Path(r"C:\Users\ADMIN\.gemini\antigravity\brain\5758b681-aadb-4d9f-9bc6-719a159f9220")
SCRATCH_DIR = ARTIFACT_DIR / "scratch"

HERO_IDS = [
    "nova_blade",
    "crimson_flare",
    "volt_sentinel",
    "emerald_phantom",
    "obsidian_warden",
    "cryo_archon",
    "void_reaper",
]

RAW_ART_SOURCES: dict[str, tuple[str, str]] = {
    "nova_blade": ("nova_blade_raw_v2_1795752362919.jpg", "magenta"),
    "crimson_flare": ("crimson_flare_raw_1795752340160.jpg", "green"),
    "volt_sentinel": ("volt_sentinel_raw_1795752372445.jpg", "magenta"),
    "emerald_phantom": ("emerald_phantom_raw_1795752347277.jpg", "magenta"),
    "obsidian_warden": ("obsidian_warden_raw_v3_1795752381676.jpg", "green"),
    "cryo_archon": ("cryo_archon_raw_1795752399660.jpg", "green"),
    "void_reaper": ("void_reaper_raw_1795752354387.jpg", "green"),
}


# ==============================================================================
# 1. CHROMA-KEY EXTRACTION & DESPILL FOR 7 SPLASH PORTRAITS (`<id>_art.png`)
# ==============================================================================

def extract_chroma_art(src_path: Path, key_mode: str, target_h: int = 420) -> Image.Image:
    im = Image.open(src_path).convert("RGB")
    arr = np.asarray(im, dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    if key_mode == "green":
        # Pure #00FF00 has G - max(R, B) ~ 255; non-green art has <= 0
        excess = g - np.maximum(r, b)
    else:
        # Pure #FF00FF has min(R, B) - G ~ 255; cyan/blue/white/green/yellow/black all <= 0
        excess = np.minimum(r, b) - g

    h, w = excess.shape
    bg_cand = excess > 28.0

    # Border-seeded BFS + enclosed background holes (e.g. between legs/arms/wings) with high chroma excess
    visited = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()
    for x in range(w):
        if bg_cand[0, x]:
            visited[0, x] = True
            q.append((0, x))
        if bg_cand[h - 1, x]:
            visited[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if bg_cand[y, 0] and not visited[y, 0]:
            visited[y, 0] = True
            q.append((y, 0))
        if bg_cand[y, w - 1] and not visited[y, w - 1]:
            visited[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and bg_cand[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    # Also catch interior chroma cutouts (between arms, weapon shaft, legs, wings) where excess is unambiguously chroma
    interior_chroma = excess > 68.0
    bg_mask = visited | interior_chroma

    # Soft anti-aliased alpha ramp along boundary pixels
    bg_pil = Image.fromarray((bg_mask.astype(np.uint8) * 255), mode="L")
    near_bg = np.asarray(bg_pil.filter(ImageFilter.MaxFilter(5)), dtype=np.float32) > 128.0

    alpha = np.ones((h, w), dtype=np.float32)
    alpha[bg_mask] = 0.0
    edge_zone = near_bg & (~bg_mask)
    edge_alpha = np.clip(1.0 - (excess - 10.0) / 55.0, 0.0, 1.0)
    alpha[edge_zone] = np.minimum(alpha[edge_zone], edge_alpha[edge_zone])

    # Despill JPEG chroma bleed on edge zone
    out_r, out_g, out_b = r.copy(), g.copy(), b.copy()
    spill_zone = near_bg & (excess > 0.0)
    if key_mode == "green":
        cap = np.maximum(out_r, out_b)
        out_g[spill_zone] = np.minimum(out_g[spill_zone], cap[spill_zone])
    else:
        # Clamp magenta spill (excessive R & B relative to G) toward dark outline luminance
        over = np.maximum(0.0, np.minimum(out_r, out_b) - out_g)
        out_r[spill_zone] = np.clip(out_r[spill_zone] - over[spill_zone] * 0.95, 0.0, 255.0)
        out_b[spill_zone] = np.clip(out_b[spill_zone] - over[spill_zone] * 0.95, 0.0, 255.0)

    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, 0] = np.clip(out_r, 0, 255).astype(np.uint8)
    rgba[:, :, 1] = np.clip(out_g, 0, 255).astype(np.uint8)
    rgba[:, :, 2] = np.clip(out_b, 0, 255).astype(np.uint8)
    rgba[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)

    # Crop tight to opaque character + 8px padding, then scale cleanly to target_h = 420
    ys, xs = np.where(rgba[:, :, 3] >= 20)
    x0, x1 = max(0, int(xs.min()) - 8), min(w, int(xs.max()) + 9)
    y0, y1 = max(0, int(ys.min()) - 8), min(h, int(ys.max()) + 9)
    cropped = Image.fromarray(rgba[y0:y1, x0:x1], mode="RGBA")
    new_w = max(1, int(round(cropped.width * (target_h / cropped.height))))
    return cropped.resize((new_w, target_h), Image.Resampling.LANCZOS)


# ==============================================================================
# 2. BESPOKE 60-POSE KINEMATICS PER HERO ARCHETYPE
# ==============================================================================

def _lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def _lerp_pose(p0: PoseAngles, p1: PoseAngles, t: float) -> PoseAngles:
    t = max(0.0, min(1.0, t))
    return PoseAngles(
        dx=_lerp(p0.dx, p1.dx, t),
        dy=_lerp(p0.dy, p1.dy, t),
        pelvis_lean=_lerp(p0.pelvis_lean, p1.pelvis_lean, t),
        torso_lean=_lerp(p0.torso_lean, p1.torso_lean, t),
        head_tilt=_lerp(p0.head_tilt, p1.head_tilt, t),
        f_thigh=_lerp(p0.f_thigh, p1.f_thigh, t),
        f_shin=_lerp(p0.f_shin, p1.f_shin, t),
        f_foot=_lerp(p0.f_foot, p1.f_foot, t),
        b_thigh=_lerp(p0.b_thigh, p1.b_thigh, t),
        b_shin=_lerp(p0.b_shin, p1.b_shin, t),
        b_foot=_lerp(p0.b_foot, p1.b_foot, t),
        f_uarm=_lerp(p0.f_uarm, p1.f_uarm, t),
        f_farm=_lerp(p0.f_farm, p1.f_farm, t),
        b_uarm=_lerp(p0.b_uarm, p1.b_uarm, t),
        b_farm=_lerp(p0.b_farm, p1.b_farm, t),
        f_wep=_lerp(p0.f_wep, p1.f_wep, t),
        b_wep=_lerp(p0.b_wep, p1.b_wep, t),
        cape_wave=_lerp(p0.cape_wave, p1.cape_wave, t),
        wing_spread=_lerp(p0.wing_spread, p1.wing_spread, t),
        slash_arc=p1.slash_arc if t >= 0.45 else p0.slash_arc,
        thrust_flare=_lerp(p0.thrust_flare, p1.thrust_flare, t),
        blast_glow=_lerp(p0.blast_glow, p1.blast_glow, t),
    )


def base_idle_pose(hero_id: str) -> PoseAngles:
    if hero_id == "nova_blade":
        # Upright Cyber-Samurai low-ready kenjutsu stance, katana angled forward-down
        return PoseAngles(
            torso_lean=8.0, head_tilt=3.0,
            f_thigh=20.0, f_shin=-8.0, f_foot=88.0,
            b_thigh=-22.0, b_shin=-32.0, b_foot=82.0,
            f_uarm=18.0, f_farm=52.0, f_wep=14.0,
            b_uarm=-12.0, b_farm=46.0,
        )
    if hero_id == "crimson_flare":
        # Wide muscular Dragon-Boxer crouch, both giant magma gauntlets raised in guard!
        return PoseAngles(
            dy=4.0, torso_lean=19.0, head_tilt=-5.0,
            f_thigh=30.0, f_shin=-14.0, f_foot=90.0,
            b_thigh=-28.0, b_shin=-38.0, b_foot=84.0,
            f_uarm=-8.0, f_farm=108.0,
            b_uarm=38.0, b_farm=118.0,
        )
    if hero_id == "volt_sentinel":
        # Deep aerodynamic Speedster crouch, reverse-grip tonfa-blades cocked
        return PoseAngles(
            dy=7.0, torso_lean=28.0, head_tilt=-10.0,
            f_thigh=36.0, f_shin=-18.0, f_foot=90.0,
            b_thigh=-32.0, b_shin=-46.0, b_foot=76.0,
            f_uarm=-28.0, f_farm=42.0, f_wep=8.0,
            b_uarm=44.0, b_farm=86.0, b_wep=-10.0,
        )
    if hero_id == "emerald_phantom":
        # Lithe Kunoichi cat-stance, twin curved jade chakram-daggers crossed in assassin poise
        return PoseAngles(
            dy=3.0, torso_lean=14.0, head_tilt=-3.0,
            f_thigh=26.0, f_shin=-14.0, f_foot=86.0,
            b_thigh=-18.0, b_shin=-28.0, b_foot=84.0,
            f_uarm=-20.0, f_farm=36.0, f_wep=22.0,
            b_uarm=34.0, b_farm=98.0, b_wep=16.0,
        )
    if hero_id == "obsidian_warden":
        # Immovable Fortress Colossus: Bastion Greatshield planted in front (b_hand), Warmaul ready!
        return PoseAngles(
            dy=1.0, torso_lean=5.0, head_tilt=2.0,
            f_thigh=16.0, f_shin=-6.0, f_foot=90.0,
            b_thigh=-18.0, b_shin=-22.0, b_foot=88.0,
            f_uarm=-24.0, f_farm=28.0, f_wep=16.0,
            b_uarm=38.0, b_farm=78.0, b_wep=0.0,
        )
    if hero_id == "cryo_archon":
        # Regal Floating Valkyrie Empress: hovering gracefully, toes pointed down, Halberd diagonal
        return PoseAngles(
            dy=0.0, torso_lean=4.0, head_tilt=2.0,
            f_thigh=10.0, f_shin=-4.0, f_foot=56.0,
            b_thigh=-8.0, b_shin=-18.0, b_foot=50.0,
            f_uarm=12.0, f_farm=58.0, f_wep=-26.0,
            b_uarm=24.0, b_farm=88.0,
        )
    # void_reaper: Tall sinister hunched Grim-Reaper, giant Crescent Void Scythe arching overhead-forward!
    return PoseAngles(
        dy=2.0, torso_lean=16.0, head_tilt=6.0,
        f_thigh=22.0, f_shin=-10.0, f_foot=88.0,
        b_thigh=-24.0, b_shin=-34.0, b_foot=80.0,
        f_uarm=-8.0, f_farm=68.0, f_wep=74.0,
        b_uarm=32.0, b_farm=92.0,
    )


def build_hero_poses(hero_id: str) -> dict[str, PoseAngles]:
    poses: dict[str, PoseAngles] = {}
    base = base_idle_pose(hero_id)
    poses["idle"] = base

    # 1. IDLE_1..8: Smooth breathing, subtle weapon & cape/wing oscillation
    for i in range(8):
        ph = (i / 8.0) * math.pi * 2.0
        s = math.sin(ph)
        c = math.cos(ph)
        bob_amp = 3.2 if hero_id in ("cryo_archon", "void_reaper") else 1.6
        p = _lerp_pose(base, base, 0.0)
        p.dy = base.dy + s * bob_amp
        p.torso_lean = base.torso_lean + s * 1.8
        p.f_farm = base.f_farm + c * 3.5
        p.b_farm = base.b_farm - s * 3.0
        p.cape_wave = s * 9.0
        p.wing_spread = s * 5.0
        poses[f"idle_{i + 1}"] = p

    # 2. WALK_1..16: Full 16-frame run/glide cycle tailored per hero!
    for i in range(16):
        ph = (i / 16.0) * math.pi * 2.0
        s = math.sin(ph)
        c = math.cos(ph)
        if hero_id == "cryo_archon":
            # Ethereal Valkyrie Aerial Glide (gliding forward smoothly above ground!)
            p = _lerp_pose(base, base, 0.0)
            p.torso_lean = 22.0 + math.sin(ph * 2.0) * 2.5
            p.head_tilt = -8.0
            p.dy = -3.0 + math.sin(ph * 2.0) * 2.8
            p.f_thigh = -14.0 + s * 16.0
            p.f_shin = -28.0 + c * 12.0
            p.f_foot = 46.0
            p.b_thigh = -26.0 - s * 16.0
            p.b_shin = -42.0 - c * 12.0
            p.b_foot = 42.0
            p.f_uarm = -18.0 + s * 8.0
            p.f_farm = 38.0 + c * 6.0
            p.f_wep = -32.0
            p.b_uarm = 28.0 - s * 10.0
            p.b_farm = 84.0
            p.cape_wave = -18.0 + s * 12.0
            p.wing_spread = 8.0 + math.sin(ph * 2.0) * 5.0
            p.thrust_flare = 0.5
        else:
            # True cross-legged 16-frame sprint cycle!
            lean_map = {
                "nova_blade": 24.0,
                "crimson_flare": 28.0,
                "volt_sentinel": 38.0,  # Lightning ninja lean!
                "emerald_phantom": 29.0,
                "obsidian_warden": 15.0,  # Heavy juggernaut march!
                "void_reaper": 26.0,
            }
            stride_amp = 32.0 if hero_id != "obsidian_warden" else 24.0
            p = _lerp_pose(base, base, 0.0)
            p.torso_lean = lean_map[hero_id] + math.cos(ph * 2.0) * 2.2
            p.head_tilt = -p.torso_lean * 0.38
            p.dy = base.dy - abs(s) * (3.2 if hero_id == "obsidian_warden" else 5.0)

            # Front leg & Back leg swing in opposite phase with realistic knee flexion on recovery!
            f_swing = s * stride_amp
            b_swing = -s * stride_amp
            f_recov = max(0.0, -c)
            b_recov = max(0.0, c)
            p.f_thigh = 6.0 + f_swing
            p.f_shin = p.f_thigh - 16.0 - f_recov * 42.0
            p.f_foot = 85.0 - f_recov * 25.0

            p.b_thigh = 6.0 + b_swing
            p.b_shin = p.b_thigh - 16.0 - b_recov * 42.0
            p.b_foot = 85.0 - b_recov * 25.0

            if hero_id == "nova_blade":
                # Samurai Iai hip-carry sprint
                p.f_uarm = -32.0 + b_swing * 0.25
                p.f_farm = 18.0
                p.f_wep = -115.0  # Blade swept cleanly back behind hip!
                p.b_uarm = 10.0 + f_swing * 0.75
                p.b_farm = 78.0
            elif hero_id == "crimson_flare":
                # Heavy pumping magma gauntlets
                p.f_uarm = -8.0 + b_swing * 0.75
                p.f_farm = 96.0
                p.b_uarm = 12.0 + f_swing * 0.75
                p.b_farm = 102.0
            elif hero_id == "volt_sentinel":
                # High-speed ninja arms swept back with tonfa blades!
                p.f_uarm = -48.0 + b_swing * 0.3
                p.f_farm = -18.0
                p.f_wep = 12.0
                p.b_uarm = -32.0 + f_swing * 0.35
                p.b_farm = 8.0
            elif hero_id == "emerald_phantom":
                p.f_uarm = -30.0 + b_swing * 0.55
                p.f_farm = 28.0
                p.b_uarm = 18.0 + f_swing * 0.55
                p.b_farm = 86.0
            elif hero_id == "obsidian_warden":
                # Shield held forward like a battering ram, Warmaul swinging heavy
                p.b_uarm = 42.0 + f_swing * 0.2
                p.b_farm = 82.0
                p.f_uarm = -22.0 + b_swing * 0.45
                p.f_farm = 24.0
            else:  # void_reaper
                p.f_uarm = -18.0 + b_swing * 0.3
                p.f_farm = 58.0
                p.f_wep = 82.0
                p.b_uarm = 24.0 + f_swing * 0.4
                p.b_farm = 82.0

            p.cape_wave = -20.0 + math.sin(ph * 2.0) * 10.0
            p.thrust_flare = 0.45
        poses[f"walk_{i + 1}"] = p

    poses["walk_1"] = poses["walk_1"]
    # Ensure legacy walk_1..4 aliases remain smooth if referenced directly
    # (walk_1..16 already populates walk_1..4; Hero.ts uses walk_1..16!)

    # 3. JUMP_1..6: Takeoff -> Rising -> High Tuck -> Apex -> Descent -> Landing Brace
    j_rise = _lerp_pose(base, base, 0.0)
    j_rise.dy = -12.0
    j_rise.torso_lean = 14.0
    j_rise.f_thigh, j_rise.f_shin, j_rise.f_foot = 42.0, -28.0, 58.0
    j_rise.b_thigh, j_rise.b_shin, j_rise.b_foot = -18.0, -56.0, 52.0
    j_rise.wing_spread = 12.0
    j_rise.thrust_flare = 0.8

    j_apex = _lerp_pose(j_rise, j_rise, 0.0)
    j_apex.dy = -16.0
    j_apex.torso_lean = 8.0
    j_apex.f_thigh, j_apex.f_shin = 48.0, -36.0
    j_apex.b_thigh, j_apex.b_shin = 10.0, -62.0
    j_apex.cape_wave = 14.0

    j_fall = _lerp_pose(base, base, 0.0)
    j_fall.dy = -8.0
    j_fall.torso_lean = 18.0
    j_fall.f_thigh, j_fall.f_shin, j_fall.f_foot = 24.0, 4.0, 72.0
    j_fall.b_thigh, j_fall.b_shin, j_fall.b_foot = -16.0, -24.0, 68.0
    j_fall.cape_wave = 24.0
    j_fall.wing_spread = 15.0

    poses["jump_1"] = _lerp_pose(base, j_rise, 0.55)
    poses["jump_2"] = j_rise
    poses["jump_3"] = _lerp_pose(j_rise, j_apex, 0.7)
    poses["jump_4"] = j_apex
    poses["jump_5"] = j_fall
    poses["jump_6"] = _lerp_pose(j_fall, base, 0.55)
    poses["jump"] = j_apex
    poses["jump_rise"] = j_rise
    poses["jump_apex"] = j_apex
    poses["jump_fall"] = j_fall

    # 4. 3-HIT MELEE COMBOS (`attack_c1_1..4`, `attack_c2_1..4`, `attack_c3_1..4`)
    c1_wind = _lerp_pose(base, base, 0.0)
    c1_hit = _lerp_pose(base, base, 0.0)
    c2_wind = _lerp_pose(base, base, 0.0)
    c2_hit = _lerp_pose(base, base, 0.0)
    c3_wind = _lerp_pose(base, base, 0.0)
    c3_hit = _lerp_pose(base, base, 0.0)

    if hero_id == "crimson_flare":
        # Pugilist Combos: 1) Lead Magma Cross, 2) Rising Dragon Uppercut, 3) Double-Fist Meteor Slam!
        c1_wind.torso_lean, c1_wind.f_uarm, c1_wind.f_farm = 8.0, -45.0, 65.0
        c1_hit.dx, c1_hit.torso_lean = 8.0, 28.0
        c1_hit.f_uarm, c1_hit.f_farm, c1_hit.thrust_flare = 78.0, 92.0, 1.0
        c1_hit.b_uarm, c1_hit.b_farm = -25.0, 85.0
        c1_hit.slash_arc = (-38.0, 28.0, 56.0)

        c2_wind.dy, c2_wind.torso_lean, c2_wind.b_uarm, c2_wind.b_farm = 8.0, 26.0, -15.0, 45.0
        c2_hit.dy, c2_hit.torso_lean = -6.0, -4.0
        c2_hit.b_uarm, c2_hit.b_farm = 128.0, 158.0  # Skyward Dragon Uppercut!
        c2_hit.f_uarm, c2_hit.f_farm, c2_hit.thrust_flare = -20.0, 75.0, 1.0
        c2_hit.slash_arc = (45.0, -68.0, 62.0)

        c3_wind.dy, c3_wind.torso_lean = -8.0, -6.0
        c3_wind.f_uarm, c3_wind.f_farm, c3_wind.b_uarm, c3_wind.b_farm = 135.0, 150.0, 140.0, 155.0
        c3_hit.dx, c3_hit.dy, c3_hit.torso_lean = 12.0, 9.0, 36.0
        c3_hit.f_uarm, c3_hit.f_farm, c3_hit.b_uarm, c3_hit.b_farm = 62.0, 48.0, 68.0, 54.0
        c3_hit.thrust_flare = 1.3
        c3_hit.slash_arc = (-72.0, 48.0, 68.0)
    elif hero_id == "obsidian_warden":
        # Colossus Combos: 1) Shield Ram + Maul Sweep, 2) Tectonic Upper-Smash, 3) Overhead Crater Slam!
        c1_wind.f_uarm, c1_wind.f_farm, c1_wind.f_wep = -52.0, -15.0, -25.0
        c1_hit.dx, c1_hit.torso_lean = 8.0, 18.0
        c1_hit.b_uarm, c1_hit.b_farm, c1_hit.b_wep = 68.0, 88.0, 8.0
        c1_hit.f_uarm, c1_hit.f_farm, c1_hit.f_wep = 65.0, 84.0, 12.0
        c1_hit.slash_arc = (-55.0, 35.0, 72.0)

        c2_wind.f_uarm, c2_wind.f_farm, c2_wind.f_wep = -20.0, 12.0, -10.0
        c2_hit.torso_lean = -2.0
        c2_hit.f_uarm, c2_hit.f_farm, c2_hit.f_wep = 112.0, 136.0, 18.0
        c2_hit.slash_arc = (52.0, -58.0, 76.0)

        c3_wind.torso_lean = -8.0
        c3_wind.f_uarm, c3_wind.f_farm, c3_wind.f_wep = 148.0, 162.0, 10.0
        c3_hit.dx, c3_hit.dy, c3_hit.torso_lean = 10.0, 6.0, 26.0
        c3_hit.f_uarm, c3_hit.f_farm, c3_hit.f_wep = 48.0, 34.0, -6.0
        c3_hit.slash_arc = (-82.0, 42.0, 84.0)
    elif hero_id == "cryo_archon":
        # Valkyrie Halberd Combos: 1) Wide Glacial Sweep, 2) Long Frost-Lance Thrust, 3) Descending Valkyrie Cleave!
        c1_wind.f_uarm, c1_wind.f_farm, c1_wind.f_wep = 118.0, 138.0, 15.0
        c1_hit.dx, c1_hit.torso_lean = 6.0, 16.0
        c1_hit.f_uarm, c1_hit.f_farm, c1_hit.f_wep = 56.0, 68.0, 14.0
        c1_hit.wing_spread = 14.0
        c1_hit.slash_arc = (-65.0, 35.0, 78.0)

        c2_wind.f_uarm, c2_wind.f_farm, c2_wind.f_wep = -36.0, 48.0, 42.0
        c2_hit.dx, c2_hit.torso_lean = 12.0, 22.0
        c2_hit.f_uarm, c2_hit.f_farm, c2_hit.f_wep = 84.0, 88.0, 2.0  # Horizontal piercing lance thrust!
        c2_hit.wing_spread = 18.0
        c2_hit.slash_arc = (-18.0, 18.0, 86.0)

        c3_wind.dy, c3_wind.f_uarm, c3_wind.f_farm, c3_wind.f_wep = -10.0, 145.0, 160.0, 8.0
        c3_hit.dx, c3_hit.torso_lean = 10.0, 24.0
        c3_hit.f_uarm, c3_hit.f_farm, c3_hit.f_wep = 44.0, 42.0, 6.0
        c3_hit.wing_spread = 22.0
        c3_hit.slash_arc = (-85.0, 45.0, 86.0)
    elif hero_id == "void_reaper":
        # Grim-Reaper Great-Scythe Combos: 1) Wide Reaping Cleave, 2) Upward Soul-Hook, 3) Guillotine Execution!
        c1_wind.f_uarm, c1_wind.f_farm, c1_wind.f_wep = 124.0, 145.0, 10.0
        c1_hit.dx, c1_hit.torso_lean = 10.0, 26.0
        c1_hit.f_uarm, c1_hit.f_farm, c1_hit.f_wep = 54.0, 52.0, -8.0
        c1_hit.cape_wave = -24.0
        c1_hit.slash_arc = (-72.0, 42.0, 84.0)

        c2_wind.f_uarm, c2_wind.f_farm, c2_wind.f_wep = 24.0, 28.0, -18.0
        c2_hit.torso_lean = 6.0
        c2_hit.f_uarm, c2_hit.f_farm, c2_hit.f_wep = 110.0, 128.0, 12.0
        c2_hit.slash_arc = (48.0, -68.0, 84.0)

        c3_wind.dy, c3_wind.f_uarm, c3_wind.f_farm, c3_wind.f_wep = -8.0, 150.0, 165.0, 6.0
        c3_hit.dx, c3_hit.dy, c3_hit.torso_lean = 14.0, 6.0, 32.0
        c3_hit.f_uarm, c3_hit.f_farm, c3_hit.f_wep = 42.0, 36.0, -14.0
        c3_hit.cape_wave = -30.0
        c3_hit.slash_arc = (-88.0, 48.0, 90.0)
    else:
        # Blade / Twin-Blade Martial Combos (Nova Blade, Volt Sentinel, Emerald Phantom)
        c1_wind.f_uarm, c1_wind.f_farm, c1_wind.f_wep = 122.0, 144.0, 12.0
        c1_hit.dx, c1_hit.torso_lean = 8.0, 24.0
        c1_hit.f_uarm, c1_hit.f_farm, c1_hit.f_wep = 58.0, 52.0, 10.0
        c1_hit.b_uarm, c1_hit.b_farm = -28.0, 24.0
        c1_hit.thrust_flare = 0.8
        c1_hit.slash_arc = (-68.0, 36.0, 70.0)

        c2_wind.f_uarm, c2_wind.f_farm, c2_wind.f_wep = -18.0, 18.0, -15.0
        c2_hit.dx, c2_hit.torso_lean = 8.0, 14.0
        c2_hit.f_uarm, c2_hit.f_farm, c2_hit.f_wep = 104.0, 124.0, 18.0
        c2_hit.b_uarm, c2_hit.b_farm, c2_hit.b_wep = 78.0, 96.0, 15.0
        c2_hit.slash_arc = (48.0, -62.0, 72.0)

        c3_wind.torso_lean = -2.0
        c3_wind.f_uarm, c3_wind.f_farm, c3_wind.f_wep = -42.0, 28.0, 35.0
        c3_hit.dx, c3_hit.dy, c3_hit.torso_lean = 14.0, 4.0, 30.0
        c3_hit.f_uarm, c3_hit.f_farm, c3_hit.f_wep = 84.0, 88.0, 4.0
        c3_hit.b_uarm, c3_hit.b_farm = -36.0, 18.0
        c3_hit.thrust_flare = 1.2
        c3_hit.slash_arc = (-45.0, 32.0, 78.0)

    for combo_idx, (w_pose, h_pose) in enumerate([(c1_wind, c1_hit), (c2_wind, c2_hit), (c3_wind, c3_hit)], start=1):
        poses[f"attack_c{combo_idx}_1"] = w_pose
        poses[f"attack_c{combo_idx}_2"] = h_pose
        follow = _lerp_pose(h_pose, base, 0.32)
        follow.slash_arc = None
        poses[f"attack_c{combo_idx}_3"] = follow
        rec = _lerp_pose(h_pose, base, 0.72)
        rec.slash_arc = None
        poses[f"attack_c{combo_idx}_4"] = rec

    poses["attack_slash"] = poses["attack_c1_2"]
    poses["attack_slash_1"] = poses["attack_c1_1"]
    poses["attack_slash_2"] = poses["attack_c1_2"]
    poses["attack_slash_3"] = poses["attack_c1_3"]

    # 5. ATTACK_BLAST_1..8: Skill / Ranged Energy Projection Pose
    b_wind = _lerp_pose(base, base, 0.0)
    b_wind.torso_lean = 2.0
    b_wind.b_uarm, b_wind.b_farm = -18.0, 52.0
    b_fire = _lerp_pose(base, base, 0.0)
    b_fire.dx, b_fire.torso_lean = 6.0, 20.0
    b_fire.b_uarm, b_fire.b_farm = 86.0, 90.0
    b_fire.f_uarm, b_fire.f_farm, b_fire.f_wep = (-24.0, 32.0, -25.0) if hero_id != "crimson_flare" else (82.0, 88.0, 0.0)
    b_fire.blast_glow = 1.0
    b_fire.wing_spread = 12.0

    for i in range(8):
        if i == 0:
            poses[f"attack_blast_{i + 1}"] = b_wind
        elif i in (1, 2, 3):
            p = _lerp_pose(b_fire, b_fire, 0.0)
            p.blast_glow = 1.15 - (i - 1) * 0.2
            poses[f"attack_blast_{i + 1}"] = p
        else:
            t = (i - 3) / 5.0
            poses[f"attack_blast_{i + 1}"] = _lerp_pose(b_fire, base, t)
    poses["attack_blast"] = poses["attack_blast_2"]

    # 6. CAST_ULT_1..8: Heroic Ascension / Skyward Ultimate Unleash!
    u_charge = _lerp_pose(base, base, 0.0)
    u_charge.dy = 5.0
    u_charge.torso_lean = -6.0
    u_charge.f_uarm, u_charge.f_farm = -35.0, 95.0
    u_charge.b_uarm, u_charge.b_farm = 35.0, 115.0

    u_peak = _lerp_pose(base, base, 0.0)
    u_peak.dy = -10.0
    u_peak.torso_lean = -8.0
    u_peak.head_tilt = -12.0
    u_peak.f_uarm, u_peak.f_farm, u_peak.f_wep = 132.0, 145.0, -6.0  # Weapon raised diagonally skyward-forward!
    u_peak.b_uarm, u_peak.b_farm = 118.0, 136.0
    u_peak.wing_spread = 24.0
    u_peak.cape_wave = 22.0
    u_peak.thrust_flare = 1.4
    u_peak.blast_glow = 1.1

    for i in range(8):
        if i < 2:
            poses[f"cast_ult_{i + 1}"] = _lerp_pose(base, u_charge, (i + 1) / 2.0)
        elif i < 6:
            p = _lerp_pose(u_peak, u_peak, 0.0)
            p.dy = u_peak.dy - (i - 2) * 1.2
            poses[f"cast_ult_{i + 1}"] = p
        else:
            poses[f"cast_ult_{i + 1}"] = _lerp_pose(u_peak, base, (i - 5) / 3.0)

    # 7. DASH_1..6: High-speed Horizontal Jet-Burst Dash (weapons swept horizontally back above floor!)
    d_peak = _lerp_pose(base, base, 0.0)
    d_peak.dx = 8.0
    d_peak.dy = -4.0
    d_peak.torso_lean = 38.0
    d_peak.head_tilt = -16.0
    d_peak.f_thigh, d_peak.f_shin, d_peak.f_foot = 44.0, -18.0, 72.0
    d_peak.b_thigh, d_peak.b_shin, d_peak.b_foot = -42.0, -54.0, 48.0
    if hero_id == "void_reaper":
        d_peak.f_uarm, d_peak.f_farm, d_peak.f_wep = 12.0, 72.0, 68.0
    elif hero_id == "cryo_archon":
        d_peak.f_uarm, d_peak.f_farm, d_peak.f_wep = -22.0, 48.0, -140.0
    else:
        d_peak.f_uarm, d_peak.f_farm, d_peak.f_wep = -64.0, -76.0, -16.0
    d_peak.b_uarm, d_peak.b_farm = 52.0, 78.0
    d_peak.cape_wave = -32.0
    d_peak.wing_spread = 18.0
    d_peak.thrust_flare = 1.5

    poses["dash_1"] = _lerp_pose(base, d_peak, 0.65)
    poses["dash_2"] = d_peak
    poses["dash_3"] = d_peak
    poses["dash_4"] = _lerp_pose(d_peak, base, 0.25)
    poses["dash_5"] = _lerp_pose(d_peak, base, 0.60)
    poses["dash_6"] = _lerp_pose(d_peak, base, 0.88)
    poses["dash"] = d_peak

    # 8. HIT_REACTION_1..4: Recoil Knockback Brace
    h_peak = _lerp_pose(base, base, 0.0)
    h_peak.dx = -6.0
    h_peak.dy = 3.0
    h_peak.torso_lean = -16.0
    h_peak.head_tilt = -14.0
    h_peak.f_thigh, h_peak.f_shin = 28.0, -4.0
    h_peak.b_thigh, h_peak.b_shin = -26.0, -38.0
    h_peak.f_uarm, h_peak.f_farm = 28.0, 108.0
    h_peak.b_uarm, h_peak.b_farm = 44.0, 118.0
    h_peak.cape_wave = 24.0

    poses["hit_reaction_1"] = _lerp_pose(base, h_peak, 0.75)
    poses["hit_reaction_2"] = h_peak
    poses["hit_reaction_3"] = _lerp_pose(h_peak, base, 0.45)
    poses["hit_reaction_4"] = _lerp_pose(h_peak, base, 0.80)
    poses["hit_reaction"] = h_peak

    return poses


# ==============================================================================
# 3. BESPOKE 96x96 SKILL ICONS MATCHING EACH HERO'S NEW WEAPON & ELEMENT
# ==============================================================================

ICON_PALETTES: dict[str, tuple[str, str, str]] = {
    "nova_blade": ("#0c1e3a", "#2563eb", "#28e7ff"),
    "crimson_flare": ("#2a0a10", "#dc2626", "#ff8c24"),
    "volt_sentinel": ("#141824", "#ca8a04", "#ffe02e"),
    "emerald_phantom": ("#0b221b", "#059669", "#4aff9e"),
    "obsidian_warden": ("#1c1613", "#9a5b25", "#ffb024"),
    "cryo_archon": ("#0c2242", "#2563eb", "#67e8f9"),
    "void_reaper": ("#140926", "#7e22ce", "#f042ff"),
}


def render_skill_icon(hero_id: str, slot: str) -> Image.Image:
    bg_col, mid_col, glow_col = ICON_PALETTES[hero_id]
    c = CelCanvas(w=96, h=96, ss=3)

    # Chamfered octagonal cyber badge background
    bg_pts = [
        (16, 6), (80, 6), (90, 16), (90, 80),
        (80, 90), (16, 90), (6, 80), (6, 16),
    ]
    c.shade_poly(bg_pts, base_col=bg_col, shadow_col="#04070d", hi_col=mix_rgb(hex_rgb(bg_col), hex_rgb(mid_col), 0.45), rim_col=glow_col, metallic=0.4)
    c.line(bg_pts + [bg_pts[0]], col=glow_col, width=2.2, alpha=215)

    if slot == "basic":
        # Hero's exact signature weapon emblem!
        if hero_id == "nova_blade":
            c.emissive_arc((48, 52), 36, 24, -125, 18, glow_col=glow_col, alpha=185)
            c.shade_poly([(18, 78), (28, 68), (33, 73), (23, 83)], base_col="#1e293b", hi_col="#facc15")
            c.emissive_poly([(28, 68), (78, 14), (82, 22), (34, 74)], glow_col=glow_col, bloom=3.5)
        elif hero_id == "crimson_flare":
            # Colossal Magma Dragon Gauntlet Punch
            c.shade_poly([(20, 56), (48, 26), (76, 34), (74, 66), (42, 76)], base_col="#b91c2c", hi_col="#ef4444", rim_col=glow_col)
            for k in range(4):
                x0 = 46 + k * 7
                y0 = 30 + k * 7
                c.emissive_poly([(x0, y0), (x0 + 9, y0 + 2), (x0 + 6, y0 + 11), (x0 - 2, y0 + 8)], glow_col=glow_col, core_col="#fff7b2", bloom=2.8)
        elif hero_id == "volt_sentinel":
            # Crossed Twin Yellow Tonfa-Blades
            c.emissive_poly([(16, 74), (76, 18), (82, 25), (24, 80)], glow_col=glow_col, bloom=3.5)
            c.emissive_poly([(18, 22), (80, 72), (72, 80), (14, 30)], glow_col=glow_col, bloom=3.2)
        elif hero_id == "emerald_phantom":
            # Curved Jade Ring Chakram-Dagger
            c.shade_circle((28, 66), 11, base_col="#334155", hi_col="#cbd5e1", rim_col=glow_col)
            c.shade_circle((28, 66), 5, base_col=bg_col, ink_px=0)
            c.emissive_poly([(34, 58), (56, 52), (76, 30), (80, 14), (64, 24), (44, 44)], glow_col=glow_col, bloom=3.5)
        elif hero_id == "obsidian_warden":
            # Molten Tectonic Warmaul
            c.shade_poly([(20, 78), (58, 40), (63, 45), (25, 83)], base_col="#92400e", hi_col="#f59e0b")
            c.shade_poly([(40, 22), (68, 14), (82, 34), (58, 56), (36, 40)], base_col="#292524", hi_col="#78716c", rim_col=glow_col)
            c.emissive_poly([(62, 16), (80, 32), (72, 42), (55, 25)], glow_col=glow_col, core_col="#fef08a", bloom=3.4)
        elif hero_id == "cryo_archon":
            # Crystalline Glacial Halberd Head
            c.shade_poly([(18, 80), (74, 24), (78, 28), (22, 84)], base_col="#e2e8f0", hi_col="#ffffff")
            c.emissive_poly([(46, 38), (40, 18), (62, 20), (82, 14), (76, 36), (78, 56), (58, 50)], glow_col=glow_col, bloom=3.6)
        else:
            # Void Reaper Crescent Great-Scythe
            c.shade_poly([(22, 82), (64, 24), (69, 28), (27, 85)], base_col="#3b2c59", hi_col="#a855f7")
            c.emissive_poly([(22, 26), (48, 14), (76, 22), (84, 48), (68, 34), (46, 26)], glow_col=glow_col, bloom=4.0)

    elif slot == "skill1":
        # Primary Elemental Projectile / Strike
        if hero_id == "obsidian_warden":
            # Hexagonal Bastion Greatshield Wall
            c.shade_poly([(48, 12), (76, 26), (72, 66), (48, 84), (24, 66), (20, 26)], base_col="#d99226", hi_col="#fef08a", metallic=0.8)
            c.shade_poly([(48, 20), (68, 31), (65, 62), (48, 76), (31, 62), (28, 31)], base_col="#262322", rim_col=glow_col)
            c.emissive_poly([(48, 32), (58, 48), (48, 64), (38, 48)], glow_col=glow_col, bloom=3.2)
        elif hero_id == "cryo_archon":
            # Triple Piercing Glacial Lances
            for off_x, off_y, sc in [(-16, 8, 0.8), (16, 8, 0.8), (0, -4, 1.05)]:
                cx, cy = 48 + off_x, 48 + off_y
                c.emissive_poly([(cx, cy - 28 * sc), (cx + 8 * sc, cy + 8 * sc), (cx, cy + 24 * sc), (cx - 8 * sc, cy + 8 * sc)], glow_col=glow_col, bloom=3.2)
        elif hero_id == "void_reaper":
            # Abyssal Singularity Black-Hole Orb
            c.emissive_arc((48, 48), 36, 26, 0, 320, glow_col=glow_col, alpha=220)
            c.shade_circle((48, 48), 18, base_col="#05010a", hi_col="#3b0764", rim_col=glow_col)
            c.emissive_poly([(48, 38), (58, 48), (48, 58), (38, 48)], glow_col=glow_col, bloom=3.5)
        else:
            # Dynamic Elemental Wave / Bolt
            c.emissive_arc((42, 48), 36, 18, -75, 75, glow_col=glow_col, alpha=235)
            c.emissive_poly([(18, 48), (58, 34), (52, 48), (58, 62)], glow_col=glow_col, bloom=3.4)

    elif slot == "skill2":
        # Tactical Mobility / Area Burst Skill
        if hero_id == "obsidian_warden":
            # Jagged Tectonic Obsidian Spikes erupting from ground
            for x0, top_y, w in [(24, 34, 11), (48, 14, 14), (72, 30, 11)]:
                c.shade_poly([(x0 - w, 82), (x0, top_y), (x0 + w, 82)], base_col="#292524", hi_col="#78716c", rim_col=glow_col)
                c.emissive_poly([(x0 - 3, 78), (x0, top_y + 10), (x0 + 3, 78)], glow_col=glow_col, bloom=2.6)
        elif hero_id == "cryo_archon":
            # Six-Pointed Blizzard Snowflake Vortex
            for k in range(6):
                a = k * 60.0
                r = math.radians(a)
                c.emissive_poly(
                    [
                        (48 + math.cos(r) * 8, 48 + math.sin(r) * 8),
                        (48 + math.cos(r + 0.2) * 24, 48 + math.sin(r + 0.2) * 24),
                        (48 + math.cos(r) * 38, 48 + math.sin(r) * 38),
                        (48 + math.cos(r - 0.2) * 24, 48 + math.sin(r - 0.2) * 24),
                    ],
                    glow_col=glow_col,
                    bloom=2.6,
                )
        elif hero_id == "void_reaper":
            # Dimensional X-Rift Slash
            c.emissive_poly([(14, 16), (52, 44), (82, 80), (44, 52)], glow_col=glow_col, bloom=3.8)
            c.emissive_poly([(82, 16), (52, 52), (14, 80), (44, 44)], glow_col=glow_col, bloom=3.8)
        else:
            # High-Speed Wing / Lightning Dash Burst
            c.emissive_poly([(14, 58), (54, 24), (48, 44), (84, 36), (42, 72), (46, 52)], glow_col=glow_col, bloom=3.8)

    else:
        # ULTIMATE: Radiant Crowned Cataclysm Sigil
        for k in range(8):
            a = math.radians(k * 45.0)
            r_in, r_out = 14.0, (38.0 if k % 2 == 0 else 28.0)
            c.emissive_poly(
                [
                    (48 + math.cos(a - 0.22) * r_in, 48 + math.sin(a - 0.22) * r_in),
                    (48 + math.cos(a) * r_out, 48 + math.sin(a) * r_out),
                    (48 + math.cos(a + 0.22) * r_in, 48 + math.sin(a + 0.22) * r_in),
                ],
                glow_col=glow_col,
                bloom=3.4,
            )
        c.emissive_arc((48, 48), 32, 26, 0, 359, glow_col="#ffe45c", alpha=210)
        c.emissive_poly([(48, 30), (62, 48), (48, 66), (34, 48)], glow_col=glow_col, bloom=4.2)

    out = Image.new("RGBA", (c.W, c.H), (0, 0, 0, 0))
    out.alpha_composite(c.glow)
    out.alpha_composite(c.img)
    return out.resize((96, 96), Image.Resampling.LANCZOS)


# ==============================================================================
# 4. MAIN PIPELINE & VISUAL CONTACT SHEETS
# ==============================================================================

def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)

    manifest: dict[str, dict[str, float | int]] = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))

    print("1/4 Extracting 7 bespoke HD splash portraits (<id>_art.png)...")
    art_thumbs: list[tuple[str, Image.Image]] = []
    for hid in HERO_IDS:
        fname, mode = RAW_ART_SOURCES[hid]
        raw_path = ARTIFACT_DIR / fname
        art_img = extract_chroma_art(raw_path, mode, target_h=420)
        out_art = OUT_DIR / f"{hid}_art.png"
        art_img.save(out_art, optimize=True)
        manifest[f"{hid}_art"] = {"file": f"{hid}_art.png", "w": art_img.width, "h": art_img.height, "ax": 0.5}
        art_thumbs.append((hid, art_img))
        print(f"   - {hid}_art.png -> {art_img.width}x{art_img.height}")

    print("2/4 Rendering 7 distinct 80-pose cel-shaded skeletal hero sets (560 frames)...")
    sample_poses = ["idle", "walk_3", "walk_11", "jump_2", "attack_c1_2", "attack_c2_2", "attack_c3_2", "cast_ult_4", "dash_2"]
    sheet_rows: list[tuple[str, list[Image.Image], list[Image.Image]]] = []

    for hid in HERO_IDS:
        pose_map = build_hero_poses(hid)
        rendered_samples: dict[str, Image.Image] = {}
        for pose_name, pose_angles in pose_map.items():
            img, ax = render_hero_pose(hid, pose_angles)
            key = f"{hid}_{pose_name}"
            img.save(OUT_DIR / f"{key}.png", optimize=True)
            manifest[key] = {"file": f"{key}.png", "w": img.width, "h": img.height, "ax": ax}
            if pose_name in sample_poses:
                rendered_samples[pose_name] = img

        icons: list[Image.Image] = []
        for slot in ("basic", "skill1", "skill2", "ultimate"):
            ic = render_skill_icon(hid, slot)
            ikey = f"{hid}_icon_{slot}"
            ic.save(OUT_DIR / f"{ikey}.png", optimize=True)
            manifest[ikey] = {"file": f"{ikey}.png", "w": 96, "h": 96, "ax": 0.5}
            icons.append(ic)

        sheet_rows.append((hid, [rendered_samples[p] for p in sample_poses], icons))
        idle_m = manifest[f"{hid}_idle"]
        print(f"   - {hid}: 80 poses + 4 icons rendered (idle={idle_m['w']}x{idle_m['h']}, ax={idle_m['ax']})")

    print("3/4 Writing updated src/config/sprites.json...")
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")

    print("4/4 Building QA contact sheets in scratch/...")
    # Contact Sheet A: All 7 Extracted Splash Arts on dark/checker contrast
    art_sheet = Image.new("RGBA", (1560, 480), (12, 22, 36, 255))
    ad = ImageDraw.Draw(art_sheet)
    x_cur = 18
    for hid, aim in art_thumbs:
        scale = min(205 / aim.width, 410 / aim.height)
        tw, th = int(aim.width * scale), int(aim.height * scale)
        rs = aim.resize((tw, th), Image.Resampling.LANCZOS)
        ad.rectangle([x_cur - 4, 32, x_cur + 206, 456], outline=(40, 80, 120, 255), width=1)
        art_sheet.alpha_composite(rs, (x_cur + (202 - tw) // 2, 40 + (412 - th)))
        ad.text((x_cur + 6, 10), hid.upper(), fill=(180, 235, 255, 255))
        x_cur += 220
    art_sheet_path = SCRATCH_DIR / "all_7_arts_extracted.png"
    art_sheet.save(art_sheet_path)

    # Contact Sheet B: All 7 Heroes In-Game Sprites & Icons
    cell_w, cell_h = 165, 195
    cols = len(sample_poses) + 1
    spr_sheet = Image.new("RGBA", (140 + cols * cell_w, 46 + len(HERO_IDS) * cell_h), (14, 24, 38, 255))
    sd = ImageDraw.Draw(spr_sheet)
    for ci, pname in enumerate(sample_poses):
        sd.text((145 + ci * cell_w + 18, 14), pname.upper(), fill=(150, 220, 255, 255))
    sd.text((145 + len(sample_poses) * cell_w + 18, 14), "4 SKILL ICONS", fill=(255, 228, 92, 255))

    for ri, (hid, imgs, icons) in enumerate(sheet_rows):
        y_top = 42 + ri * cell_h
        sd.line([(10, y_top + cell_h - 16), (spr_sheet.width - 10, y_top + cell_h - 16)], fill=(45, 75, 105, 255), width=1)
        sd.text((12, y_top + 76), hid.replace("_", "\n").upper(), fill=(255, 255, 255, 255))
        for ci, simg in enumerate(imgs):
            cx = 145 + ci * cell_w + cell_w // 2
            by = y_top + cell_h - 16
            sc = min(1.0, 152 / max(1, simg.width), 172 / max(1, simg.height))
            dw, dh = max(1, int(simg.width * sc)), max(1, int(simg.height * sc))
            s_rs = simg.resize((dw, dh), Image.Resampling.LANCZOS) if sc < 0.999 else simg
            spr_sheet.alpha_composite(s_rs, (cx - dw // 2, by - dh))
        # Paste 2x2 grid of the 4 icons
        ix0 = 145 + len(sample_poses) * cell_w + 22
        iy0 = y_top + 32
        for ii, ic in enumerate(icons):
            ic_s = ic.resize((56, 56), Image.Resampling.LANCZOS)
            spr_sheet.alpha_composite(ic_s, (ix0 + (ii % 2) * 62, iy0 + (ii // 2) * 62))

    spr_sheet_path = SCRATCH_DIR / "all_7_heroes_redrawn_sheet.png"
    spr_sheet.save(spr_sheet_path)
    print(f"Done! Saved contact sheets:\n - {art_sheet_path}\n - {spr_sheet_path}")


if __name__ == "__main__":
    main()

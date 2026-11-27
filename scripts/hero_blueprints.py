"""Bespoke anatomical blueprints, armor meshes, helmets, back-gear, and weapons
for all 7 playable heroes in Element Armor: Hào Quang Giáp.

Every hero has completely unique proportions, silhouette, stance, headgear,
back silhouette, and held weapon(s), matching their HD splash illustrations.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

from hero_rig_engine import CelCanvas, joint, limb_poly, local_pts


@dataclass
class PoseAngles:
    # Root offset & body lean
    dx: float = 0.0
    dy: float = 0.0
    pelvis_lean: float = 0.0
    torso_lean: float = 8.0
    head_tilt: float = 4.0
    # Legs: ang_deg (0 = straight down +Y, + = forward/right +X, - = back/left -X)
    f_thigh: float = 18.0
    f_shin: float = -10.0
    f_foot: float = 85.0
    b_thigh: float = -22.0
    b_shin: float = -34.0
    b_foot: float = 78.0
    # Arms
    f_uarm: float = 28.0
    f_farm: float = 65.0
    b_uarm: float = -24.0
    b_farm: float = 35.0
    # Weapon angles relative to hand / forearm
    f_wep: float = 25.0
    b_wep: float = 0.0
    # Dynamic secondary motion
    cape_wave: float = 0.0
    wing_spread: float = 0.0
    slash_arc: tuple[float, float, float] | None = None  # (ang_start, ang_end, radius)
    thrust_flare: float = 0.0
    blast_glow: float = 0.0


# ==============================================================================
# HERO PROPORTIONS & PALETTES
# ==============================================================================

HERO_RIG_SPECS: dict[str, dict[str, Any]] = {
    "nova_blade": {
        "canvas": (250, 235),
        "foot_x": 112.0,
        "foot_y": 212.0,
        "hover_y": 0.0,
        "thigh_l": 30.0,
        "shin_l": 31.0,
        "torso_l": 36.0,
        "uarm_l": 23.0,
        "farm_l": 22.0,
        "hip_sep": 8.0,
        "sh_sep": 10.0,
        "glow": "#28e7ff",
        "core": "#ffffff",
    },
    "crimson_flare": {
        "canvas": (245, 230),
        "foot_x": 114.0,
        "foot_y": 212.0,
        "hover_y": 0.0,
        "thigh_l": 29.0,
        "shin_l": 29.0,
        "torso_l": 38.0,
        "uarm_l": 24.0,
        "farm_l": 24.0,
        "hip_sep": 11.0,
        "sh_sep": 13.0,
        "glow": "#ff7b1c",
        "core": "#fff3b0",
    },
    "volt_sentinel": {
        "canvas": (245, 225),
        "foot_x": 116.0,
        "foot_y": 210.0,
        "hover_y": 0.0,
        "thigh_l": 30.0,
        "shin_l": 32.0,
        "torso_l": 33.0,
        "uarm_l": 22.0,
        "farm_l": 22.0,
        "hip_sep": 8.5,
        "sh_sep": 9.5,
        "glow": "#ffe02e",
        "core": "#ffffff",
    },
    "emerald_phantom": {
        "canvas": (245, 228),
        "foot_x": 116.0,
        "foot_y": 210.0,
        "hover_y": 0.0,
        "thigh_l": 30.0,
        "shin_l": 31.0,
        "torso_l": 33.0,
        "uarm_l": 21.0,
        "farm_l": 20.5,
        "hip_sep": 7.5,
        "sh_sep": 8.5,
        "glow": "#2bf08a",
        "core": "#eafff5",
    },
    "obsidian_warden": {
        "canvas": (265, 245),
        "foot_x": 122.0,
        "foot_y": 224.0,
        "hover_y": 0.0,
        "thigh_l": 31.0,
        "shin_l": 32.0,
        "torso_l": 43.0,
        "uarm_l": 26.0,
        "farm_l": 25.0,
        "hip_sep": 13.5,
        "sh_sep": 16.5,
        "glow": "#ff9e1b",
        "core": "#fff4b8",
    },
    "cryo_archon": {
        "canvas": (265, 245),
        "foot_x": 122.0,
        "foot_y": 222.0,
        "hover_y": -12.0,  # Floats gracefully above floor!
        "thigh_l": 31.0,
        "shin_l": 33.0,
        "torso_l": 35.0,
        "uarm_l": 21.5,
        "farm_l": 21.0,
        "hip_sep": 6.5,
        "sh_sep": 8.5,
        "glow": "#5ce8ff",
        "core": "#ffffff",
    },
    "void_reaper": {
        "canvas": (275, 250),
        "foot_x": 124.0,
        "foot_y": 224.0,
        "hover_y": -4.0,
        "thigh_l": 33.0,
        "shin_l": 34.0,
        "torso_l": 39.0,
        "uarm_l": 24.5,
        "farm_l": 23.5,
        "hip_sep": 9.5,
        "sh_sep": 12.0,
        "glow": "#d946ef",
        "core": "#fae8ff",
    },
}


# ==============================================================================
# SHARED SKELETON SOLVER
# ==============================================================================

def solve_skeleton(hero_id: str, p: PoseAngles) -> dict[str, Any]:
    s = HERO_RIG_SPECS[hero_id]
    fx = s["foot_x"] + p.dx
    fy = s["foot_y"]

    # Compute standing hip height from leg lengths so feet sit naturally on fy + hover_y
    leg_reach = (
        math.cos(math.radians(p.f_thigh)) * s["thigh_l"]
        + math.cos(math.radians(p.f_shin)) * s["shin_l"]
    )
    leg_reach_b = (
        math.cos(math.radians(p.b_thigh)) * s["thigh_l"]
        + math.cos(math.radians(p.b_shin)) * s["shin_l"]
    )
    hip_h = max(leg_reach, leg_reach_b) + 7.0
    pelvis = (fx, fy + s["hover_y"] - hip_h + p.dy)

    # Spine points UP (-Y): ang=180 - torso_lean in our (+Y=0, +X=+90) convention
    up_ang = 180.0 - p.torso_lean
    chest = joint(pelvis, s["torso_l"] * 0.62, up_ang)
    neck = joint(pelvis, s["torso_l"], up_ang)
    head_ang = 180.0 - (p.torso_lean * 0.55 + p.head_tilt)
    head = joint(neck, 7.5, head_ang)

    f_hip = (pelvis[0] + s["hip_sep"] * 0.55, pelvis[1] + 2.0)
    b_hip = (pelvis[0] - s["hip_sep"] * 0.55, pelvis[1] + 1.0)

    f_knee = joint(f_hip, s["thigh_l"], p.f_thigh)
    f_ank = joint(f_knee, s["shin_l"], p.f_shin)
    b_knee = joint(b_hip, s["thigh_l"], p.b_thigh)
    b_ank = joint(b_knee, s["shin_l"], p.b_shin)

    f_sh = (neck[0] - s["sh_sep"] * 0.45, neck[1] + 4.5)
    b_sh = (neck[0] + s["sh_sep"] * 0.55, neck[1] + 3.5)
    # Note: hero faces RIGHT (+X). Back/far arm is +X-offset (right side of torso away from camera),
    # Front/near arm is slightly -X-offset (closer to camera, overlapping torso cleanly!).

    f_elb = joint(f_sh, s["uarm_l"], p.f_uarm)
    f_hand = joint(f_elb, s["farm_l"], p.f_farm)
    b_elb = joint(b_sh, s["uarm_l"], p.b_uarm)
    b_hand = joint(b_elb, s["farm_l"], p.b_farm)

    return {
        "spec": s,
        "fx": s["foot_x"],
        "fy": fy,
        "pelvis": pelvis,
        "chest": chest,
        "neck": neck,
        "head": head,
        "torso_ang": p.torso_lean,
        "head_ang": p.torso_lean * 0.5 + p.head_tilt,
        "f_hip": f_hip,
        "f_knee": f_knee,
        "f_ank": f_ank,
        "b_hip": b_hip,
        "b_knee": b_knee,
        "b_ank": b_ank,
        "f_sh": f_sh,
        "f_elb": f_elb,
        "f_hand": f_hand,
        "b_sh": b_sh,
        "b_elb": b_elb,
        "b_hand": b_hand,
    }


def _draw_boot(
    c: CelCanvas,
    ank: tuple[float, float],
    foot_ang: float,
    col_main: str,
    col_trim: str,
    col_dark: str,
    rim: str,
    length: float = 15.0,
    height: float = 8.5,
    clawed: bool = False,
    pointed_heel: bool = False,
) -> None:
    if pointed_heel:
        pts = local_pts(
            ank,
            foot_ang - 90.0,
            [
                (-4.0, -3.5),
                (length * 0.55, -2.5),
                (length * 1.08, 3.2),
                (length * 0.45, height * 0.72),
                (-1.5, height * 0.55),
                (-4.8, height * 0.92),
            ],
        )
    elif clawed:
        pts = local_pts(
            ank,
            foot_ang - 90.0,
            [
                (-5.5, -3.5),
                (length * 0.62, -2.8),
                (length * 1.15, 2.5),
                (length * 0.88, height * 0.78),
                (length * 1.05, height * 0.85),
                (length * 0.55, height * 0.85),
                (-6.0, height * 0.82),
            ],
        )
    else:
        pts = local_pts(
            ank,
            foot_ang - 90.0,
            [
                (-5.5, -3.5),
                (length * 0.55, -3.2),
                (length, 1.8),
                (length * 0.96, height * 0.82),
                (-5.8, height * 0.82),
            ],
        )
    c.shade_poly(pts, base_col=col_main, shadow_col=col_dark, rim_col=rim)
    toe = local_pts(
        ank,
        foot_ang - 90.0,
        [
            (length * 0.25, -2.8),
            (length * 0.88, 0.8),
            (length * 0.82, height * 0.58),
            (length * 0.20, height * 0.42),
        ],
    )
    c.shade_poly(toe, base_col=col_trim, rim_col=rim)


# ==============================================================================
# 1. NOVA BLADE — Sleek Cyber-Samurai Plasma Duelist
# ==============================================================================

def draw_nova_blade(c: CelCanvas, k: dict[str, Any], p: PoseAngles) -> None:
    navy = "#182542"
    cobalt = "#2563eb"
    white = "#edf5ff"
    silver = "#94a9c9"
    gold = "#f5c445"
    cyan = "#28e7ff"

    # Back Wing-Thruster Binders (twin angled mecha wings sweeping UP and BACKWARD -X,-Y)
    sh_c = k["chest"]
    for idx, base_a in enumerate([-126.0 - p.wing_spread, -145.0 - p.wing_spread * 1.2]):
        sc = 1.05 if idx == 0 else 0.84
        wpts = local_pts(
            (sh_c[0] - 6.0, sh_c[1] - 6.0),
            base_a,
            [
                (-4.0, 0.0),
                (5.5, 6.0),
                (7.0, 46.0),
                (1.0, 58.0),
                (-4.5, 44.0),
            ],
            scale=sc,
        )
        c.shade_poly(wpts, base_col=white if idx == 0 else cobalt, shadow_col=navy, rim_col=cyan, metallic=0.65)
        stripe = local_pts(
            (sh_c[0] - 6.0, sh_c[1] - 6.0),
            base_a,
            [(1.5, 8.0), (5.2, 10.0), (5.5, 40.0), (1.2, 38.0)],
            scale=sc,
        )
        c.shade_poly(stripe, base_col=cobalt, shadow_col=navy, ink_px=0)
        vent = local_pts(
            (sh_c[0] - 6.0, sh_c[1] - 6.0),
            base_a,
            [(-2.0, 16.0), (2.2, 18.0), (2.0, 26.0), (-2.0, 24.0)],
            scale=sc,
        )
        c.emissive_poly(vent, glow_col=cyan, bloom=2.5)
        if p.thrust_flare > 0.1:
            jet = local_pts(
                (sh_c[0] - 6.0, sh_c[1] - 6.0),
                base_a,
                [(-3.0, 48.0), (4.0, 48.0), (0.5, 48.0 + 28.0 * p.thrust_flare)],
                scale=sc,
            )
            c.emissive_poly(jet, glow_col=cyan, bloom=4.0)

    # Back Leg
    c.shade_poly(limb_poly(k["b_hip"], k["b_knee"], 12.5, 9.5, 2.0), base_col=navy, rim_col=cyan)
    c.shade_poly(limb_poly(k["b_knee"], k["b_ank"], 11.5, 8.0, 2.5, 0.35), base_col=cobalt, shadow_col=navy, rim_col=cyan)
    _draw_boot(c, k["b_ank"], p.b_foot, white, cobalt, navy, cyan, length=15.0)

    # Back Arm + Forearm Rail-Bracer
    c.shade_poly(limb_poly(k["b_sh"], k["b_elb"], 10.0, 8.0, 1.5), base_col=navy, rim_col=cyan)
    c.shade_poly(limb_poly(k["b_elb"], k["b_hand"], 9.5, 7.5, 1.8), base_col=white, shadow_col=silver, rim_col=cyan)
    bracer = local_pts(k["b_elb"], p.b_farm, [(3.5, 2.0), (8.5, 5.0), (7.8, 23.0), (2.5, 20.0)])
    c.shade_poly(bracer, base_col=cobalt, shadow_col=navy, rim_col=cyan, metallic=0.7)
    c.shade_circle(k["b_hand"], 4.4, base_col=navy, hi_col=silver)

    # Torso (Sleek V-tapered Samurai Mecha Cuirass)
    ta = -k["torso_ang"]
    abdomen = local_pts(
        k["pelvis"],
        180.0 + ta,
        [(-8.5, 2.0), (9.5, 2.0), (12.5, 22.0), (-11.0, 22.0)],
    )
    c.shade_poly(abdomen, base_col=navy, rim_col=cyan)
    cuirass = local_pts(
        k["chest"],
        180.0 + ta,
        [(-12.0, -4.0), (13.5, -4.0), (15.5, 13.0), (3.0, 17.0), (-13.5, 12.0)],
    )
    c.shade_poly(cuirass, base_col=white, shadow_col=silver, rim_col=cyan, metallic=0.65)
    collar = local_pts(
        k["chest"],
        180.0 + ta,
        [(-9.0, 4.0), (11.5, 4.0), (9.5, 15.0), (-8.0, 14.0)],
    )
    c.shade_poly(collar, base_col=cobalt, shadow_col=navy, rim_col=cyan)
    # Glowing Cyan Diamond Reactor Core
    core_pts = local_pts(
        k["chest"],
        180.0 + ta,
        [(4.5, -2.0), (9.0, 3.5), (4.5, 9.0), (0.0, 3.5)],
    )
    c.emissive_poly(core_pts, glow_col=cyan, bloom=3.6)

    # Hip Belt + Samurai Kusazuri Side Tassets
    belt = local_pts(k["pelvis"], p.pelvis_lean, [(-10.5, -3.5), (11.5, -3.5), (9.5, 5.5), (-9.0, 5.5)])
    c.shade_poly(belt, base_col=white, shadow_col=silver, rim_col=cyan)
    tasset = local_pts(
        (k["pelvis"][0] - 2.0, k["pelvis"][1] + 1.0),
        p.f_thigh * 0.55 - 8.0,
        [(-6.5, 0.0), (6.5, 0.0), (8.0, 17.0), (-5.0, 18.5)],
    )
    c.shade_poly(tasset, base_col=cobalt, shadow_col=navy, hi_col=white, rim_col=cyan)

    # Front Leg (White + Cobalt Knee Guard)
    c.shade_poly(limb_poly(k["f_hip"], k["f_knee"], 13.5, 10.0, 2.2), base_col=navy, rim_col=cyan)
    c.shade_poly(limb_poly(k["f_knee"], k["f_ank"], 12.2, 8.4, 3.0, 0.35), base_col=white, shadow_col=silver, rim_col=cyan, metallic=0.6)
    shin_blue = local_pts(k["f_knee"], p.f_shin, [(1.5, 5.0), (5.8, 7.0), (4.6, 23.0), (0.5, 22.0)])
    c.shade_poly(shin_blue, base_col=cobalt, shadow_col=navy, ink_px=0)
    knee_pad = local_pts(k["f_knee"], p.f_shin, [(-2.0, -5.5), (7.2, -2.5), (5.8, 7.0), (-2.5, 4.5)])
    c.shade_poly(knee_pad, base_col=white, shadow_col=silver, rim_col=cyan)
    _draw_boot(c, k["f_ank"], p.f_foot, white, cobalt, navy, cyan, length=15.8)

    # Head: Samurai-Mecha Kabuto + Gold-Cyan Twin V-Fin Crest + Cyan T-Visor
    ha = 180.0 - k["head_ang"]
    hc = k["head"]
    helm = local_pts(
        hc,
        ha,
        [
            (-11.0, -2.0),
            (10.5, -2.5),
            (12.2, 7.5),
            (6.5, 16.5),
            (-6.5, 16.0),
            (-12.5, 7.0),
        ],
    )
    c.shade_poly(helm, base_col=white, shadow_col=silver, rim_col=cyan, metallic=0.65)
    cheek = local_pts(hc, ha, [(-9.5, -1.0), (-2.0, 0.0), (-0.5, 11.0), (-11.5, 8.0)])
    c.shade_poly(cheek, base_col=cobalt, shadow_col=navy)
    visor = local_pts(hc, ha, [(1.5, 3.2), (11.2, 4.5), (10.2, 7.8), (6.8, 7.5), (6.2, 1.0), (3.8, 1.0), (3.8, 6.8), (1.2, 6.2)])
    c.emissive_poly(visor, glow_col=cyan, bloom=3.0)
    # Gold Forehead Crown + Tall Glowing Cyan Twin V-Fins
    gold_v = local_pts(hc, ha, [(2.0, 7.5), (14.5, 13.5), (8.5, 9.5), (5.0, 12.0), (-3.0, 13.0)])
    c.shade_poly(gold_v, base_col=gold, shadow_col="#9a6b12", hi_col="#fff3a8", metallic=0.8)
    vfin_f = local_pts(hc, ha, [(6.5, 10.5), (16.5, 29.5), (11.5, 26.5), (4.2, 11.5)])
    vfin_b = local_pts(hc, ha, [(2.5, 11.5), (-5.5, 28.5), (-1.5, 26.5), (5.2, 12.0)])
    c.emissive_poly(vfin_f, glow_col=cyan, bloom=3.5)
    c.emissive_poly(vfin_b, glow_col=cyan, bloom=3.0)

    # Slash Arc FX behind/around blade when attacking
    if p.slash_arc is not None:
        a0, a1, rad = p.slash_arc
        c.emissive_arc((k["chest"][0] + 10.0, k["chest"][1]), rad, rad * 0.68, a0, a1, glow_col=cyan, alpha=215)

    # Signature Weapon: Long Luminous Cyan Plasma Odachi / Katana in Front Hand
    wa = p.f_farm + p.f_wep
    wh = k["f_hand"]
    hilt = local_pts(wh, wa, [(-2.0, -18.0), (2.0, -18.0), (2.0, 3.0), (-2.0, 3.0)])
    c.shade_poly(hilt, base_col=navy, hi_col=cyan)
    tsuba = local_pts(wh, wa, [(-6.5, 2.0), (6.5, 2.0), (5.5, 5.2), (-5.5, 5.2)])
    c.shade_poly(tsuba, base_col=gold, shadow_col="#8a5a10", metallic=0.8)
    spine = local_pts(wh, wa, [(-2.2, 5.0), (0.6, 5.0), (-0.4, 82.0), (-3.0, 75.0)])
    c.shade_poly(spine, base_col=silver, shadow_col=navy, metallic=0.75)
    blade = local_pts(
        wh,
        wa,
        [
            (-0.2, 5.0),
            (4.2, 7.0),
            (5.2, 58.0),
            (2.8, 84.0),
            (-1.2, 92.0),
            (-1.4, 78.0),
        ],
    )
    c.emissive_poly(blade, glow_col=cyan, bloom=4.2, core_ratio=0.55)

    # Front Arm + Layered Samurai Sode Shoulder Plate
    c.shade_poly(limb_poly(k["f_sh"], k["f_elb"], 10.5, 8.5, 1.6), base_col=navy, rim_col=cyan)
    c.shade_poly(limb_poly(k["f_elb"], k["f_hand"], 10.2, 7.8, 2.0), base_col=white, shadow_col=silver, rim_col=cyan)
    c.shade_circle(k["f_hand"], 4.6, base_col=white, shadow_col=navy, rim_col=cyan)
    sode = local_pts(
        k["f_sh"],
        p.f_uarm * 0.45 - 12.0,
        [(-9.5, -5.0), (8.5, -4.5), (10.5, 10.5), (-8.5, 12.5)],
    )
    c.shade_poly(sode, base_col=white, shadow_col=silver, rim_col=cyan, metallic=0.65)
    sode_in = local_pts(
        k["f_sh"],
        p.f_uarm * 0.45 - 12.0,
        [(-6.5, -1.0), (5.5, -0.5), (6.5, 7.5), (-5.8, 8.5)],
    )
    c.shade_poly(sode_in, base_col=cobalt, shadow_col=navy, ink_px=0)

    if p.blast_glow > 0.1:
        orb_c = joint(k["b_hand"], 12.0, p.b_farm)
        c.emissive_poly(
            [(orb_c[0] + math.cos(i * 0.628) * 12 * p.blast_glow, orb_c[1] + math.sin(i * 0.628) * 12 * p.blast_glow) for i in range(10)],
            glow_col=cyan,
            bloom=5.0,
        )


# ==============================================================================
# 2. CRIMSON FLARE — Muscular Pyro-Dragon Heavy Gauntlet Brawler
# ==============================================================================

def _draw_dragon_gauntlet(
    c: CelCanvas,
    elb: tuple[float, float],
    hand: tuple[float, float],
    ang: float,
    scale: float = 1.0,
    flare: float = 0.0,
) -> None:
    crimson = "#b91c2c"
    dark_iron = "#24181d"
    lava = "#ff7315"
    gold = "#ffc83d"

    # Exhaust flame jet from back of gauntlet
    jet_len = 16.0 + flare * 16.0
    exhaust = local_pts(
        elb,
        ang,
        [(-9.5, 6.0), (-5.0, -10.0 - jet_len * 0.6), (-2.0, 3.0), (-12.5, -4.0 - jet_len * 0.4)],
        scale=scale,
    )
    c.emissive_poly(exhaust, glow_col=lava, core_col=gold, bloom=3.4)

    # Massive armored forearm housing
    cuff = local_pts(
        elb,
        ang,
        [
            (-9.5, 2.0),
            (9.5, 2.0),
            (13.0, 21.0),
            (-11.5, 21.0),
        ],
        scale=scale,
    )
    c.shade_poly(cuff, base_col=crimson, shadow_col="#590d17", hi_col="#ef4444", rim_col=lava, metallic=0.55)
    vent = local_pts(elb, ang, [(-4.5, 8.0), (5.5, 8.0), (6.8, 15.5), (-5.0, 15.5)], scale=scale)
    c.emissive_poly(vent, glow_col=lava, core_col=gold, bloom=2.6)

    # Colossal Mechanical Dragon Fist + 4 Glowing Magma Knuckles
    fist = local_pts(
        hand,
        ang,
        [
            (-11.5, -5.0),
            (12.5, -5.0),
            (15.0, 9.5),
            (8.5, 16.5),
            (-8.5, 15.5),
            (-13.0, 6.0),
        ],
        scale=scale,
    )
    c.shade_poly(fist, base_col=dark_iron, shadow_col="#120b0e", hi_col="#573d45", rim_col=lava, metallic=0.6)
    plate = local_pts(hand, ang, [(-9.5, -4.0), (10.5, -4.0), (11.5, 5.0), (-9.5, 4.5)], scale=scale)
    c.shade_poly(plate, base_col=crimson, shadow_col="#590d17", rim_col=lava)

    for kx in [-6.8, -1.8, 3.4, 8.4]:
        knuck = local_pts(
            hand,
            ang,
            [(kx - 2.3, 5.5), (kx + 2.3, 5.5), (kx + 2.1, 14.2), (kx - 2.1, 14.2)],
            scale=scale,
        )
        c.emissive_poly(knuck, glow_col=lava, core_col=gold, bloom=2.8, core_ratio=0.55)


def draw_crimson_flare(c: CelCanvas, k: dict[str, Any], p: PoseAngles) -> None:
    crimson = "#b91c2c"
    crimson_dark = "#580c16"
    obsidian = "#261a1f"
    skin_bicep = "#c68663"
    sash_col = "#ea580c"
    gold = "#f59e0b"
    lava = "#ff7315"

    # Flowing tattered flame-orange martial waist sash behind legs
    sw = p.cape_wave
    for idx, base_a in enumerate([-58.0 + sw, -38.0 + sw * 0.7]):
        sash_back = local_pts(
            k["pelvis"],
            base_a,
            [(-4.0, 0.0), (5.5, 2.0), (9.5, 34.0 + idx * 6), (2.0, 46.0 + idx * 5), (-3.5, 36.0), (-6.5, 42.0)],
        )
        c.shade_poly(sash_back, base_col=sash_col, shadow_col="#7c2d12", hi_col="#fb923c", rim_col=gold, metallic=0.15)

    # Back Leg (Heavy Obsidian Dragon Greave)
    c.shade_poly(limb_poly(k["b_hip"], k["b_knee"], 15.5, 12.0, 3.0), base_col=crimson_dark, rim_col=lava)
    c.shade_poly(limb_poly(k["b_knee"], k["b_ank"], 14.5, 10.5, 3.2, 0.38), base_col=obsidian, shadow_col="#120b0e", rim_col=lava, metallic=0.55)
    _draw_boot(c, k["b_ank"], p.b_foot, crimson, obsidian, "#140b0e", lava, length=16.5, height=9.5)

    # Back Bicep + Spiked Pauldron + Giant Back Magma Gauntlet
    c.shade_poly(limb_poly(k["b_sh"], k["b_elb"], 13.0, 11.0, 2.8), base_col=skin_bicep, shadow_col="#7c4732", metallic=0.1)
    b_paul = local_pts(k["b_sh"], p.b_uarm * 0.4 + 12.0, [(-9.0, -7.0), (11.0, -5.0), (15.0, -12.0), (12.0, 9.0), (-8.0, 10.0)])
    c.shade_poly(b_paul, base_col=crimson, shadow_col=crimson_dark, rim_col=lava)
    _draw_dragon_gauntlet(c, k["b_elb"], k["b_hand"], p.b_farm, scale=0.94, flare=p.thrust_flare + p.blast_glow)

    # Broad Muscular Dragon Breastplate + Glowing Furnace Core
    ta = -k["torso_ang"]
    abs_poly = local_pts(k["pelvis"], 180.0 + ta, [(-11.5, 2.0), (12.5, 2.0), (15.5, 23.0), (-14.0, 23.0)])
    c.shade_poly(abs_poly, base_col=obsidian, shadow_col="#120b0e", rim_col=lava)
    chest_poly = local_pts(
        k["chest"],
        180.0 + ta,
        [(-15.5, -5.0), (17.0, -5.0), (19.5, 14.0), (4.0, 18.0), (-16.5, 13.5)],
    )
    c.shade_poly(chest_poly, base_col=crimson, shadow_col=crimson_dark, hi_col="#ef4444", rim_col=lava, metallic=0.5)
    core_orb = local_pts(k["chest"], 180.0 + ta, [(5.5, -2.5), (10.5, 3.5), (5.5, 10.0), (0.5, 3.5)])
    c.emissive_poly(core_orb, glow_col=lava, core_col="#fff7b2", bloom=4.0)

    # Martial Waist Sash Belt + Front Hanging Sash
    belt = local_pts(k["pelvis"], p.pelvis_lean, [(-13.5, -4.0), (14.5, -4.0), (13.5, 5.5), (-12.5, 5.5)])
    c.shade_poly(belt, base_col=sash_col, shadow_col="#9a3412", hi_col="#fdba74", metallic=0.15)
    front_sash = local_pts(
        (k["pelvis"][0] + 3.0, k["pelvis"][1] + 3.0),
        p.f_thigh * 0.35 - 5.0,
        [(-5.0, 0.0), (5.5, 0.0), (7.5, 27.0), (1.5, 33.0), (-4.5, 26.0)],
    )
    c.shade_poly(front_sash, base_col=sash_col, shadow_col="#9a3412", hi_col="#fb923c", metallic=0.15)

    # Front Leg (Spiked Knee + Obsidian Dragon Greave)
    c.shade_poly(limb_poly(k["f_hip"], k["f_knee"], 16.5, 12.8, 3.5), base_col=crimson, shadow_col=crimson_dark, rim_col=lava)
    c.shade_poly(limb_poly(k["f_knee"], k["f_ank"], 15.2, 11.0, 3.5, 0.38), base_col=obsidian, shadow_col="#120b0e", rim_col=lava, metallic=0.55)
    spike_knee = local_pts(k["f_knee"], p.f_shin, [(-3.0, -5.0), (8.8, -8.5), (7.5, 7.5), (-3.0, 5.5)])
    c.shade_poly(spike_knee, base_col=obsidian, hi_col="#573d45", rim_col=lava)
    _draw_boot(c, k["f_ank"], p.f_foot, crimson, obsidian, "#140b0e", lava, length=17.0, height=9.8)

    # Head: Fierce Crimson Dragon Helm + Fanged Jaw + Two Swept-Back Golden Dragon Horns
    ha = 180.0 - k["head_ang"]
    hc = k["head"]
    # Rear horn
    horn_b = local_pts(hc, ha, [(1.0, 12.0), (-9.0, 25.0), (-18.5, 36.0), (-11.5, 22.0), (-4.0, 11.0)])
    c.shade_poly(horn_b, base_col=gold, shadow_col="#9a3412", hi_col="#fef08a", metallic=0.7)
    jaw = local_pts(hc, ha, [(-7.0, -3.5), (12.5, -3.0), (10.5, 3.5), (-6.0, 3.0)])
    c.shade_poly(jaw, base_col=obsidian, hi_col="#78716c")
    helm = local_pts(
        hc,
        ha,
        [(-11.5, 0.5), (8.5, 1.0), (14.5, 5.5), (10.5, 14.5), (-4.0, 17.5), (-13.5, 9.0)],
    )
    c.shade_poly(helm, base_col=crimson, shadow_col=crimson_dark, hi_col="#ef4444", rim_col=lava)
    eye = local_pts(hc, ha, [(3.5, 6.2), (10.8, 5.5), (8.5, 9.2), (2.5, 8.5)])
    c.emissive_poly(eye, glow_col=lava, core_col="#fff7b2", bloom=2.8)
    # Front Dragon Horn
    horn_f = local_pts(hc, ha, [(-1.0, 11.0), (-12.5, 24.0), (-23.5, 35.5), (-15.0, 19.5), (-6.5, 9.5)])
    c.shade_poly(horn_f, base_col=gold, shadow_col="#b45309", hi_col="#fef08a", metallic=0.75)

    if p.slash_arc is not None:
        a0, a1, rad = p.slash_arc
        c.emissive_arc((k["chest"][0] + 14.0, k["chest"][1] + 2.0), rad, rad * 0.60, a0, a1, glow_col=lava, core_col=gold, alpha=220)

    # Front Bicep + Spiked Dragon-Scale Pauldron + Giant Front Magma Gauntlet
    c.shade_poly(limb_poly(k["f_sh"], k["f_elb"], 13.8, 11.5, 3.2), base_col=skin_bicep, shadow_col="#7c4732", metallic=0.1)
    _draw_dragon_gauntlet(c, k["f_elb"], k["f_hand"], p.f_farm, scale=1.04, flare=p.thrust_flare + p.blast_glow)

    paul = local_pts(
        k["f_sh"],
        p.f_uarm * 0.38 - 10.0,
        [(-13.5, -5.0), (-16.5, -13.0), (-5.0, -9.5), (1.0, -15.5), (11.5, -6.5), (12.5, 9.5), (-11.5, 11.0)],
    )
    c.shade_poly(paul, base_col=crimson, shadow_col=crimson_dark, hi_col="#ef4444", rim_col=lava)
    paul_eye = local_pts(k["f_sh"], p.f_uarm * 0.38 - 10.0, [(1.0, 1.0), (6.5, 2.0), (4.5, 5.2), (0.0, 4.0)])
    c.emissive_poly(paul_eye, glow_col=lava, core_col=gold, bloom=2.2)


# ==============================================================================
# 3. VOLT SENTINEL — Lean Cyber-Raijin Speedster Ninja (Twin Tonfa-Blades)
# ==============================================================================

def _draw_tonfa_blade(
    c: CelCanvas,
    hand: tuple[float, float],
    ang: float,
    scale: float = 1.0,
) -> None:
    yellow = "#ffe02e"
    carbon = "#191e29"
    gold = "#eab308"

    guard = local_pts(hand, ang, [(3.0, -12.0), (7.2, -10.0), (7.2, 18.0), (3.0, 16.0)], scale=scale)
    c.shade_poly(guard, base_col=carbon, hi_col=gold, metallic=0.7)
    # Reverse-grip electric blade extending both past forearm AND past fist!
    blade = local_pts(
        hand,
        ang,
        [
            (6.5, -34.0),
            (11.8, -22.0),
            (12.2, 26.0),
            (6.5, 44.0),
            (5.2, -22.0),
        ],
        scale=scale,
    )
    c.emissive_poly(blade, glow_col=yellow, core_col="#ffffff", bloom=3.8, core_ratio=0.56)


def draw_volt_sentinel(c: CelCanvas, k: dict[str, Any], p: PoseAngles) -> None:
    carbon = "#181d27"
    slate = "#333d4f"
    silver = "#cbd5e1"
    gold = "#facc15"
    yellow = "#ffe02e"

    # 4 Sleek Back Capacitor Wing-Fins (sweeping aerodynamically UP and BACKWARD -X,-Y behind shoulders!)
    sc_origin = (k["chest"][0] - 6.0, k["chest"][1] - 5.0)
    for idx, fan_a in enumerate([-120.0, -135.0, -150.0, -104.0]):
        fin_l = [50.0, 58.0, 46.0, 38.0][idx] + p.wing_spread * 0.4
        fin = local_pts(
            sc_origin,
            fan_a - p.wing_spread * (0.4 - idx * 0.2),
            [(-2.5, 2.0), (3.2, 5.0), (4.0, fin_l * 0.78), (0.5, fin_l), (-2.5, fin_l * 0.75)],
        )
        c.shade_poly(fin, base_col=carbon, shadow_col="#0b0e14", hi_col=slate, rim_col=yellow, metallic=0.65)
        edge = local_pts(
            sc_origin,
            fan_a - p.wing_spread * (0.4 - idx * 0.2),
            [(1.2, 8.0), (3.4, 10.0), (0.8, fin_l * 0.95), (-0.5, fin_l * 0.85)],
        )
        c.emissive_poly(edge, glow_col=yellow, bloom=2.2)

    # Back Leg (Lean Aerodynamic Sprint Greave)
    c.shade_poly(limb_poly(k["b_hip"], k["b_knee"], 11.5, 8.8, 1.8), base_col=carbon, hi_col=slate, rim_col=yellow)
    c.shade_poly(limb_poly(k["b_knee"], k["b_ank"], 10.5, 7.2, 2.2, 0.35), base_col=slate, shadow_col=carbon, rim_col=yellow)
    _draw_boot(c, k["b_ank"], p.b_foot, carbon, slate, "#0b0e14", yellow, length=15.0, height=7.8)

    # Back Arm + Reverse-Grip Tonfa Blade
    _draw_tonfa_blade(c, k["b_hand"], p.b_farm + p.b_wep, scale=0.92)
    c.shade_poly(limb_poly(k["b_sh"], k["b_elb"], 9.5, 7.5, 1.4), base_col=carbon, hi_col=slate, rim_col=yellow)
    c.shade_poly(limb_poly(k["b_elb"], k["b_hand"], 9.0, 7.0, 1.6), base_col=slate, shadow_col=carbon, rim_col=yellow)
    c.shade_circle(k["b_hand"], 4.2, base_col=carbon, hi_col=silver)

    # Lean Aerodynamic Torso + Yellow Circuit Conduits
    ta = -k["torso_ang"]
    waist = local_pts(k["pelvis"], 180.0 + ta, [(-7.5, 2.0), (8.5, 2.0), (11.5, 21.0), (-10.0, 21.0)])
    c.shade_poly(waist, base_col=carbon, hi_col=slate, rim_col=yellow)
    chest = local_pts(k["chest"], 180.0 + ta, [(-10.5, -3.5), (12.5, -3.5), (14.0, 12.5), (-11.5, 11.5)])
    c.shade_poly(chest, base_col=slate, shadow_col=carbon, rim_col=yellow, metallic=0.6)
    circuit = local_pts(k["chest"], 180.0 + ta, [(1.0, 9.0), (6.0, 3.0), (10.5, 8.5), (6.2, 1.0), (0.5, 6.5)])
    c.emissive_poly(circuit, glow_col=yellow, bloom=2.2)

    belt = local_pts(k["pelvis"], p.pelvis_lean, [(-8.8, -2.5), (9.8, -2.5), (8.0, 4.5), (-7.8, 4.5)])
    c.shade_poly(belt, base_col=silver, shadow_col=slate, metallic=0.75)

    # Front Leg (Pointed Knee Fin + Yellow Conduit Trim)
    c.shade_poly(limb_poly(k["f_hip"], k["f_knee"], 12.2, 9.2, 2.0), base_col=slate, shadow_col=carbon, rim_col=yellow)
    c.shade_poly(limb_poly(k["f_knee"], k["f_ank"], 11.2, 7.5, 2.4, 0.34), base_col=slate, shadow_col=carbon, rim_col=yellow)
    knee_fin = local_pts(k["f_knee"], p.f_shin, [(-2.0, -4.5), (7.8, -7.5), (6.2, 6.5), (-2.0, 4.0)])
    c.shade_poly(knee_fin, base_col=slate, shadow_col=carbon, hi_col=silver, rim_col=yellow)
    c.shade_circle(k["f_knee"], 2.8, base_col=silver, shadow_col=carbon, metallic=0.8)
    _draw_boot(c, k["f_ank"], p.f_foot, carbon, slate, "#0b0e14", yellow, length=15.5, height=8.0)

    # Head: Carbon Cyber-Fox Helmet + Tall Twin Lightning-Bolt Ear Antennae + Neon Yellow V-Visor
    ha = 180.0 - k["head_ang"]
    hc = k["head"]
    ear_b = local_pts(hc, ha, [(4.0, 12.0), (1.0, 24.0), (4.5, 23.0), (-1.5, 38.0), (6.5, 21.0), (3.5, 21.5), (7.5, 11.5)])
    c.emissive_poly(ear_b, glow_col=gold, core_col="#fef9c3", bloom=2.4)
    helm = local_pts(hc, ha, [(-10.0, -1.5), (10.5, -2.5), (12.8, 6.0), (7.5, 15.5), (-5.5, 15.5), (-11.5, 7.5)])
    c.shade_poly(helm, base_col=carbon, shadow_col="#090c12", hi_col=slate, rim_col=yellow, metallic=0.65)
    visor = local_pts(hc, ha, [(1.5, 4.5), (12.0, 2.5), (9.5, 8.8), (1.0, 7.5)])
    c.emissive_poly(visor, glow_col=yellow, bloom=3.2)
    ear_f = local_pts(hc, ha, [(-2.5, 11.0), (-7.5, 24.5), (-3.5, 23.5), (-11.5, 40.5), (-0.5, 21.5), (-4.0, 22.0), (1.5, 11.0)])
    c.emissive_poly(ear_f, glow_col=yellow, core_col="#ffffff", bloom=2.8)

    if p.slash_arc is not None:
        a0, a1, rad = p.slash_arc
        c.emissive_arc((k["chest"][0] + 12.0, k["chest"][1]), rad, rad * 0.65, a0, a1, glow_col=yellow, alpha=220)

    # Front Arm + Reverse-Grip Thunder Tonfa-Blade
    c.shade_poly(limb_poly(k["f_sh"], k["f_elb"], 10.0, 7.8, 1.5), base_col=slate, shadow_col=carbon, rim_col=yellow)
    c.shade_poly(limb_poly(k["f_elb"], k["f_hand"], 9.5, 7.2, 1.6), base_col=carbon, hi_col=slate, rim_col=yellow)
    _draw_tonfa_blade(c, k["f_hand"], p.f_farm + p.f_wep, scale=1.0)
    c.shade_circle(k["f_hand"], 4.4, base_col=carbon, hi_col=silver)
    sh_pad = local_pts(k["f_sh"], p.f_uarm * 0.4 - 8.0, [(-8.0, -4.0), (7.5, -3.5), (8.5, 8.5), (-7.0, 9.5)])
    c.shade_poly(sh_pad, base_col=slate, shadow_col=carbon, hi_col=gold, rim_col=yellow)


# ==============================================================================
# 4. EMERALD PHANTOM — Hooded Cyber-Kunoichi Assassin (Twin Jade Chakram-Daggers)
# ==============================================================================

def _draw_jade_chakram_dagger(
    c: CelCanvas,
    hand: tuple[float, float],
    ang: float,
    scale: float = 1.0,
) -> None:
    jade = "#10b981"
    neon_jade = "#4aff9e"
    slate = "#2c3e38"

    # Ring pommel hilt around hand
    c.shade_circle(hand, 6.2 * scale, base_col=slate, hi_col="#94a3b8", rim_col=neon_jade, metallic=0.75)
    c.shade_circle(hand, 3.0 * scale, base_col="#0c1714", ink_px=0)
    # Rear crescent tail + sweeping forward curved Jade Scimitar Blade
    rear_spike = local_pts(hand, ang, [(-1.5, -6.0), (4.5, -13.0), (1.5, -24.0), (-4.0, -12.0)], scale=scale)
    c.emissive_poly(rear_spike, glow_col=jade, core_col=neon_jade, bloom=2.5)

    blade = local_pts(
        hand,
        ang,
        [
            (-2.0, 6.0),
            (5.5, 10.0),
            (11.5, 26.0),
            (10.5, 42.0),
            (2.5, 54.0),
            (4.2, 36.0),
            (1.2, 20.0),
        ],
        scale=scale,
    )
    c.emissive_poly(blade, glow_col=neon_jade, core_col="#ecfdf5", bloom=3.6, core_ratio=0.5)


def draw_emerald_phantom(c: CelCanvas, k: dict[str, Any], p: PoseAngles) -> None:
    dark_slate = "#1c2b26"
    forest = "#2c423a"
    charcoal = "#111b18"
    silver_hair = "#dce7ef"
    jade = "#10b981"
    neon_jade = "#4aff9e"

    # Flowing Twin-Tailed Kunoichi Scarf / Stealth Cloak with Emerald Glowing Borders
    cw = p.cape_wave
    nk = k["neck"]
    for idx, ang in enumerate([-72.0 + cw, -46.0 + cw * 0.8]):
        ln = 64.0 if idx == 0 else 54.0
        ribbon = local_pts(
            (nk[0] - 4.0, nk[1] + 2.0),
            ang,
            [
                (-3.0, 0.0),
                (5.5, 8.0),
                (11.5, ln * 0.55),
                (4.0, ln),
                (-6.5, ln * 0.82),
                (-4.5, ln * 0.40),
            ],
        )
        c.shade_poly(ribbon, base_col=dark_slate if idx == 0 else forest, shadow_col=charcoal, rim_col=neon_jade, metallic=0.2)
        trim = local_pts(
            (nk[0] - 4.0, nk[1] + 2.0),
            ang,
            [(3.8, 8.0), (10.8, ln * 0.55), (3.8, ln * 0.96), (7.8, ln * 0.52)],
        )
        c.emissive_poly(trim, glow_col=neon_jade, bloom=2.0, core_ratio=0.35)

    # Back Leg (Lithe Kunoichi Tabi Greave)
    c.shade_poly(limb_poly(k["b_hip"], k["b_knee"], 11.0, 8.2, 1.8), base_col=charcoal, hi_col=dark_slate, rim_col=neon_jade)
    c.shade_poly(limb_poly(k["b_knee"], k["b_ank"], 9.8, 6.8, 2.0, 0.35), base_col=forest, shadow_col=charcoal, rim_col=neon_jade)
    _draw_boot(c, k["b_ank"], p.b_foot, dark_slate, forest, charcoal, neon_jade, length=14.0, height=7.4)

    # Back Arm + Off-Hand Jade Chakram Dagger
    _draw_jade_chakram_dagger(c, k["b_hand"], p.b_farm + p.b_wep, scale=0.92)
    c.shade_poly(limb_poly(k["b_sh"], k["b_elb"], 8.8, 7.0, 1.2), base_col=charcoal, hi_col=forest, rim_col=neon_jade)
    c.shade_poly(limb_poly(k["b_elb"], k["b_hand"], 8.5, 6.5, 1.4), base_col=forest, shadow_col=charcoal, rim_col=neon_jade)

    # Lithe Feminine Stealth Suit Torso + Glowing Emerald Seams
    ta = -k["torso_ang"]
    waist = local_pts(k["pelvis"], 180.0 + ta, [(-6.8, 2.0), (7.5, 2.0), (9.8, 20.0), (-8.5, 20.0)])
    c.shade_poly(waist, base_col=charcoal, hi_col=dark_slate, rim_col=neon_jade)
    bust = local_pts(k["chest"], 180.0 + ta, [(-9.5, -3.5), (11.8, -2.5), (12.5, 11.5), (-10.0, 11.0)])
    c.shade_poly(bust, base_col=dark_slate, shadow_col=charcoal, hi_col=forest, rim_col=neon_jade, metallic=0.4)
    seam = local_pts(k["chest"], 180.0 + ta, [(1.5, 9.0), (6.5, 2.5), (10.5, 8.5), (6.5, 0.2)])
    c.emissive_poly(seam, glow_col=neon_jade, bloom=2.4)

    belt = local_pts(k["pelvis"], p.pelvis_lean, [(-8.2, -2.5), (9.0, -2.5), (7.8, 4.2), (-7.5, 4.2)])
    c.shade_poly(belt, base_col=forest, shadow_col=charcoal, rim_col=neon_jade)

    # Front Leg
    c.shade_poly(limb_poly(k["f_hip"], k["f_knee"], 11.8, 8.6, 2.0), base_col=dark_slate, shadow_col=charcoal, rim_col=neon_jade)
    c.shade_poly(limb_poly(k["f_knee"], k["f_ank"], 10.4, 7.0, 2.2, 0.35), base_col=forest, shadow_col=charcoal, rim_col=neon_jade)
    knee_g = local_pts(k["f_knee"], p.f_shin, [(-2.0, -4.5), (6.8, -3.5), (5.8, 6.0), (-2.0, 4.5)])
    c.shade_poly(knee_g, base_col=forest, hi_col="#64748b", rim_col=neon_jade)
    _draw_boot(c, k["f_ank"], p.f_foot, dark_slate, forest, charcoal, neon_jade, length=14.5, height=7.6)

    # Head: Pointed Stealth Hood/Cowl + Silver Hair Wisps + Black Respirator Mask + Glowing Emerald Eyes
    ha = 180.0 - k["head_ang"]
    hc = k["head"]
    scarf_collar = local_pts(nk, ha, [(-9.5, -1.0), (10.5, -1.0), (9.5, 7.5), (-10.5, 7.0)])
    c.shade_poly(scarf_collar, base_col=dark_slate, shadow_col=charcoal, rim_col=neon_jade)
    hood = local_pts(
        hc,
        ha,
        [(-12.0, 0.0), (10.5, 1.0), (12.0, 12.0), (2.5, 18.5), (-11.5, 22.0), (-9.8, 14.5), (-13.0, 6.5)],
    )
    c.shade_poly(hood, base_col=forest, shadow_col=charcoal, rim_col=neon_jade, metallic=0.25)
    # Silver hair bangs + Respirator Mask + Glowing Emerald Eye
    hair = local_pts(hc, ha, [(1.0, 11.5), (10.8, 10.5), (11.5, 4.0), (8.2, 7.5), (3.5, 5.5), (0.5, 1.5)])
    c.shade_poly(hair, base_col=silver_hair, shadow_col="#94a3b8", hi_col="#ffffff", metallic=0.2)
    mask = local_pts(hc, ha, [(1.5, -1.5), (10.5, -0.5), (9.5, 5.8), (1.5, 5.0)])
    c.shade_poly(mask, base_col=charcoal, hi_col=forest)
    eye = local_pts(hc, ha, [(3.8, 6.5), (9.8, 6.5), (8.5, 8.8), (3.5, 8.4)])
    c.emissive_poly(eye, glow_col=neon_jade, core_col="#ffffff", bloom=2.8)

    if p.slash_arc is not None:
        a0, a1, rad = p.slash_arc
        c.emissive_arc((k["chest"][0] + 10.0, k["chest"][1]), rad, rad * 0.66, a0, a1, glow_col=neon_jade, alpha=220)

    # Front Arm + Asymmetrical Stealth Shoulder Guard + Jade Chakram-Dagger
    c.shade_poly(limb_poly(k["f_sh"], k["f_elb"], 9.2, 7.2, 1.4), base_col=dark_slate, shadow_col=charcoal, rim_col=neon_jade)
    c.shade_poly(limb_poly(k["f_elb"], k["f_hand"], 8.8, 6.8, 1.6), base_col=forest, shadow_col=charcoal, rim_col=neon_jade)
    _draw_jade_chakram_dagger(c, k["f_hand"], p.f_farm + p.f_wep, scale=1.0)
    paul = local_pts(k["f_sh"], p.f_uarm * 0.4 - 10.0, [(-8.5, -4.5), (7.5, -4.0), (8.5, 9.5), (-7.5, 11.0)])
    c.shade_poly(paul, base_col=forest, shadow_col=charcoal, rim_col=neon_jade)


# ==============================================================================
# 5. OBSIDIAN WARDEN — Hulking Basalt Fortress Colossus (Greatshield + Warmaul)
# ==============================================================================

def _draw_bastion_greatshield(
    c: CelCanvas,
    hand: tuple[float, float],
    ang: float,
) -> None:
    basalt = "#252220"
    gold_frame = "#d99226"
    amber = "#ff9e1b"

    # Towering Hexagonal Fortress Greatshield held on off-arm (in front/right side!)
    outer = local_pts(
        hand,
        ang,
        [
            (-11.0, -34.0),
            (9.0, -36.0),
            (16.5, -6.0),
            (16.5, 14.0),
            (7.5, 42.0),
            (-9.5, 38.0),
            (-14.5, 4.0),
        ],
    )
    c.shade_poly(outer, base_col=gold_frame, shadow_col="#6b4010", hi_col="#fde047", rim_col=amber, metallic=0.8)
    inner = local_pts(
        hand,
        ang,
        [
            (-7.5, -28.0),
            (5.8, -29.5),
            (12.2, -5.0),
            (12.2, 12.0),
            (4.8, 34.0),
            (-6.5, 31.0),
            (-10.5, 4.0),
        ],
    )
    c.shade_poly(inner, base_col=basalt, shadow_col="#12100f", hi_col="#44403c", rim_col=amber, metallic=0.45)
    # Glowing Molten Veins + Hex Boss Center
    vein_v = local_pts(hand, ang, [(-0.5, -27.0), (2.2, -27.0), (2.2, 31.0), (-0.5, 31.0)])
    c.emissive_poly(vein_v, glow_col=amber, core_col="#fef08a", bloom=2.4)
    boss = local_pts(
        hand,
        ang,
        [(-4.5, -6.0), (4.5, -6.0), (8.2, 3.0), (4.5, 12.0), (-4.5, 12.0), (-7.8, 3.0)],
    )
    c.shade_poly(boss, base_col=gold_frame, hi_col="#fef08a", metallic=0.85)
    boss_in = local_pts(
        hand,
        ang,
        [(-2.5, -2.5), (2.5, -2.5), (4.8, 3.0), (2.5, 8.5), (-2.5, 8.5), (-4.5, 3.0)],
    )
    c.shade_poly(boss_in, base_col=basalt, shadow_col="#0c0a09")


def _draw_tectonic_warmaul(
    c: CelCanvas,
    hand: tuple[float, float],
    ang: float,
) -> None:
    basalt = "#292524"
    bronze = "#8c5a2b"
    amber = "#ff9e1b"
    gold = "#fde047"

    shaft = local_pts(hand, ang, [(-2.6, -24.0), (2.6, -24.0), (3.0, 48.0), (-3.0, 48.0)])
    c.shade_poly(shaft, base_col=bronze, shadow_col="#422006", hi_col="#d99226", metallic=0.7)
    pommel = local_pts(hand, ang, [(-5.0, -28.0), (5.0, -28.0), (4.0, -21.0), (-4.0, -21.0)])
    c.shade_poly(pommel, base_col=bronze, hi_col=gold, metallic=0.8)

    # Colossal Molten-Cracked Basalt Hammerhead at shaft end
    head_pts = local_pts(
        hand,
        ang,
        [
            (-16.5, 34.0),
            (17.5, 34.0),
            (20.0, 45.0),
            (17.5, 58.0),
            (-16.5, 58.0),
            (-19.5, 45.0),
        ],
    )
    c.shade_poly(head_pts, base_col=basalt, shadow_col="#0c0a09", hi_col="#57534e", rim_col=amber, metallic=0.5)
    # Blazing Molten Strike Faces & Lava Cracks
    face_f = local_pts(hand, ang, [(13.5, 35.5), (19.5, 39.0), (19.5, 53.0), (13.5, 56.5)])
    face_b = local_pts(hand, ang, [(-13.5, 35.5), (-19.0, 39.0), (-19.0, 53.0), (-13.5, 56.5)])
    crack = local_pts(hand, ang, [(-12.0, 44.0), (-2.0, 41.0), (4.0, 48.0), (13.0, 45.0), (3.5, 51.5), (-3.0, 44.5)])
    c.emissive_poly(face_f, glow_col=amber, core_col=gold, bloom=3.6)
    c.emissive_poly(face_b, glow_col=amber, core_col=gold, bloom=3.0)
    c.emissive_poly(crack, glow_col=amber, core_col=gold, bloom=2.8)


def draw_obsidian_warden(c: CelCanvas, k: dict[str, Any], p: PoseAngles) -> None:
    basalt = "#262322"
    dark_basalt = "#12100f"
    bronze = "#7c522b"
    gold = "#d99226"
    amber = "#ff9e1b"

    # Back Leg (Thick Piston Siege Greave)
    c.shade_poly(limb_poly(k["b_hip"], k["b_knee"], 18.5, 15.0, 3.5), base_col=basalt, shadow_col=dark_basalt, rim_col=amber)
    c.shade_poly(limb_poly(k["b_knee"], k["b_ank"], 18.0, 14.5, 4.0, 0.4), base_col=bronze, shadow_col="#3b2310", rim_col=amber, metallic=0.65)
    _draw_boot(c, k["b_ank"], p.b_foot, bronze, basalt, dark_basalt, amber, length=19.0, height=11.0)

    # Back Arm + Giant Basalt Pauldron + Towering Bastion Greatshield!
    c.shade_poly(limb_poly(k["b_sh"], k["b_elb"], 15.0, 12.5, 3.0), base_col=basalt, shadow_col=dark_basalt, rim_col=amber)
    c.shade_poly(limb_poly(k["b_elb"], k["b_hand"], 14.5, 12.0, 3.0), base_col=bronze, shadow_col="#3b2310", rim_col=amber)
    b_paul = local_pts(k["b_sh"], p.b_uarm * 0.3 + 8.0, [(-12.0, -10.0), (14.0, -12.0), (18.0, 8.0), (-10.0, 12.0)])
    c.shade_poly(b_paul, base_col=basalt, shadow_col=dark_basalt, hi_col="#57534e", rim_col=amber)
    _draw_bastion_greatshield(c, k["b_hand"], p.b_wep)

    # Massive Hulking Fortress Torso + Glowing Molten Hex Furnace Core
    ta = -k["torso_ang"]
    belly = local_pts(k["pelvis"], 180.0 + ta, [(-15.5, 2.0), (16.5, 2.0), (20.5, 25.0), (-18.5, 25.0)])
    c.shade_poly(belly, base_col=bronze, shadow_col="#3b2310", rim_col=amber, metallic=0.55)
    chest = local_pts(
        k["chest"],
        180.0 + ta,
        [(-19.5, -6.0), (21.5, -6.0), (24.0, 16.0), (5.0, 20.0), (-20.5, 15.0)],
    )
    c.shade_poly(chest, base_col=bronze, shadow_col="#3b2310", hi_col=gold, rim_col=amber, metallic=0.65)
    hex_plate = local_pts(
        k["chest"],
        180.0 + ta,
        [(1.0, -1.0), (11.0, -1.0), (14.5, 5.5), (11.0, 12.0), (1.0, 12.0), (-2.5, 5.5)],
    )
    c.shade_poly(hex_plate, base_col=basalt, hi_col=gold, metallic=0.75)
    c.emissive_poly(
        local_pts(k["chest"], 180.0 + ta, [(3.5, 1.5), (8.5, 1.5), (10.5, 5.5), (8.5, 9.5), (3.5, 9.5), (1.5, 5.5)]),
        glow_col=amber,
        core_col="#fff7b2",
        bloom=4.0,
    )

    # Heavy Hexagonal Belt + Armored Side Tassets
    belt = local_pts(k["pelvis"], p.pelvis_lean, [(-16.5, -4.5), (17.5, -4.5), (15.5, 6.5), (-15.0, 6.5)])
    c.shade_poly(belt, base_col=gold, shadow_col="#45270d", metallic=0.75)
    tasset = local_pts(
        (k["pelvis"][0] - 4.0, k["pelvis"][1] + 2.0),
        p.f_thigh * 0.45 - 8.0,
        [(-9.5, 0.0), (9.5, 0.0), (11.5, 20.0), (-8.5, 21.0)],
    )
    c.shade_poly(tasset, base_col=bronze, shadow_col="#3b2310", hi_col=gold, rim_col=amber)

    # Front Leg (Towering Siege Greave)
    c.shade_poly(limb_poly(k["f_hip"], k["f_knee"], 19.5, 15.8, 4.0), base_col=basalt, shadow_col=dark_basalt, rim_col=amber)
    c.shade_poly(limb_poly(k["f_knee"], k["f_ank"], 19.0, 15.2, 4.2, 0.4), base_col=bronze, shadow_col="#3b2310", hi_col=gold, rim_col=amber, metallic=0.65)
    knee_hex = local_pts(k["f_knee"], p.f_shin, [(-4.0, -7.0), (9.5, -5.0), (8.5, 8.5), (-4.5, 6.5)])
    c.shade_poly(knee_hex, base_col=basalt, hi_col="#57534e", rim_col=amber)
    _draw_boot(c, k["f_ank"], p.f_foot, bronze, basalt, dark_basalt, amber, length=19.8, height=11.5)

    # Head: Flat-Topped Horned Obsidian Bastion Greathelm + Glowing Amber T-Visor
    ha = 180.0 - k["head_ang"]
    hc = k["head"]
    horn_r = local_pts(hc, ha, [(8.0, 10.0), (20.5, 14.5), (24.5, 23.5), (16.5, 17.5), (6.5, 13.5)])
    horn_l = local_pts(hc, ha, [(-8.0, 10.0), (-20.5, 14.5), (-23.5, 23.5), (-16.0, 17.5), (-6.5, 13.5)])
    c.shade_poly(horn_r, base_col=basalt, shadow_col=dark_basalt, hi_col="#78716c")
    c.shade_poly(horn_l, base_col=basalt, shadow_col=dark_basalt, hi_col="#78716c")
    helm = local_pts(hc, ha, [(-10.5, -2.0), (11.0, -2.0), (10.5, 16.5), (-10.0, 16.5)])
    c.shade_poly(helm, base_col=basalt, shadow_col=dark_basalt, hi_col="#57534e", rim_col=amber, metallic=0.65)
    visor_t = local_pts(
        hc,
        ha,
        [(0.5, 9.5), (10.5, 8.5), (9.5, 6.0), (6.8, 6.0), (6.2, -0.5), (4.2, -0.5), (4.2, 6.2), (0.5, 6.8)],
    )
    c.emissive_poly(visor_t, glow_col=amber, core_col="#fef08a", bloom=3.0)

    if p.slash_arc is not None:
        a0, a1, rad = p.slash_arc
        c.emissive_arc((k["chest"][0] + 14.0, k["chest"][1] + 4.0), rad, rad * 0.58, a0, a1, glow_col=amber, core_col="#fef08a", alpha=225)

    # Colossal Tectonic Warmaul + Front Arm + Huge Hexagonal Basalt Boulder Pauldron
    _draw_tectonic_warmaul(c, k["f_hand"], p.f_farm + p.f_wep)
    c.shade_poly(limb_poly(k["f_sh"], k["f_elb"], 15.5, 13.0, 3.2), base_col=basalt, shadow_col=dark_basalt, rim_col=amber)
    c.shade_poly(limb_poly(k["f_elb"], k["f_hand"], 15.5, 12.5, 3.5), base_col=bronze, shadow_col="#3b2310", hi_col=gold, rim_col=amber)
    c.shade_circle(k["f_hand"], 6.0, base_col=bronze, shadow_col=dark_basalt, hi_col=gold)

    boulder_paul = local_pts(
        k["f_sh"],
        p.f_uarm * 0.32 - 8.0,
        [
            (-17.5, -4.0),
            (-14.5, -16.5),
            (-1.0, -19.0),
            (13.5, -13.5),
            (17.5, 2.0),
            (14.5, 13.5),
            (-15.5, 13.0),
        ],
    )
    c.shade_poly(boulder_paul, base_col=basalt, shadow_col=dark_basalt, hi_col="#57534e", rim_col=amber, metallic=0.5)
    paul_rim = local_pts(k["f_sh"], p.f_uarm * 0.32 - 8.0, [(-15.5, 9.0), (14.5, 9.5), (13.5, 14.0), (-14.5, 13.5)])
    c.shade_poly(paul_rim, base_col=gold, shadow_col="#45270d", metallic=0.8)


# ==============================================================================
# 6. CRYO ARCHON — Regal Floating Ice Valkyrie Empress (6 Ice Wings + Halberd)
# ==============================================================================

def _draw_glacial_halberd(
    c: CelCanvas,
    hand: tuple[float, float],
    ang: float,
) -> None:
    ice_cyan = "#67e8f9"
    glacier = "#38bdf8"
    silver = "#e2e8f0"
    royal = "#1d4ed8"

    # Long slender ornate polearm shaft extending both behind and far forward
    shaft = local_pts(hand, ang, [(-1.8, -56.0), (1.8, -56.0), (2.0, 62.0), (-2.0, 62.0)])
    c.shade_poly(shaft, base_col=silver, shadow_col="#64748b", hi_col="#ffffff", rim_col=ice_cyan, metallic=0.85)
    butt_gem = local_pts(hand, ang, [(0.0, -68.0), (4.2, -58.0), (0.0, -52.0), (-4.2, -58.0)])
    c.emissive_poly(butt_gem, glow_col=ice_cyan, bloom=2.5)

    # Ornate Twin Crescent Ice-Axe Wings + Long Diamond Spear-Tip
    axe_f = local_pts(
        hand,
        ang,
        [(2.0, 40.0), (16.5, 34.0), (22.5, 48.0), (18.0, 64.0), (2.0, 56.0)],
    )
    axe_b = local_pts(
        hand,
        ang,
        [(-2.0, 42.0), (-14.5, 37.0), (-18.5, 50.0), (-14.0, 61.0), (-2.0, 55.0)],
    )
    spear = local_pts(
        hand,
        ang,
        [(-4.2, 56.0), (4.2, 56.0), (2.2, 78.0), (0.0, 94.0), (-2.2, 78.0)],
    )
    c.emissive_poly(axe_b, glow_col=glacier, core_col="#e0f2fe", bloom=3.2)
    c.emissive_poly(axe_f, glow_col=ice_cyan, core_col="#ffffff", bloom=3.8)
    c.emissive_poly(spear, glow_col=ice_cyan, core_col="#ffffff", bloom=4.0)
    collar = local_pts(hand, ang, [(-5.5, 46.0), (5.5, 46.0), (3.8, 56.0), (-3.8, 56.0)])
    c.shade_poly(collar, base_col=silver, shadow_col=royal, hi_col="#ffffff", metallic=0.85)


def draw_cryo_archon(c: CelCanvas, k: dict[str, Any], p: PoseAngles) -> None:
    pearl = "#f0f7ff"
    silver = "#cbd5e1"
    glacier = "#3b82f6"
    royal = "#1e3a8a"
    ice_cyan = "#67e8f9"
    frost_hair = "#e0f2fe"

    # 6 Floating Diamond Ice-Crystal Seraph Wings fanned behind back!
    wc = (k["chest"][0] - 8.0, k["chest"][1] - 4.0)
    wing_angles = [-146.0, -118.0, -88.0, 152.0, 128.0, -64.0]
    for idx, wa in enumerate(wing_angles):
        dist = 13.0 + (idx % 3) * 3.5 + p.wing_spread * 0.25
        wl = [42.0, 46.0, 38.0, 34.0, 30.0, 28.0][idx]
        a_eff = wa + (-p.wing_spread * 0.5 if wa < 0 else p.wing_spread * 0.4)
        base_pt = joint(wc, dist, a_eff)
        shard = local_pts(
            base_pt,
            a_eff,
            [(0.0, 0.0), (5.2, wl * 0.28), (0.0, wl), (-5.2, wl * 0.28)],
        )
        c.emissive_poly(shard, glow_col=ice_cyan if idx < 3 else glacier, core_col="#ffffff", bloom=3.0, core_ratio=0.48)

    # Long Flowing Frost-White Hair + Back Royal Skirt Lining
    hw = p.cape_wave
    hair_back = local_pts(
        (k["head"][0] - 4.0, k["head"][1] + 2.0),
        -35.0 + hw * 0.8,
        [(-6.0, 0.0), (8.0, 2.0), (14.0, 34.0), (6.0, 56.0), (-3.0, 48.0), (-9.0, 54.0), (-11.0, 28.0)],
    )
    c.shade_poly(hair_back, base_col=frost_hair, shadow_col="#7dd3fc", hi_col="#ffffff", metallic=0.25)

    back_cape = local_pts(
        k["pelvis"],
        -24.0 + hw * 0.5,
        [(-10.0, 0.0), (10.0, 0.0), (16.0, 44.0), (-14.0, 48.0)],
    )
    c.shade_poly(back_cape, base_col=royal, shadow_col="#0f172a", hi_col=glacier, rim_col=ice_cyan)

    # Back Leg (Graceful Pointed Valkyrie Frost-Sabaton)
    c.shade_poly(limb_poly(k["b_hip"], k["b_knee"], 10.5, 8.0, 1.6), base_col=glacier, shadow_col=royal, rim_col=ice_cyan)
    c.shade_poly(limb_poly(k["b_knee"], k["b_ank"], 9.8, 6.6, 2.0, 0.35), base_col=pearl, shadow_col=silver, rim_col=ice_cyan, metallic=0.7)
    _draw_boot(c, k["b_ank"], p.b_foot, pearl, glacier, royal, ice_cyan, length=14.5, height=7.5, pointed_heel=True)

    # Back Arm
    c.shade_poly(limb_poly(k["b_sh"], k["b_elb"], 8.5, 6.8, 1.2), base_col=royal, hi_col=glacier, rim_col=ice_cyan)
    c.shade_poly(limb_poly(k["b_elb"], k["b_hand"], 8.5, 6.2, 1.4), base_col=pearl, shadow_col=silver, rim_col=ice_cyan)

    # Regal Valkyrie Corset + Split Armored Frost Battle-Skirt
    ta = -k["torso_ang"]
    corset = local_pts(k["pelvis"], 180.0 + ta, [(-7.0, 2.0), (7.8, 2.0), (10.2, 21.0), (-8.5, 21.0)])
    c.shade_poly(corset, base_col=pearl, shadow_col=silver, hi_col="#ffffff", rim_col=ice_cyan, metallic=0.65)
    bodice = local_pts(k["chest"], 180.0 + ta, [(-9.5, -3.5), (11.5, -2.5), (12.2, 11.5), (-9.8, 11.0)])
    c.shade_poly(bodice, base_col=pearl, shadow_col=glacier, hi_col="#ffffff", rim_col=ice_cyan, metallic=0.7)
    chest_gem = local_pts(k["chest"], 180.0 + ta, [(4.5, 2.0), (8.0, 6.0), (4.5, 10.0), (1.0, 6.0)])
    c.emissive_poly(chest_gem, glow_col=ice_cyan, bloom=2.8)

    # Front Leg (Before side faulds/tabard so skirt drapes regally)
    c.shade_poly(limb_poly(k["f_hip"], k["f_knee"], 11.2, 8.4, 1.8), base_col=pearl, shadow_col=silver, rim_col=ice_cyan)
    c.shade_poly(limb_poly(k["f_knee"], k["f_ank"], 10.4, 6.8, 2.2, 0.35), base_col=pearl, shadow_col=silver, rim_col=ice_cyan, metallic=0.75)
    knee_gem = local_pts(k["f_knee"], p.f_shin, [(-1.5, -5.0), (6.2, -3.0), (5.0, 6.5), (-1.5, 4.5)])
    c.shade_poly(knee_gem, base_col=pearl, hi_col="#ffffff", rim_col=ice_cyan)
    _draw_boot(c, k["f_ank"], p.f_foot, pearl, glacier, royal, ice_cyan, length=15.0, height=7.8, pointed_heel=True)

    # Split Side Frost-Skirt Fauld + Central Royal Tabard
    fauld = local_pts(
        (k["pelvis"][0] - 3.5, k["pelvis"][1] + 1.0),
        -22.0 + hw * 0.4,
        [(-8.0, 0.0), (6.5, 0.0), (10.5, 38.0), (2.0, 46.0), (-7.5, 36.0)],
    )
    c.shade_poly(fauld, base_col=pearl, shadow_col=silver, hi_col="#ffffff", rim_col=ice_cyan, metallic=0.6)
    tabard = local_pts(
        (k["pelvis"][0] + 3.5, k["pelvis"][1] + 1.0),
        p.f_thigh * 0.35,
        [(-4.2, 0.0), (4.5, 0.0), (5.2, 30.0), (0.0, 38.0), (-4.5, 30.0)],
    )
    c.shade_poly(tabard, base_col=pearl, shadow_col=glacier, hi_col="#ffffff", rim_col=ice_cyan)

    # Head: Serene Valkyrie Face + Frost-White Bangs + Five-Spire Crystalline Ice Tiara-Crown
    ha = 180.0 - k["head_ang"]
    hc = k["head"]
    face = local_pts(hc, ha, [(-8.5, -1.5), (9.5, -1.5), (10.2, 10.5), (-8.5, 11.0)])
    c.shade_poly(face, base_col="#ffeadd", shadow_col="#e5bfa8", hi_col="#fff7f2", metallic=0.05)
    hair_top = local_pts(hc, ha, [(-11.0, 1.0), (-3.0, 13.5), (9.5, 13.5), (11.5, 6.5), (6.0, 9.5), (1.0, 7.5), (-5.5, -3.5), (-11.5, -2.0)])
    c.shade_poly(hair_top, base_col=frost_hair, shadow_col="#93c5fd", hi_col="#ffffff", metallic=0.25)
    eye = local_pts(hc, ha, [(3.5, 4.8), (8.8, 4.8), (8.0, 7.2), (3.5, 7.0)])
    c.emissive_poly(eye, glow_col=ice_cyan, core_col="#ffffff", bloom=2.4)
    # 5-Spire Crystalline Ice Tiara-Crown!
    tiara = local_pts(
        hc,
        ha,
        [
            (-7.5, 11.5),
            (-9.5, 21.0),
            (-3.5, 14.5),
            (-2.5, 24.5),
            (1.5, 15.0),
            (4.5, 29.0),
            (6.8, 15.0),
            (11.5, 23.0),
            (9.5, 11.5),
        ],
    )
    c.emissive_poly(tiara, glow_col=ice_cyan, core_col="#ffffff", bloom=3.2, core_ratio=0.52)

    if p.slash_arc is not None:
        a0, a1, rad = p.slash_arc
        c.emissive_arc((k["chest"][0] + 14.0, k["chest"][1]), rad, rad * 0.68, a0, a1, glow_col=ice_cyan, alpha=220)

    # Ornate Two-Handed Glacial Halberd + Front Valkyrie Arm
    _draw_glacial_halberd(c, k["f_hand"], p.f_farm + p.f_wep)
    c.shade_poly(limb_poly(k["f_sh"], k["f_elb"], 8.8, 7.0, 1.2), base_col=royal, hi_col=glacier, rim_col=ice_cyan)
    c.shade_poly(limb_poly(k["f_elb"], k["f_hand"], 8.8, 6.4, 1.4), base_col=pearl, shadow_col=silver, rim_col=ice_cyan)
    c.shade_circle(k["f_hand"], 4.0, base_col=pearl, shadow_col=glacier)
    sh_wing = local_pts(k["f_sh"], p.f_uarm * 0.35 - 12.0, [(-7.5, -4.5), (7.5, -7.5), (8.0, 7.5), (-6.5, 8.5)])
    c.shade_poly(sh_wing, base_col=pearl, shadow_col=glacier, hi_col="#ffffff", rim_col=ice_cyan)


# ==============================================================================
# 7. VOID REAPER — Tall Sinister Hooded Grim-Reaper (Giant Crescent Great-Scythe)
# ==============================================================================

def _draw_void_great_scythe(
    c: CelCanvas,
    hand: tuple[float, float],
    ang: float,
) -> None:
    obsidian = "#1a1228"
    necro_steel = "#4c3b6e"
    violet = "#9333ea"
    magenta = "#f042ff"

    # Tall S-curved dark-metallic Scythe Shaft (short lower pommel so it never drags below boots!)
    shaft = local_pts(
        hand,
        ang,
        [
            (-2.0, -34.0),
            (2.0, -32.0),
            (4.5, 10.0),
            (1.5, 68.0),
            (-3.2, 68.0),
            (0.5, 10.0),
        ],
    )
    c.shade_poly(shaft, base_col=obsidian, shadow_col="#07040d", hi_col=necro_steel, rim_col=magenta, metallic=0.8)
    butt_spike = local_pts(hand, ang, [(-2.4, -32.0), (2.2, -32.0), (-3.2, -44.0)])
    c.emissive_poly(butt_spike, glow_col=violet, core_col=magenta, bloom=2.4)

    # Enormous Sweeping Crescent Void Scythe Blade (curves forward-and-down from shaft head like a classic Grim Reaper!)
    collar = local_pts(hand, ang, [(-8.5, 58.0), (9.5, 62.0), (7.5, 73.0), (-9.5, 68.0)])
    c.shade_poly(collar, base_col=necro_steel, shadow_col=obsidian, hi_col="#c084fc", metallic=0.8)
    rear_beak = local_pts(hand, ang, [(6.5, 64.0), (23.5, 57.0), (18.5, 44.0), (12.5, 58.0), (5.5, 70.0)])
    c.emissive_poly(rear_beak, glow_col=violet, core_col=magenta, bloom=3.2)

    crescent_spine = local_pts(
        hand,
        ang,
        [
            (-4.0, 69.0),
            (-28.0, 74.0),
            (-55.0, 64.0),
            (-75.0, 42.0),
            (-84.0, 14.0),
            (-66.0, 34.0),
            (-44.0, 52.0),
            (-20.0, 60.0),
            (-2.0, 61.0),
        ],
    )
    c.shade_poly(crescent_spine, base_col="#581c87", shadow_col=obsidian, hi_col="#a855f7", rim_col=magenta, metallic=0.7)

    crescent_edge = local_pts(
        hand,
        ang,
        [
            (-4.0, 62.0),
            (-24.0, 61.0),
            (-48.0, 52.0),
            (-69.0, 35.0),
            (-84.0, 14.0),
            (-62.0, 28.0),
            (-38.0, 43.0),
            (-16.0, 50.0),
            (-3.0, 55.0),
        ],
    )
    c.emissive_poly(crescent_edge, glow_col=magenta, core_col="#fae8ff", bloom=4.4, core_ratio=0.48)


def draw_void_reaper(c: CelCanvas, k: dict[str, Any], p: PoseAngles) -> None:
    void_black = "#0b0614"
    obsidian = "#1b132b"
    necro = "#3b2c59"
    violet = "#9333ea"
    magenta = "#e84cff"

    # Long Tattered Dark-Matter Reaper Cloak & Spectral Coattails behind body
    cw = p.cape_wave
    for idx, ca in enumerate([-64.0 + cw, -40.0 + cw * 0.75, -16.0 + cw * 0.5]):
        cl = [74.0, 82.0, 68.0][idx]
        cloak = local_pts(
            (k["pelvis"][0] - 4.0, k["pelvis"][1] - 4.0),
            ca,
            [
                (-6.0, 0.0),
                (7.5, 4.0),
                (14.5, cl * 0.58),
                (8.5, cl),
                (1.5, cl * 0.76),
                (-4.5, cl * 0.94),
                (-10.5, cl * 0.65),
            ],
        )
        c.shade_poly(cloak, base_col=obsidian if idx % 2 == 0 else "#25193b", shadow_col=void_black, rim_col=violet, metallic=0.2)

    # Back Leg (Clawed Abyssal Greave)
    c.shade_poly(limb_poly(k["b_hip"], k["b_knee"], 12.0, 9.2, 1.8), base_col=void_black, hi_col=obsidian, rim_col=violet)
    c.shade_poly(limb_poly(k["b_knee"], k["b_ank"], 11.2, 8.2, 2.4, 0.35), base_col=obsidian, shadow_col=void_black, hi_col=necro, rim_col=magenta)
    _draw_boot(c, k["b_ank"], p.b_foot, obsidian, necro, void_black, magenta, length=16.5, height=8.5, clawed=True)

    # Back Arm + Spiked Necro Pauldron
    c.shade_poly(limb_poly(k["b_sh"], k["b_elb"], 9.8, 7.8, 1.5), base_col=void_black, hi_col=obsidian, rim_col=violet)
    c.shade_poly(limb_poly(k["b_elb"], k["b_hand"], 9.5, 7.2, 1.8), base_col=obsidian, shadow_col=void_black, hi_col=necro, rim_col=magenta)
    b_sp = local_pts(k["b_sh"], p.b_uarm * 0.35 + 10.0, [(-8.0, -5.0), (6.0, -16.0), (10.5, -4.0), (9.5, 8.5), (-7.0, 9.0)])
    c.shade_poly(b_sp, base_col=obsidian, shadow_col=void_black, hi_col=necro, rim_col=magenta)

    # Skeletal Rib-Plate Torso + Glowing Magenta-Violet Chest Singularity Orb
    ta = -k["torso_ang"]
    spine_waist = local_pts(k["pelvis"], 180.0 + ta, [(-8.0, 2.0), (8.8, 2.0), (12.5, 23.0), (-11.0, 23.0)])
    c.shade_poly(spine_waist, base_col=void_black, hi_col=obsidian, rim_col=violet)
    ribs = local_pts(k["chest"], 180.0 + ta, [(-12.5, -4.0), (14.5, -4.0), (16.5, 13.5), (-13.5, 12.5)])
    c.shade_poly(ribs, base_col=obsidian, shadow_col=void_black, hi_col=necro, rim_col=magenta, metallic=0.6)
    for ry in [-1.5, 3.5, 8.5]:
        rib_line = local_pts(k["chest"], 180.0 + ta, [(-8.5, ry), (12.0, ry + 0.8), (11.5, ry + 2.4), (-8.5, ry + 1.6)])
        c.shade_poly(rib_line, base_col=necro, hi_col="#7c68a6", ink_px=0)
    orb = local_pts(k["chest"], 180.0 + ta, [(5.0, -0.5), (9.8, 4.2), (5.0, 9.0), (0.2, 4.2)])
    c.emissive_poly(orb, glow_col=magenta, core_col="#ffffff", bloom=4.2)

    # Tattered Front Reaper Loincloth + Clawed Front Leg
    c.shade_poly(limb_poly(k["f_hip"], k["f_knee"], 13.0, 9.8, 2.0), base_col=obsidian, shadow_col=void_black, rim_col=violet)
    c.shade_poly(limb_poly(k["f_knee"], k["f_ank"], 12.0, 8.6, 2.5, 0.35), base_col=obsidian, shadow_col=void_black, hi_col=necro, rim_col=magenta)
    knee_sp = local_pts(k["f_knee"], p.f_shin, [(-2.5, -5.0), (8.2, -9.0), (6.8, 7.0), (-2.5, 5.0)])
    c.shade_poly(knee_sp, base_col=necro, shadow_col=void_black, rim_col=magenta)
    _draw_boot(c, k["f_ank"], p.f_foot, obsidian, necro, void_black, magenta, length=17.2, height=8.8, clawed=True)

    loin = local_pts(
        (k["pelvis"][0] + 1.5, k["pelvis"][1] + 1.0),
        p.f_thigh * 0.3 - 6.0,
        [(-7.5, -2.0), (7.5, -2.0), (9.5, 28.0), (2.5, 38.0), (-2.5, 27.0), (-7.5, 35.0)],
    )
    c.shade_poly(loin, base_col=obsidian, shadow_col=void_black, hi_col=necro, rim_col=violet)

    # Head: Deep Pointed Horned Reaper Cowl + Pitch-Black Void Face + Glowing Magenta Eyes
    ha = 180.0 - k["head_ang"]
    hc = k["head"]
    cowl = local_pts(
        hc,
        ha,
        [
            (-12.5, -2.0),
            (11.5, -2.0),
            (13.5, 11.5),
            (3.0, 19.0),
            (-15.5, 24.5),
            (-10.5, 15.5),
            (-13.5, 6.5),
        ],
    )
    c.shade_poly(cowl, base_col=obsidian, shadow_col=void_black, hi_col=necro, rim_col=magenta, metallic=0.3)
    # Pitch-black shadow inside hood
    hood_void = local_pts(hc, ha, [(0.5, -0.5), (11.5, 0.5), (11.2, 11.2), (1.5, 12.5)])
    c.shade_poly(hood_void, base_col="#030108", shadow_col="#020005", hi_col="#06020f", ink_px=0, metallic=0.0)
    # Two piercing glowing violet-magenta eyes inside hood shadow!
    eye1 = local_pts(hc, ha, [(3.5, 6.8), (7.2, 6.2), (6.5, 8.6), (3.0, 8.2)])
    eye2 = local_pts(hc, ha, [(8.2, 6.2), (11.2, 6.8), (10.5, 8.6), (8.0, 8.2)])
    c.emissive_poly(eye1, glow_col=magenta, core_col="#ffffff", bloom=3.0)
    c.emissive_poly(eye2, glow_col=magenta, core_col="#ffffff", bloom=2.6)
    # Twin Dark-Matter Horns on Hood
    horn_f = local_pts(hc, ha, [(1.0, 12.5), (-1.5, 24.5), (3.8, 14.5)])
    horn_b = local_pts(hc, ha, [(7.5, 11.5), (8.5, 22.5), (10.8, 11.0)])
    c.shade_poly(horn_f, base_col=necro, shadow_col=void_black, hi_col="#c084fc")
    c.shade_poly(horn_b, base_col=necro, shadow_col=void_black, hi_col="#c084fc")

    if p.slash_arc is not None:
        a0, a1, rad = p.slash_arc
        c.emissive_arc((k["chest"][0] + 16.0, k["chest"][1] + 2.0), rad, rad * 0.62, a0, a1, glow_col=magenta, core_col="#fae8ff", alpha=230)

    # Giant Curved Crescent Void Great-Scythe + Spiked Front Arm
    _draw_void_great_scythe(c, k["f_hand"], p.f_farm + p.f_wep)
    c.shade_poly(limb_poly(k["f_sh"], k["f_elb"], 10.2, 8.0, 1.5), base_col=obsidian, shadow_col=void_black, rim_col=violet)
    c.shade_poly(limb_poly(k["f_elb"], k["f_hand"], 10.0, 7.6, 2.0), base_col=necro, shadow_col=void_black, rim_col=magenta)
    c.shade_circle(k["f_hand"], 4.6, base_col=obsidian, hi_col=necro, rim_col=magenta)
    f_paul = local_pts(
        k["f_sh"],
        p.f_uarm * 0.35 - 10.0,
        [(-9.5, -4.0), (-12.5, -16.5), (-2.0, -9.0), (8.5, -5.0), (9.5, 9.5), (-8.5, 10.5)],
    )
    c.shade_poly(f_paul, base_col=obsidian, shadow_col=void_black, hi_col=necro, rim_col=magenta)

    if p.blast_glow > 0.1:
        bh = joint(k["b_hand"], 14.0, p.b_farm)
        c.emissive_poly(
            [(bh[0] + math.cos(i * 0.628) * 14 * p.blast_glow, bh[1] + math.sin(i * 0.628) * 14 * p.blast_glow) for i in range(10)],
            glow_col=magenta,
            core_col="#05010a",
            bloom=5.5,
        )


HERO_DRAWERS = {
    "nova_blade": draw_nova_blade,
    "crimson_flare": draw_crimson_flare,
    "volt_sentinel": draw_volt_sentinel,
    "emerald_phantom": draw_emerald_phantom,
    "obsidian_warden": draw_obsidian_warden,
    "cryo_archon": draw_cryo_archon,
    "void_reaper": draw_void_reaper,
}


def render_hero_pose(hero_id: str, pose: PoseAngles):
    spec = HERO_RIG_SPECS[hero_id]
    cw, ch = spec["canvas"]
    canvas = CelCanvas(w=cw, h=ch)
    skel = solve_skeleton(hero_id, pose)
    HERO_DRAWERS[hero_id](canvas, skel, pose)
    return canvas.finalize(foot_x=skel["fx"], foot_y=skel["fy"])

"""Extract and synthesize compact, ultra-crisp HD sprites for all 7 Per-Hero Legendary Skins.

Outputs `<hid>_skin_*` frames into `public/assets/game/` and registers them in `src/config/sprites.json`:
  - <hid>_skin_art (420px HD cutout splash for Menu showcase, HUD bust portrait & Ultimate Cut-in)
  - <hid>_skin_idle & <hid>_skin_idle_1..8
  - <hid>_skin_walk_1..12 (subsampled smoothly from 24-frame crossover articulated sprint)
  - <hid>_skin_jump & <hid>_skin_jump_1..4
  - <hid>_skin_attack_c1..c3_1..4 & <hid>_skin_attack_slash
  - <hid>_skin_attack_blast & <hid>_skin_attack_blast_1..4
  - <hid>_skin_cast_ult_1..4
  - <hid>_skin_dash & <hid>_skin_dash_1..4
  - <hid>_skin_hit_reaction & <hid>_skin_hit_reaction_1..2
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from build_hd_painted_heroes import (
    ARTIFACT_DIR,
    MANIFEST_PATH,
    OUT_DIR,
    SCRATCH_DIR,
    _bilinear_warp,
    _save_png,
    build_blast_and_ult_8,
    build_combo_18,
    build_dash_6,
    build_hurt_4,
    build_idle_16,
    build_jump_8,
    build_walk_24,
    chroma_cutout_rgba,
    find_split_gutter,
    trim_and_scale,
)

SKIN_SPECS: dict[str, dict] = {
    "nova_blade": {
        "art_src": "nova_blade_skin_art_raw_1796114295661.jpg",
        "sheet_src": "nova_blade_skin_sheet_raw_1796114347496.jpg",
        "chroma": "magenta",
        "idle_h": 182,
        "run_h": 186,
        "atk_h": 184,
        "glow": (251, 191, 36),
        "core": (255, 251, 235),
        "leg_src": ("q0", 0.14, 0.48, 0.50, 14.0),
        "thigh_fill_rgb": (212, 198, 178),
        "thigh_hi_rgb": (248, 224, 140),
        "run_body": ("q0", 0.56, 4.5),
        "jump_body": ("q0", 0.56, 0.0),
    },
    "crimson_flare": {
        "art_src": "crimson_flare_skin_art_raw_1796114300184.jpg",
        "sheet_src": "crimson_flare_skin_sheet_raw_1796114359367.jpg",
        "chroma": "green",
        "idle_h": 184,
        "run_h": 180,
        "atk_h": 184,
        "glow": (168, 85, 247),
        "core": (103, 232, 249),
        "leg_src": ("q0", 0.44, 0.86, 0.52, -16.0),
        "thigh_fill_rgb": (48, 42, 62),
        "thigh_hi_rgb": (136, 92, 196),
        "run_body": ("q1", 0.55, -8.5),
        "jump_body": ("q0", 0.56, 0.0),
        "keep_left_cape": 0.36,
    },
    "volt_sentinel": {
        "art_src": "volt_sentinel_skin_art_raw_1796114350803.jpg",
        "sheet_src": "volt_sentinel_skin_sheet_raw_1796114364270.jpg",
        "chroma": "magenta",
        "idle_h": 174,
        "run_h": 172,
        "atk_h": 174,
        "glow": (0, 245, 255),
        "core": (224, 255, 255),
        "leg_src": ("q0", 0.08, 0.42, 0.52, 22.0),
        "thigh_fill_rgb": (196, 212, 224),
        "thigh_hi_rgb": (140, 244, 255),
        "run_body": ("q1", 0.54, -10.0),
        "jump_body": ("q0", 0.54, 0.0),
    },
    "emerald_phantom": {
        "art_src": "emerald_phantom_skin_art_raw_1796114313681.jpg",
        "sheet_src": None,
        "chroma": "green",
        "idle_h": 176,
        "run_h": 174,
        "atk_h": 176,
        "glow": (255, 34, 85),
        "core": (255, 208, 220),
        "leg_src": ("q0", 0.56, 0.90, 0.54, -14.0),
        "thigh_fill_rgb": (46, 38, 42),
        "thigh_hi_rgb": (190, 46, 70),
        "run_body": ("q0", 0.56, 7.5),
        "jump_body": ("q0", 0.56, 0.0),
        "keep_left_cape": 0.34,
    },
    "obsidian_warden": {
        "art_src": "obsidian_warden_skin_art_raw_1796114323986.jpg",
        "sheet_src": "obsidian_warden_skin_sheet_raw_1796114359333.jpg",
        "chroma": "magenta",
        "idle_h": 200,
        "run_h": 196,
        "atk_h": 200,
        "glow": (96, 165, 250),
        "core": (253, 230, 138),
        "leg_src": ("q0", 0.14, 0.44, 0.54, 10.0),
        "thigh_fill_rgb": (38, 56, 108),
        "thigh_hi_rgb": (166, 196, 242),
        "run_body": ("q0", 0.57, 4.0),
        "jump_body": ("q0", 0.57, 0.0),
        "keep_right_shield": 0.67,
    },
    "cryo_archon": {
        "art_src": "cryo_archon_skin_art_raw_1796114317457.jpg",
        "sheet_src": "cryo_archon_skin_sheet_raw_1796114361616.jpg",
        "chroma": "green",
        "idle_h": 190,
        "run_h": 186,
        "atk_h": 188,
        "glow": (255, 106, 26),
        "core": (255, 232, 128),
        "leg_src": ("q0", 0.36, 0.60, 0.50, -4.0),
        "thigh_fill_rgb": (172, 46, 48),
        "thigh_hi_rgb": (244, 206, 118),
        "run_body": ("q1", 0.54, -4.0),
        "jump_body": ("q0", 0.56, 0.0),
    },
    "void_reaper": {
        "art_src": "void_reaper_skin_art_raw_v2_1796114331905.jpg",
        "sheet_src": None,
        "chroma": "magenta",
        "idle_h": 194,
        "run_h": 192,
        "atk_h": 194,
        "glow": (45, 212, 191),
        "core": (240, 253, 250),
        "leg_src": ("q0", 0.32, 0.60, 0.54, 4.0),
        "thigh_fill_rgb": (222, 212, 202),
        "thigh_hi_rgb": (150, 234, 224),
        "run_body": ("q0", 0.56, 6.5),
        "jump_body": ("q0", 0.56, 0.0),
        "keep_left_cape": 0.34,
    },
}


def make_dynamic_slash_pose(idle_arr: np.ndarray) -> np.ndarray:
    """Create a dynamic forward-leaning attack pose from a full-body cutout when no separate q3 exists."""
    h, w = idle_arr.shape[:2]
    pad = 28
    padded = np.zeros((h + pad * 2, w + pad * 2, 4), dtype=np.uint8)
    padded[pad : pad + h, pad : pad + w] = idle_arr
    ph, pw = padded.shape[:2]
    yy, xx = np.mgrid[0:ph, 0:pw].astype(np.float32)
    px = pw * 0.48
    py = ph - pad - 4.0
    dx = xx - px
    dy = yy - py
    w_up = np.clip((py - yy) / max(1.0, h * 0.68), 0.0, 1.0)
    th = np.radians(11.5 * w_up)
    ca, sa = np.cos(th), np.sin(th)
    lx = dx - 14.0 * w_up
    ly = dy + 4.0 * w_up
    warped = _bilinear_warp(padded, px + lx * ca + ly * sa, py - lx * sa + ly * ca)
    return trim_and_scale(warped, target_h=h, pad=2)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
    manifest: dict[str, dict] = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    contact_rows: list[tuple[str, list[np.ndarray]]] = []

    for hid, spec in SKIN_SPECS.items():
        prefix = f"{hid}_skin"
        print(f"[{prefix}] Building Legendary Skin assets...")
        raw_art = np.asarray(Image.open(ARTIFACT_DIR / spec["art_src"]).convert("RGB"))
        art_cut = chroma_cutout_rgba(raw_art, spec["chroma"])
        art_hd = trim_and_scale(art_cut, target_h=420, pad=2)
        manifest[f"{prefix}_art"] = _save_png(art_hd, f"{prefix}_art", 0.5)

        if spec["sheet_src"]:
            raw_sheet = np.asarray(Image.open(ARTIFACT_DIR / spec["sheet_src"]).convert("RGB"))
            sheet_cut = chroma_cutout_rgba(raw_sheet, spec["chroma"])
            split_y = find_split_gutter(sheet_cut, axis=0)
            split_x = find_split_gutter(sheet_cut, axis=1)
            q_idle = trim_and_scale(sheet_cut[:split_y, :split_x], target_h=spec["idle_h"], pad=2)
            q_run_a = trim_and_scale(sheet_cut[:split_y, split_x:], target_h=spec["run_h"], pad=2)
            q_run_b = trim_and_scale(sheet_cut[split_y:, :split_x], target_h=spec["run_h"], pad=2)
            q_atk = trim_and_scale(sheet_cut[split_y:, split_x:], target_h=spec["atk_h"], pad=2)
        else:
            q_idle = trim_and_scale(art_cut, target_h=spec["idle_h"], pad=2)
            q_run_a = trim_and_scale(art_cut, target_h=spec["run_h"], pad=2)
            q_run_b = q_run_a.copy()
            q_atk = make_dynamic_slash_pose(q_idle)

        quads = {"q0": q_idle, "q1": q_run_a, "q2": q_run_b, "q3": q_atk}

        # Compact 8-frame idle (subsampled from smooth 16-frame breathe)
        idle16, idle_ax = build_idle_16(q_idle, spec["glow"])
        for out_i, src_i in enumerate(range(0, 16, 2), 1):
            manifest[f"{prefix}_idle_{out_i}"] = _save_png(idle16[src_i], f"{prefix}_idle_{out_i}", idle_ax)
        manifest[f"{prefix}_idle"] = dict(manifest[f"{prefix}_idle_1"])

        # Compact 12-frame articulated crossover walk (every 2nd frame of 24-frame run)
        walk24, walk_ax = build_walk_24(quads, spec)
        for out_i, src_i in enumerate(range(0, 24, 2), 1):
            manifest[f"{prefix}_walk_{out_i}"] = _save_png(walk24[src_i], f"{prefix}_walk_{out_i}", walk_ax)

        # Compact 4-frame jump
        jump8, jump_ax = build_jump_8(quads, spec)
        for out_i, src_i in enumerate((0, 2, 4, 6), 1):
            manifest[f"{prefix}_jump_{out_i}"] = _save_png(jump8[src_i], f"{prefix}_jump_{out_i}", jump_ax)
        manifest[f"{prefix}_jump"] = dict(manifest[f"{prefix}_jump_3"])

        # Compact 4-frame per combo step (c1..c3)
        combo18, combo_ax = build_combo_18(q_idle, q_atk, spec["glow"], spec["core"])
        for c_idx in range(3):
            for out_f, src_f in enumerate((0, 2, 3, 5), 1):
                ckey = f"{prefix}_attack_c{c_idx + 1}_{out_f}"
                manifest[ckey] = _save_png(combo18[c_idx * 6 + src_f], ckey, combo_ax)
        manifest[f"{prefix}_attack_slash"] = dict(manifest[f"{prefix}_attack_c1_2"])

        # Compact 4-frame dash
        dash6, dash_ax = build_dash_6(q_run_a, unhunch_deg=float(spec["run_body"][2]))
        for out_i, src_i in enumerate((0, 2, 3, 5), 1):
            manifest[f"{prefix}_dash_{out_i}"] = _save_png(dash6[src_i], f"{prefix}_dash_{out_i}", dash_ax)
        manifest[f"{prefix}_dash"] = dict(manifest[f"{prefix}_dash_2"])

        # Compact 4-frame blast & 4-frame ult
        blast8, blast_ax = build_blast_and_ult_8(q_atk, q_idle, spec["glow"], is_ult=False)
        for out_i, src_i in enumerate((0, 2, 4, 6), 1):
            manifest[f"{prefix}_attack_blast_{out_i}"] = _save_png(blast8[src_i], f"{prefix}_attack_blast_{out_i}", blast_ax)
        manifest[f"{prefix}_attack_blast"] = dict(manifest[f"{prefix}_attack_blast_2"])

        ult8, ult_ax = build_blast_and_ult_8(q_atk, q_idle, spec["glow"], is_ult=True)
        for out_i, src_i in enumerate((0, 2, 4, 6), 1):
            manifest[f"{prefix}_cast_ult_{out_i}"] = _save_png(ult8[src_i], f"{prefix}_cast_ult_{out_i}", ult_ax)

        # Compact 2-frame hurt
        hurt4, hurt_ax = build_hurt_4(q_idle)
        for out_i, src_i in enumerate((0, 2), 1):
            manifest[f"{prefix}_hit_reaction_{out_i}"] = _save_png(hurt4[src_i], f"{prefix}_hit_reaction_{out_i}", hurt_ax)
        manifest[f"{prefix}_hit_reaction"] = dict(manifest[f"{prefix}_hit_reaction_1"])

        contact_rows.append((hid, [art_hd, idle16[0], walk24[0], walk24[12], jump8[4], combo18[14]]))
        print(f"   -> Built {prefix} cleanly (art={art_hd.shape[1]}x{art_hd.shape[0]}, idle={idle16[0].shape[1]}x{idle16[0].shape[0]})")

    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")

    cols = ["SPLASH ART", "IDLE", "RUN R-LEAD", "RUN L-LEAD", "JUMP APEX", "COMBO 3"]
    cw, ch = 195, 210
    sheet = Image.new("RGBA", (155 + len(cols) * cw, 44 + len(contact_rows) * ch), (9, 17, 30, 255))
    sd = ImageDraw.Draw(sheet)
    for ci, cname in enumerate(cols):
        sd.text((160 + ci * cw + 20, 14), cname, fill=(130, 232, 255, 255))
    for ri, (hid, imgs) in enumerate(contact_rows):
        y_top = 42 + ri * ch
        sd.line([(10, y_top + ch - 12), (sheet.width - 10, y_top + ch - 12)], fill=(40, 75, 110, 255), width=1)
        sd.text((12, y_top + 84), hid.replace("_", "\n").upper(), fill=(255, 255, 255, 255))
        for ci, arr in enumerate(imgs):
            im = Image.fromarray(arr, mode="RGBA")
            sc = min(1.0, 182 / max(1, im.width), 192 / max(1, im.height))
            dw, dh = max(1, int(im.width * sc)), max(1, int(im.height * sc))
            if sc < 0.999:
                im = im.resize((dw, dh), Image.Resampling.LANCZOS)
            cx = 160 + ci * cw + cw // 2
            by = y_top + ch - 12
            sheet.alpha_composite(im, (cx - dw // 2, by - dh))

    out_sheet = SCRATCH_DIR / "all_7_legendary_skins_sheet.png"
    sheet.save(out_sheet)
    print(f"Saved Legendary Skins QA contact sheet -> {out_sheet}")


if __name__ == "__main__":
    main()

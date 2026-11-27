"""Build 15 HD seamless multi-layer stage textures + 4 HD painted 2.5D sci-fi arena props.

Upgrades all 5 stages (`city`, `lab`, `lava`, `orbit`, `void`):
  1. bg_<id>_vista.png (1280x720 RGB)  -- seamless wraparound-blended HD painted skyline/vista
  2. bg_<id>_mid.png   (1280x580 RGBA) -- volumetric atmospheric light shafts & subtle horizon mist (NO flat cartoon boxes!)
  3. bg_<id>_deck.png  (1280x210 RGBA) -- genuine HD hand-painted 2.5D combat platform deck aligned flush to GROUND_Y=568 (row 58)
  4. public/assets/game/prop_{crate,barrel,pylon,chest}.png -- genuine HD hand-painted 2.5D sci-fi destructible props!
"""

from __future__ import annotations

from collections import deque
import json
import math
import os
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "public" / "assets" / "backgrounds_hd"
GAME_DIR = ROOT / "public" / "assets" / "game"
MANIFEST_PATH = ROOT / "src" / "config" / "sprites.json"
ARTIFACTS_DIR = Path(r"C:\Users\ADMIN\.gemini\antigravity\brain\5758b681-aadb-4d9f-9bc6-719a159f9220")
SCRATCH_DIR = ARTIFACTS_DIR / "scratch"

DECK_SHEET_12 = ARTIFACTS_DIR / "platform_decks_asset_sheet_v2_1795766098237.jpg"
DECK_SHEET_34 = ARTIFACTS_DIR / "environment_platform_decks_sheet_1795766082742.jpg"
VOID_PROPS_SHEET = ARTIFACTS_DIR / "cosmic_void_platform_props_sheet_1795766091602.jpg"

STAGES = {
    "city": {
        "src": ARTIFACTS_DIR / "stage1_cyberpunk_bg_clean_1795687489049.jpg",
        "accent": (24, 230, 255),
        "accent2": (236, 72, 153),
        "fog": (6, 13, 26),
        "sub_dark": (7, 11, 20),
        "deck_sheet": DECK_SHEET_12,
        "deck_chroma": "green",
        "deck_half": "top",
        "x_crop": (0.01, 0.99),
        "walk_frac": 0.36,
        "target_h": 176,
    },
    "lab": {
        "src": ARTIFACTS_DIR / "stage2_bio_cybernetic_reactor_vista_v2_1795687491479.jpg",
        "accent": (55, 255, 176),
        "accent2": (245, 158, 11),
        "fog": (5, 16, 15),
        "sub_dark": (6, 13, 13),
        "deck_sheet": DECK_SHEET_12,
        "deck_chroma": "green",
        "deck_half": "bottom",
        "x_crop": (0.01, 0.99),
        "walk_frac": 0.34,
        "target_h": 182,
    },
    "lava": {
        "src": ARTIFACTS_DIR / "stage3_volcanic_forge_bg_1795687475314.jpg",
        "accent": (255, 110, 38),
        "accent2": (255, 210, 70),
        "fog": (22, 9, 5),
        "sub_dark": (14, 7, 5),
        "deck_sheet": DECK_SHEET_34,
        "deck_chroma": "magenta",
        "deck_half": "top",
        "x_crop": (0.13, 0.87),
        "walk_frac": 0.23,
        "target_h": 172,
    },
    "orbit": {
        "src": ARTIFACTS_DIR / "stage4_orbital_dreadnought_vista_1795687476012.jpg",
        "accent": (56, 189, 248),
        "accent2": (168, 85, 247),
        "fog": (5, 10, 24),
        "sub_dark": (7, 11, 22),
        "deck_sheet": DECK_SHEET_34,
        "deck_chroma": "magenta",
        "deck_half": "bottom",
        "x_crop": (0.02, 0.98),
        "walk_frac": 0.30,
        "target_h": 184,
    },
    "void": {
        "src": ARTIFACTS_DIR / "stage5_cosmic_void_singularity_bg_1795687476667.jpg",
        "accent": (217, 70, 239),
        "accent2": (245, 158, 11),
        "fog": (9, 4, 20),
        "sub_dark": (8, 4, 16),
        "deck_sheet": VOID_PROPS_SHEET,
        "deck_chroma": "green",
        "deck_half": "top",
        "x_crop": (0.14, 0.86),
        "walk_frac": 0.25,
        "target_h": 168,
    },
}


def chroma_cutout(rgb_arr: np.ndarray, mode: str, flood_edges_only: bool = False) -> np.ndarray:
    arr = rgb_arr.astype(np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    excess = (g - np.maximum(r, b)) if mode == "green" else (np.minimum(r, b) - g)
    h, w = excess.shape
    bg_cand = excess > 24.0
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

    bg_mask = vis if flood_edges_only else (vis | (excess > 62.0))
    bg_pil = Image.fromarray((bg_mask.astype(np.uint8) * 255), mode="L")
    near_bg = np.asarray(bg_pil.filter(ImageFilter.MaxFilter(5)), dtype=np.float32) > 128.0

    alpha = np.ones((h, w), dtype=np.float32)
    alpha[bg_mask] = 0.0
    edge = near_bg & (~bg_mask)
    edge_a = np.clip(1.0 - (excess - 8.0) / 48.0, 0.0, 1.0)
    alpha[edge] = np.minimum(alpha[edge], edge_a[edge])

    or_, og, ob = r.copy(), g.copy(), b.copy()
    spill = near_bg & (excess > 0.0)
    if mode == "green":
        cap = np.maximum(or_, ob)
        og[spill] = np.minimum(og[spill], cap[spill])
    else:
        over = np.maximum(0.0, np.minimum(or_, ob) - og)
        or_[spill] = np.clip(or_[spill] - over[spill] * 0.96, 0.0, 255.0)
        ob[spill] = np.clip(ob[spill] - over[spill] * 0.96, 0.0, 255.0)

    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, 0] = np.clip(or_, 0, 255).astype(np.uint8)
    rgba[:, :, 1] = np.clip(og, 0, 255).astype(np.uint8)
    rgba[:, :, 2] = np.clip(ob, 0, 255).astype(np.uint8)
    rgba[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    rgba[rgba[:, :, 3] < 18] = 0
    return rgba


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


def seamless_wrap_rgba(arr: np.ndarray, half: int = 84) -> np.ndarray:
    """Smooth symmetric cosine cross-blend at left/right borders so tileSprite scrolling has zero seam."""
    orig = arr.astype(np.float32)
    out = orig.copy()
    for i in range(half):
        k = 0.5 * (1.0 - math.cos((1.0 - i / float(half)) * math.pi))
        out[:, i, :] = orig[:, i, :] * (1.0 - k * 0.5) + orig[:, -1 - i, :] * (k * 0.5)
        out[:, -1 - i, :] = orig[:, -1 - i, :] * (1.0 - k * 0.5) + orig[:, i, :] * (k * 0.5)
    boundary = 0.5 * (orig[:, 0, :] + orig[:, -1, :])
    out[:, 0, :] = boundary
    out[:, -1, :] = boundary
    return np.clip(out, 0, 255).astype(np.uint8)


def build_seamless_vista(src_path: Path, fog_rgb: tuple[int, int, int]) -> Image.Image:
    """Resize HD painted vista to 1280x720 with vivid colors & subtle lower-edge contrast fade (no heavy mud!)."""
    im = cover_resize(Image.open(src_path).convert("RGB"), 1280, 720)
    arr = seamless_wrap_rgba(np.array(im, dtype=np.uint8), half=96).astype(np.float32)

    # Subtle lower horizon mist ONLY below y=500 so upper painted skyline/nebula stays 100% vibrant!
    yy = np.linspace(0.0, 1.0, 720, dtype=np.float32)[:, None, None]
    fog_w = np.clip((yy - 0.70) / 0.30, 0.0, 1.0) ** 1.5 * 0.55
    fog = np.array(fog_rgb, dtype=np.float32)[None, None, :]
    arr = arr * (1.0 - fog_w) + fog * fog_w
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")


def build_midground(stage_id: str, cfg: dict) -> Image.Image:
    """Renders subtle, cinematic volumetric god-rays, atmospheric mist & bokeh (ZERO flat cartoon rectangles!)
    so the gorgeous HD painted vista artwork shines through with rich 2.5D parallax depth!
    """
    w, h = 1280, 580
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im, "RGBA")
    ac = cfg["accent"]
    ac2 = cfg["accent2"]

    # Diagonal volumetric light shafts blurred smoothly
    shafts = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shafts, "RGBA")
    beam_xs = [140, 460, 790, 1080]
    for idx, bx in enumerate(beam_xs):
        col = ac if idx % 2 == 0 else ac2
        top_w = 34 + (idx % 2) * 18
        bot_w = 110 + (idx % 2) * 36
        slant = 95 if stage_id != "void" else 0
        sd.polygon(
            [
                (bx - top_w, 0),
                (bx + top_w, 0),
                (bx + slant + bot_w, h),
                (bx + slant - bot_w, h),
            ],
            fill=(*col, 24 if stage_id != "orbit" else 16),
        )
    shafts = shafts.filter(ImageFilter.GaussianBlur(radius=26.0))
    im.alpha_composite(shafts)

    # Soft horizon atmospheric glow band right behind the combat deck guardrail (y = 440..580)
    mist = np.zeros((h, w, 4), dtype=np.uint8)
    yy = np.arange(h, dtype=np.float32)[:, None]
    xx = np.arange(w, dtype=np.float32)[None, :]
    band = np.exp(-((yy - 515.0) / 48.0) ** 2)
    wave = 0.65 + 0.35 * np.sin(xx * (2.0 * math.pi / 640.0))
    a_mist = np.clip(band * wave * 44.0, 0, 255).astype(np.uint8)
    mist[:, :, 0] = ac[0]
    mist[:, :, 1] = ac[1]
    mist[:, :, 2] = ac[2]
    mist[:, :, 3] = a_mist
    im.alpha_composite(Image.fromarray(mist, "RGBA"))

    # Subtle glowing parallax bokeh motes in mid-air
    bokeh = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    bd = ImageDraw.Draw(bokeh, "RGBA")
    for k in range(14):
        kx = int((k * 97 + 50) % (w - 80)) + 40
        ky = 140 + int((k * 137) % 340)
        kr = 5 + (k % 4) * 3
        c = ac if k % 3 != 0 else ac2
        bd.ellipse([kx - kr, ky - kr, kx + kr, ky + kr], fill=(*c, 42))
    bokeh = bokeh.filter(ImageFilter.GaussianBlur(radius=4.5))
    im.alpha_composite(bokeh)
    return im


def build_painted_deck(stage_id: str, cfg: dict) -> Image.Image:
    """Extracts the genuine HD hand-painted 2.5D stage platform strip and aligns its walkable top surface
    flush to row 58 (GROUND_Y = 568 when deck sprite is placed at y = 510 in GameScene!).
    """
    raw_rgb = np.asarray(Image.open(cfg["deck_sheet"]).convert("RGB"))
    sh, sw = raw_rgb.shape[:2]
    # Split horizontal mid-gutter near 38%..62%
    r, g, b = raw_rgb[:, :, 0].astype(np.float32), raw_rgb[:, :, 1].astype(np.float32), raw_rgb[:, :, 2].astype(np.float32)
    ex = (g - np.maximum(r, b)) if cfg["deck_chroma"] == "green" else (np.minimum(r, b) - g)
    fg_row = (ex <= 28.0).sum(axis=1)
    split_y = min(range(int(sh * 0.36), int(sh * 0.64)), key=lambda y: (int(fg_row[y]), abs(y - sh // 2)))

    half_rgb = raw_rgb[:split_y, :] if cfg["deck_half"] == "top" else raw_rgb[split_y:, :]
    # Horizontal crop first (e.g. uniform central span on Void & Lava bridges)
    xc0 = int(half_rgb.shape[1] * cfg["x_crop"][0])
    xc1 = int(half_rgb.shape[1] * cfg["x_crop"][1])
    sub_rgb = half_rgb[:, xc0:xc1]
    cut = chroma_cutout(sub_rgb, cfg["deck_chroma"], flood_edges_only=False)

    ys, _ = np.where(cut[:, :, 3] >= 40)
    y0, y1 = max(0, int(ys.min())), min(cut.shape[0], int(ys.max()) + 1)
    strip = cut[y0:y1, :, :]

    target_w = 1280
    target_h = cfg["target_h"]
    strip_im = Image.fromarray(strip, mode="RGBA").resize((target_w, target_h), Image.Resampling.LANCZOS)
    # Crisp unsharp pass on opaque deck metalwork/stonework
    rgb_sh = strip_im.convert("RGB").filter(ImageFilter.UnsharpMask(radius=0.9, percent=70, threshold=3))
    strip_arr = np.asarray(strip_im, dtype=np.uint8).copy()
    sh_arr = np.asarray(rgb_sh, dtype=np.uint8)
    solid = strip_arr[:, :, 3] >= 180
    strip_arr[solid, :3] = sh_arr[solid]
    strip_arr = seamless_wrap_rgba(strip_arr, half=80)

    # Place onto 1280x210 deck canvas so walk_frac * target_h lands on exact row 58 (GROUND_Y = 568)!
    deck_h = 210
    walk_row_in_strip = int(round(cfg["walk_frac"] * target_h))
    paste_y = 58 - walk_row_in_strip

    # Deep dark sub-deck abyss backing below row 56 so girders/arches never leak sky pixels at the bottom of the screen!
    canvas = np.zeros((deck_h, target_w, 4), dtype=np.uint8)
    sd_col = cfg["sub_dark"]
    for ry in range(56, deck_h):
        t = (ry - 56) / float(max(1, deck_h - 56))
        canvas[ry, :, 0] = int(sd_col[0] * (1.0 - 0.45 * t))
        canvas[ry, :, 1] = int(sd_col[1] * (1.0 - 0.45 * t))
        canvas[ry, :, 2] = int(sd_col[2] * (1.0 - 0.45 * t))
        canvas[ry, :, 3] = int(min(255, 215 + 40 * t))

    deck_im = Image.fromarray(canvas, mode="RGBA")
    src_im = Image.fromarray(strip_arr, mode="RGBA")
    if paste_y < 0:
        src_im = src_im.crop((0, -paste_y, target_w, target_h))
        paste_y = 0
    if paste_y + src_im.height > deck_h:
        src_im = src_im.crop((0, 0, target_w, deck_h - paste_y))
    deck_im.alpha_composite(src_im, (0, paste_y))
    return deck_im


def extract_hd_props() -> list[tuple[str, np.ndarray]]:
    """Extracts the 4 HD painted 2.5D sci-fi destructible props from the bottom half of VOID_PROPS_SHEET."""
    raw_rgb = np.asarray(Image.open(VOID_PROPS_SHEET).convert("RGB"))
    sh, sw = raw_rgb.shape[:2]
    r, g, b = raw_rgb[:, :, 0].astype(np.float32), raw_rgb[:, :, 1].astype(np.float32), raw_rgb[:, :, 2].astype(np.float32)
    ex = g - np.maximum(r, b)
    fg_row = (ex <= 28.0).sum(axis=1)
    split_y = min(range(int(sh * 0.38), int(sh * 0.62)), key=lambda y: (int(fg_row[y]), abs(y - sh // 2)))

    bot_rgba = chroma_cutout(raw_rgb[split_y:, :], "green", flood_edges_only=True)
    bh, bw = bot_rgba.shape[:2]

    # Dilate opaque mask across 29px so multi-part props (like Pylon Pedestal + Levitating Crystal!) merge into 1 box!
    op_raw = bot_rgba[:, :, 3] >= 36
    op_pil = Image.fromarray((op_raw.astype(np.uint8) * 255), mode="L")
    op = np.asarray(op_pil.filter(ImageFilter.MaxFilter(29)), dtype=np.uint8) > 0
    vis = np.zeros((bh, bw), dtype=bool)
    comps: list[tuple[int, int, int, int]] = []
    for yy in range(bh):
        for xx in np.nonzero(op[yy] & ~vis[yy])[0]:
            if vis[yy, xx]:
                continue
            pts_y: list[int] = []
            pts_x: list[int] = []
            dq = deque([(yy, xx)])
            vis[yy, xx] = True
            while dq:
                cy, cx = dq.popleft()
                if op_raw[cy, cx]:
                    pts_y.append(cy)
                    pts_x.append(cx)
                for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                    if 0 <= ny < bh and 0 <= nx < bw and not vis[ny, nx] and op[ny, nx]:
                        vis[ny, nx] = True
                        dq.append((ny, nx))
            if len(pts_x) >= 1200:
                comps.append((min(pts_x), max(pts_x) + 1, min(pts_y), max(pts_y) + 1))

    comps.sort(key=lambda b_box: b_box[0])
    if len(comps) < 4:
        raise RuntimeError(f"Expected 4 painted props in bottom half of {VOID_PROPS_SHEET}, found {len(comps)}")
    comps = comps[:4]

    prop_specs = [
        ("prop_crate", 84),
        ("prop_barrel", 78),
        ("prop_pylon", 124),
        ("prop_chest", 84),
    ]

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    saved: list[tuple[str, np.ndarray]] = []
    for (key, target_h), (x0, x1, y0, y1) in zip(prop_specs, comps):
        crop = Image.fromarray(bot_rgba[max(0, y0 - 2) : min(bh, y1 + 2), max(0, x0 - 2) : min(bw, x1 + 2)], mode="RGBA")
        nw = max(1, int(round(crop.width * (target_h / float(max(1, crop.height))))))
        resized = crop.resize((nw, target_h), Image.Resampling.LANCZOS)
        rgb_sh = resized.convert("RGB").filter(ImageFilter.UnsharpMask(radius=0.8, percent=68, threshold=3))
        arr = np.asarray(resized, dtype=np.uint8).copy()
        s_arr = np.asarray(rgb_sh, dtype=np.uint8)
        solid = arr[:, :, 3] >= 180
        arr[solid, :3] = s_arr[solid]
        arr = np.pad(arr, ((2, 0), (2, 2), (0, 0)), mode="constant", constant_values=0)

        fname = f"{key}.png"
        target = GAME_DIR / fname
        tmp = GAME_DIR / f".tmp_{fname}"
        out_im = Image.fromarray(arr, mode="RGBA")
        for attempt in range(6):
            try:
                out_im.save(tmp, optimize=True)
                os.replace(tmp, target)
                break
            except OSError:
                if attempt == 5:
                    out_im.save(target, optimize=True)
                else:
                    time.sleep(0.15)
        manifest[key] = {"file": fname, "w": int(arr.shape[1]), "h": int(arr.shape[0]), "ax": 0.5}
        saved.append((key, arr))
        print(f"Extracted HD prop '{key}': {arr.shape[1]}x{arr.shape[0]}")

    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return saved


def _atomic_save(im: Image.Image, target: Path) -> None:
    tmp = target.parent / f".tmp_{target.name}"
    for attempt in range(6):
        try:
            im.save(tmp, optimize=False, compress_level=6)
            os.replace(tmp, target)
            return
        except OSError:
            if attempt == 5:
                im.save(target, optimize=False, compress_level=6)
            else:
                time.sleep(0.15)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    GAME_DIR.mkdir(parents=True, exist_ok=True)
    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)

    previews: list[Image.Image] = []
    for stage_id, cfg in STAGES.items():
        vista = build_seamless_vista(cfg["src"], cfg["fog"])
        mid = build_midground(stage_id, cfg)
        deck = build_painted_deck(stage_id, cfg)

        p_v = OUT_DIR / f"bg_{stage_id}_vista.png"
        p_m = OUT_DIR / f"bg_{stage_id}_mid.png"
        p_d = OUT_DIR / f"bg_{stage_id}_deck.png"
        _atomic_save(vista, p_v)
        _atomic_save(mid, p_m)
        _atomic_save(deck, p_d)
        print(f"Built HD stage '{stage_id}': vista={p_v.stat().st_size//1024}KB, mid={p_m.stat().st_size//1024}KB, deck={p_d.stat().st_size//1024}KB")

        comp = vista.convert("RGBA")
        comp.alpha_composite(mid, (0, 0))
        comp.alpha_composite(deck, (0, 510))
        previews.append(comp.resize((640, 360), Image.Resampling.LANCZOS))

    props = extract_hd_props()

    # Save QA contact sheet of all 5 composited stages + 4 extracted HD props!
    qa = Image.new("RGBA", (1300, 1140), (8, 14, 24, 255))
    for idx, pv in enumerate(previews):
        col = idx % 2
        row = idx // 2
        qa.alpha_composite(pv, (10 + col * 645, 10 + row * 370))
    px_off = 680
    for pname, parr in props:
        pim = Image.fromarray(parr, mode="RGBA")
        qa.alpha_composite(pim, (px_off, 920 - pim.height))
        px_off += pim.width + 48
    qa_out = SCRATCH_DIR / "hd_decks_and_props_sheet.png"
    qa.save(qa_out)
    print(f"Saved HD stages & props QA contact sheet -> {qa_out}")


if __name__ == "__main__":
    main()

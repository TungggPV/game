"""Generate opaque RGB iOS AppIcon & PWA icons from Nova Blade Skin Art."""
from pathlib import Path
import math
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "public" / "assets" / "game" / "nova_blade_skin_art.png"
OUT = ROOT / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)


def make_master_icon(size: int = 1024) -> Image.Image:
    # Dark obsidian-cyan radial gradient backdrop (opaque RGB for iOS AppIcon)
    base = Image.new("RGBA", (size, size), (5, 10, 20, 255))
    cx, cy = size * 0.5, size * 0.44
    max_r = size * 0.68

    grad = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    px = grad.load()
    for y in range(size):
        dy = y - cy
        for x in range(size):
            dx = x - cx
            t = min(1.0, math.hypot(dx, dy) / max_r)
            # Smoothfalloff from #12314d -> #07111f -> #040810
            k = (1.0 - t) ** 1.65
            r = int(4 + k * 20)
            g = int(8 + k * 48)
            b = int(16 + k * 74)
            px[x, y] = (r, g, b, 255)
    base = Image.alpha_composite(base, grad)

    # Subtle glowing cyber aura & rune ring behind character
    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    gdraw.ellipse((size * 0.16, size * 0.10, size * 0.84, size * 0.78), fill=(56, 224, 240, 75))
    gdraw.ellipse((size * 0.25, size * 0.18, size * 0.75, size * 0.68), fill=(255, 204, 86, 65))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=size * 0.08))
    base = Image.alpha_composite(base, glow)

    ring = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    rdraw = ImageDraw.Draw(ring)
    rdraw.ellipse((size * 0.11, size * 0.11, size * 0.89, size * 0.89), outline=(122, 243, 241, 130), width=6)
    rdraw.ellipse((size * 0.145, size * 0.145, size * 0.855, size * 0.855), outline=(255, 194, 118, 95), width=3)
    base = Image.alpha_composite(base, ring)

    # Frame upper bust / hero armor cleanly
    hero = Image.open(SRC).convert("RGBA")
    bbox = hero.getbbox()
    if bbox:
        hero = hero.crop(bbox)
    hw, hh = hero.size
    target_w = int(size * 0.88)
    scale = target_w / hw
    target_h = int(hh * scale)
    hero_resized = hero.resize((target_w, target_h), Image.Resampling.LANCZOS)

    # Subtle rim glow beneath hero
    shadow = hero_resized.split()[3].point(lambda a: int(a * 0.45))
    cyan_sil = Image.new("RGBA", hero_resized.size, (122, 243, 241, 255))
    cyan_sil.putalpha(shadow)
    cyan_sil = cyan_sil.filter(ImageFilter.GaussianBlur(radius=16))

    hx = (size - target_w) // 2 + int(size * 0.01)
    hy = int(size * 0.07)

    hero_layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    hero_layer.paste(cyan_sil, (hx, hy), cyan_sil)
    hero_layer.paste(hero_resized, (hx, hy), hero_resized)
    base = Image.alpha_composite(base, hero_layer)

    # Bottom cyber vignette + subtle cyan/gold accent border
    vignette = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    vdraw = ImageDraw.Draw(vignette)
    for step in range(40):
        frac = step / 40.0
        y0 = int(size * (0.72 + frac * 0.28))
        alpha = int((frac ** 1.3) * 190)
        vdraw.rectangle((0, y0, size, size), fill=(4, 8, 16, alpha))
    base = Image.alpha_composite(base, vignette)

    frame = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    fdraw = ImageDraw.Draw(frame)
    fdraw.rectangle((14, 14, size - 15, size - 15), outline=(122, 243, 241, 110), width=4)
    base = Image.alpha_composite(base, frame)

    return base.convert("RGB")


def main():
    master = make_master_icon(1024)
    targets = [
        ("icon-1024.png", 1024),
        ("icon-512.png", 512),
        ("icon-192.png", 192),
        ("icon-180.png", 180),
    ]
    for name, sz in targets:
        img = master if sz == 1024 else master.resize((sz, sz), Image.Resampling.LANCZOS)
        dest = OUT / name
        img.save(dest, format="PNG", optimize=True)
        print(f"Generated {dest} ({img.size}, {img.mode})")


if __name__ == "__main__":
    main()

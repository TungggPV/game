"""High-detail 2D Anime-Mecha Cel-Shaded Skeletal Rig & Icon Engine.

Renders multi-part articulated 2D characters at 3x supersampling using per-part
surface-normal estimation, 3-band anime cel-shading, metallic specular ridges,
elemental rim lighting, dark ink outlines, and bloomed emissive energy cores.
"""
from __future__ import annotations

import math
from typing import Sequence

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

SS = 3  # 3x supersampling for crisp antialiased anime lineart


def hex_rgb(h: str | tuple[int, int, int]) -> tuple[int, int, int]:
    if isinstance(h, tuple):
        return h
    s = h.lstrip("#")
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))


def mix_rgb(
    c1: tuple[int, int, int], c2: tuple[int, int, int], t: float
) -> tuple[int, int, int]:
    t = max(0.0, min(1.0, t))
    return (
        int(round(c1[0] * (1.0 - t) + c2[0] * t)),
        int(round(c1[1] * (1.0 - t) + c2[1] * t)),
        int(round(c1[2] * (1.0 - t) + c2[2] * t)),
    )


def rot2d(dx: float, dy: float, ang_deg: float) -> tuple[float, float]:
    r = math.radians(ang_deg)
    ca, sa = math.cos(r), math.sin(r)
    return (dx * ca - dy * sa, dx * sa + dy * ca)


def joint(
    origin: tuple[float, float], length: float, ang_deg: float
) -> tuple[float, float]:
    """ang_deg: 0 = straight down (+Y), +90 = forward/right (+X), -90 = back/left (-X)."""
    r = math.radians(ang_deg)
    return (origin[0] + math.sin(r) * length, origin[1] + math.cos(r) * length)


def limb_poly(
    p0: tuple[float, float],
    p1: tuple[float, float],
    w0: float,
    w1: float,
    bulge: float = 0.0,
    bulge_pos: float = 0.45,
) -> list[tuple[float, float]]:
    """Builds an organic tapered armor-limb polygon between p0 and p1."""
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    dist = max(1e-4, math.hypot(dx, dy))
    ux, uy = dx / dist, dy / dist
    nx, ny = -uy, ux  # points forward/up when limb goes down

    pm = (p0[0] + dx * bulge_pos, p0[1] + dy * bulge_pos)
    wm_f = (w0 * (1.0 - bulge_pos) + w1 * bulge_pos) * 0.5 + bulge
    wm_b = (w0 * (1.0 - bulge_pos) + w1 * bulge_pos) * 0.5 + bulge * 0.45

    p25 = (p0[0] + dx * 0.2, p0[1] + dy * 0.2)
    p75 = (p0[0] + dx * 0.82, p0[1] + dy * 0.82)
    w25 = (w0 * 0.8 + w1 * 0.2) * 0.5 + bulge * 0.55
    w75 = (w0 * 0.18 + w1 * 0.82) * 0.5 + bulge * 0.35

    return [
        (p0[0] - ux * w0 * 0.18 + nx * w0 * 0.42, p0[1] - uy * w0 * 0.18 + ny * w0 * 0.42),
        (p25[0] + nx * w25, p25[1] + ny * w25),
        (pm[0] + nx * wm_f, pm[1] + ny * wm_f),
        (p75[0] + nx * w75, p75[1] + ny * w75),
        (p1[0] + ux * w1 * 0.18 + nx * w1 * 0.44, p1[1] + uy * w1 * 0.18 + ny * w1 * 0.44),
        (p1[0] + ux * w1 * 0.18 - nx * w1 * 0.44, p1[1] + uy * w1 * 0.18 - ny * w1 * 0.44),
        (p75[0] - nx * (w75 * 0.92), p75[1] - ny * (w75 * 0.92)),
        (pm[0] - nx * wm_b, pm[1] - ny * wm_b),
        (p25[0] - nx * (w25 * 0.94), p25[1] - ny * (w25 * 0.94)),
        (p0[0] - ux * w0 * 0.18 - nx * w0 * 0.42, p0[1] - uy * w0 * 0.18 - ny * w0 * 0.42),
    ]


def local_pts(
    origin: tuple[float, float],
    ang_deg: float,
    pts: Sequence[tuple[float, float]],
    scale: float = 1.0,
) -> list[tuple[float, float]]:
    """Transforms local points where +X is forward and +Y is down along bone axis (ang_deg=0 is +Y)."""
    r = math.radians(ang_deg)
    ca, sa = math.cos(r), math.sin(r)
    # Bone axis B = (sin r, cos r); Forward perpendicular F = (cos r, -sin r)
    out: list[tuple[float, float]] = []
    for lx, ly in pts:
        lx *= scale
        ly *= scale
        wx = origin[0] + lx * ca + ly * sa
        wy = origin[1] - lx * sa + ly * ca
        out.append((wx, wy))
    return out


class CelCanvas:
    """High-resolution 3x supersampled multi-part cel-shaded character canvas."""

    def __init__(self, w: int = 240, h: int = 230, ss: int = SS) -> None:
        self.w = w
        self.h = h
        self.ss = ss
        self.W = w * ss
        self.H = h * ss
        self.img = Image.new("RGBA", (self.W, self.H), (0, 0, 0, 0))
        self.glow = Image.new("RGBA", (self.W, self.H), (0, 0, 0, 0))

    def _s(self, pts: Sequence[tuple[float, float]]) -> list[tuple[float, float]]:
        s = self.ss
        return [(x * s, y * s) for x, y in pts]

    def shade_poly(
        self,
        pts: Sequence[tuple[float, float]],
        base_col: str | tuple[int, int, int],
        shadow_col: str | tuple[int, int, int] | None = None,
        hi_col: str | tuple[int, int, int] | None = None,
        rim_col: str | tuple[int, int, int] | None = None,
        ink_col: str | tuple[int, int, int] = "#090d16",
        ink_px: int = 1,
        metallic: float = 0.45,
        alpha: int = 255,
    ) -> None:
        """Renders a cel-shaded, normal-beveled armor polygon with crisp dark ink outline."""
        spts = self._s(pts)
        xs = [p[0] for p in spts]
        ys = [p[1] for p in spts]
        pad = max(8, ink_px * self.ss + 6)
        x0 = max(0, int(math.floor(min(xs))) - pad)
        y0 = max(0, int(math.floor(min(ys))) - pad)
        x1 = min(self.W, int(math.ceil(max(xs))) + pad)
        y1 = min(self.H, int(math.ceil(max(ys))) + pad)
        bw, bh = x1 - x0, y1 - y0
        if bw <= 2 or bh <= 2:
            return

        mask_img = Image.new("L", (bw, bh), 0)
        mdraw = ImageDraw.Draw(mask_img)
        lpts = [(x - x0, y - y0) for x, y in spts]
        mdraw.polygon(lpts, fill=255)

        m = np.asarray(mask_img, dtype=np.float32) / 255.0
        if m.max() < 0.05:
            return

        # Smooth interior distance proxy via blurred mask for 3D cylindrical/bevel normals
        blur_r = max(2.2, min(bw, bh) * 0.16)
        smooth_img = mask_img.filter(ImageFilter.GaussianBlur(radius=blur_r))
        sm = np.asarray(smooth_img, dtype=np.float32) / 255.0

        gy, gx = np.gradient(sm)
        nx = -gx * 5.2
        ny = -gy * 5.2
        nz = np.ones_like(nx) * 0.72
        norm = np.maximum(1e-4, np.sqrt(nx * nx + ny * ny + nz * nz))
        nx /= norm
        ny /= norm
        nz /= norm

        # Key light from upper-right-front (+X is hero's facing right, -Y is up)
        lx, ly, lz = 0.48, -0.64, 0.60
        ndotl = nx * lx + ny * ly + nz * lz

        base = np.array(hex_rgb(base_col), dtype=np.float32)
        shad = (
            np.array(hex_rgb(shadow_col), dtype=np.float32)
            if shadow_col is not None
            else np.maximum(0.0, base * np.array([0.46, 0.48, 0.58], dtype=np.float32))
        )
        hi = (
            np.array(hex_rgb(hi_col), dtype=np.float32)
            if hi_col is not None
            else np.minimum(255.0, base * 1.28 + 34.0)
        )

        # 3-tone anime cel quantization with crisp anti-aliased transitions
        w_shad = np.clip((0.16 - ndotl) * 9.0, 0.0, 1.0)
        w_hi = np.clip((ndotl - 0.50) * 9.5, 0.0, 1.0)

        rgb = base[None, None, :] * (1.0 - w_shad[:, :, None]) + shad[None, None, :] * w_shad[:, :, None]
        rgb = rgb * (1.0 - w_hi[:, :, None]) + hi[None, None, :] * w_hi[:, :, None]

        # Metallic specular ridge along hot reflection angle
        if metallic > 0.01:
            hx, hy, hz = 0.30, -0.45, 0.84
            ndoth = nx * hx + ny * hy + nz * hz
            spec = np.clip((ndoth - (0.86 - metallic * 0.12)) * 16.0, 0.0, 1.0) * metallic
            spec_col = np.minimum(255.0, hi * 0.55 + 145.0)
            rgb = rgb * (1.0 - spec[:, :, None] * 0.75) + spec_col[None, None, :] * (spec[:, :, None] * 0.75)

        # Subtle back/bottom elemental rim-light
        if rim_col is not None:
            rc = np.array(hex_rgb(rim_col), dtype=np.float32)
            rim_dir = np.clip((-nx * 0.72 + ny * 0.28) - 0.22, 0.0, 1.0)
            edge_band = np.clip(1.0 - sm * 1.35, 0.0, 1.0)
            rim_w = np.clip(rim_dir * edge_band * 2.4, 0.0, 0.72)
            rgb = rgb * (1.0 - rim_w[:, :, None]) + rc[None, None, :] * rim_w[:, :, None]

        # Crisp dark anime ink outline around this part
        if ink_px > 0:
            ksz = max(3, int(ink_px * self.ss) * 2 + 1)
            if ksz % 2 == 0:
                ksz += 1
            dil_img = mask_img.filter(ImageFilter.MaxFilter(ksz))
            dm = np.asarray(dil_img, dtype=np.float32) / 255.0
            ink = np.array(hex_rgb(ink_col), dtype=np.float32)
            out_rgb = ink[None, None, :] * (1.0 - m[:, :, None]) + rgb * m[:, :, None]
            out_a = np.clip(dm * (alpha / 255.0), 0.0, 1.0)
        else:
            out_rgb = rgb
            out_a = np.clip(m * (alpha / 255.0), 0.0, 1.0)

        rgba = np.zeros((bh, bw, 4), dtype=np.uint8)
        rgba[:, :, :3] = np.clip(out_rgb, 0, 255).astype(np.uint8)
        rgba[:, :, 3] = np.clip(out_a * 255.0, 0, 255).astype(np.uint8)

        patch = Image.fromarray(rgba, mode="RGBA")
        self.img.alpha_composite(patch, (x0, y0))

    def shade_circle(
        self,
        center: tuple[float, float],
        r: float,
        base_col: str | tuple[int, int, int],
        shadow_col: str | tuple[int, int, int] | None = None,
        hi_col: str | tuple[int, int, int] | None = None,
        rim_col: str | tuple[int, int, int] | None = None,
        ink_col: str | tuple[int, int, int] = "#090d16",
        ink_px: int = 1,
        metallic: float = 0.5,
    ) -> None:
        pts = [
            (
                center[0] + math.cos(a) * r,
                center[1] + math.sin(a) * r,
            )
            for a in [i * math.pi * 2 / 20 for i in range(20)]
        ]
        self.shade_poly(
            pts,
            base_col=base_col,
            shadow_col=shadow_col,
            hi_col=hi_col,
            rim_col=rim_col,
            ink_col=ink_col,
            ink_px=ink_px,
            metallic=metallic,
        )

    def line(
        self,
        pts: Sequence[tuple[float, float]],
        col: str | tuple[int, int, int],
        width: float = 1.4,
        alpha: int = 235,
    ) -> None:
        if len(pts) < 2:
            return
        layer = Image.new("RGBA", (self.W, self.H), (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        rgb = hex_rgb(col)
        d.line(self._s(pts), fill=(rgb[0], rgb[1], rgb[2], alpha), width=max(1, int(round(width * self.ss))))
        self.img.alpha_composite(layer)

    def emissive_poly(
        self,
        pts: Sequence[tuple[float, float]],
        glow_col: str | tuple[int, int, int],
        core_col: str | tuple[int, int, int] = "#ffffff",
        bloom: float = 3.5,
        alpha: int = 245,
        core_ratio: float = 0.52,
    ) -> None:
        """Draws a glowing energy blade/visor/core with soft bloom + hot white center."""
        spts = self._s(pts)
        xs = [p[0] for p in spts]
        ys = [p[1] for p in spts]
        pad = int(bloom * self.ss * 2.5) + 10
        x0 = max(0, int(math.floor(min(xs))) - pad)
        y0 = max(0, int(math.floor(min(ys))) - pad)
        x1 = min(self.W, int(math.ceil(max(xs))) + pad)
        y1 = min(self.H, int(math.ceil(max(ys))) + pad)
        bw, bh = x1 - x0, y1 - y0
        if bw <= 2 or bh <= 2:
            return

        lpts = [(x - x0, y - y0) for x, y in spts]
        gc = hex_rgb(glow_col)
        cc = hex_rgb(core_col)

        # Soft outer bloom into self.glow
        g_patch = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
        gd = ImageDraw.Draw(g_patch)
        gd.polygon(lpts, fill=(gc[0], gc[1], gc[2], min(255, int(alpha * 0.85))))
        g_patch = g_patch.filter(ImageFilter.GaussianBlur(radius=max(1.2, bloom * self.ss)))
        self.glow.alpha_composite(g_patch, (x0, y0))

        # Crisp colored body + hot white inner core onto main image
        c_patch = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
        cd = ImageDraw.Draw(c_patch)
        cd.polygon(lpts, fill=(gc[0], gc[1], gc[2], alpha))
        if core_ratio > 0.05:
            cx = sum(p[0] for p in lpts) / len(lpts)
            cy = sum(p[1] for p in lpts) / len(lpts)
            ipts = [(cx + (p[0] - cx) * core_ratio, cy + (p[1] - cy) * core_ratio) for p in lpts]
            cd.polygon(ipts, fill=(cc[0], cc[1], cc[2], min(255, int(alpha * 0.95))))
        self.img.alpha_composite(c_patch, (x0, y0))

    def emissive_arc(
        self,
        center: tuple[float, float],
        r_outer: float,
        r_inner: float,
        ang_start_deg: float,
        ang_end_deg: float,
        glow_col: str | tuple[int, int, int],
        core_col: str | tuple[int, int, int] = "#ffffff",
        alpha: int = 215,
    ) -> None:
        """Draws a crescent weapon slash smear arc."""
        steps = 22
        outer: list[tuple[float, float]] = []
        inner: list[tuple[float, float]] = []
        for i in range(steps + 1):
            t = i / steps
            a = math.radians(ang_start_deg + (ang_end_deg - ang_start_deg) * t)
            taper = math.sin(t * math.pi) ** 0.55
            rmid = (r_outer + r_inner) * 0.5
            half = (r_outer - r_inner) * 0.5 * taper
            outer.append((center[0] + math.cos(a) * (rmid + half), center[1] + math.sin(a) * (rmid + half)))
            inner.append((center[0] + math.cos(a) * (rmid - half), center[1] + math.sin(a) * (rmid - half)))
        pts = outer + list(reversed(inner))
        self.emissive_poly(pts, glow_col=glow_col, core_col=core_col, bloom=2.8, alpha=alpha, core_ratio=0.45)

    def finalize(
        self,
        foot_x: float,
        foot_y: float,
        outer_ink: str = "#060911",
        pad_px: int = 3,
    ) -> tuple[Image.Image, float]:
        """Merges bloom + outer silhouette outline, downsamples 3x -> 1x, crops tight to foot_y, returns (img, ax)."""
        # Add outer silhouette ink pass around whole opaque body before compositing soft glow
        body_a = self.img.getchannel("A")
        hard_mask = body_a.point(lambda v: 255 if v > 90 else 0)
        dil = hard_mask.filter(ImageFilter.MaxFilter(5))
        sil_rgba = Image.new("RGBA", (self.W, self.H), (*hex_rgb(outer_ink), 0))
        sil_rgba.putalpha(dil)

        comp = Image.new("RGBA", (self.W, self.H), (0, 0, 0, 0))
        # Soft glow behind + silhouette + crisp shaded body + subtle top glow
        bg_glow = self.glow.copy()
        comp.alpha_composite(bg_glow)
        comp.alpha_composite(sil_rgba)
        comp.alpha_composite(self.img)

        # Add 35% of glow additively over top so energy blades/visors pop
        g_arr = np.asarray(self.glow, dtype=np.float32)
        c_arr = np.asarray(comp, dtype=np.float32)
        ga = (g_arr[:, :, 3:4] / 255.0) * 0.42
        c_arr[:, :, :3] = np.clip(c_arr[:, :, :3] + g_arr[:, :, :3] * ga, 0, 255)
        c_arr[:, :, 3:4] = np.clip(c_arr[:, :, 3:4] + g_arr[:, :, 3:4] * 0.32, 0, 255)
        comp = Image.fromarray(c_arr.astype(np.uint8), mode="RGBA")

        # Downsample 3x -> 1x with LANCZOS
        out = comp.resize((self.w, self.h), Image.Resampling.LANCZOS)
        arr = np.asarray(out, dtype=np.uint8).copy()
        # Clean faint sub-threshold dust
        arr[arr[:, :, 3] < 10] = 0

        ys, xs = np.where(arr[:, :, 3] >= 12)
        if len(xs) == 0:
            empty = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
            return empty, 0.5

        x0 = max(0, int(xs.min()) - pad_px)
        x1 = min(self.w, int(xs.max()) + 1 + pad_px)
        y0 = max(0, int(ys.min()) - pad_px)
        # Keep bottom anchored smoothly at max(ys.max()+1, round(foot_y)) so airborne/hovering poses keep ground offset!
        bottom_target = max(int(ys.max()) + 1, int(round(foot_y)))
        y1 = min(self.h, bottom_target + 1)

        cropped = Image.fromarray(arr[y0:y1, x0:x1], mode="RGBA")
        cw = max(1, cropped.width)
        ax = max(0.12, min(0.88, (foot_x - x0) / cw))
        return cropped, round(ax, 4)

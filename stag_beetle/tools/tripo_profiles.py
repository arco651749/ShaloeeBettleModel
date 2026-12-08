"""Measure body outlines from the Tripo screenshots (pure Python + Pillow + numpy).

Segments each screenshot by flood-filling the smooth background in from the
image border, removes thin parts (legs, antennae) with a morphological opening
and measures, along the body axis:
  side view  -> top and bottom edge per column
  top view   -> half-width per row
Pixel coordinates are mapped to model centimetres by anchoring the elytral apex
at Y = -3.40 and the front edge of the head at Y = 3.00.

usage: python tools/tripo_profiles.py   (writes reference/tripo_profiles.json)
"""
import json
import os

import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REF = os.path.join(HERE, "reference")
Y_APEX, Y_HEAD = -3.40, 3.00


def background_model(im):
    h, w = im.shape
    yy, xx = np.mgrid[0:h, 0:w]
    X, Yv = xx / w - 0.5, yy / h - 0.5
    band = np.zeros_like(im, bool)
    band[:, :20] = band[:, -20:] = band[:12] = band[-8:] = True
    A = np.stack([np.ones_like(X), X, Yv, X * X, Yv * Yv, X * Yv, X ** 4, Yv ** 4], -1)
    sel = band.copy()
    for _ in range(4):
        coef, *_ = np.linalg.lstsq(A[sel], im[sel], rcond=None)
        sel = band & (np.abs(im - A @ coef) < 8)
    return A @ coef


def body_mask(path, open_px):
    im = np.asarray(Image.open(path).convert("L")).astype(float)
    h, w = im.shape
    yy, xx = np.mgrid[0:h, 0:w]
    X, Yv = xx / w - 0.5, yy / h - 0.5
    band = np.zeros_like(im, bool)
    band[:, :20] = band[:, -20:] = band[:12] = band[-8:] = True
    A = np.stack([np.ones_like(X), X, Yv, X * X, Yv * Yv, X * Yv, X ** 4, Yv ** 4], -1)
    sel = band.copy()
    for _ in range(4):
        coef, *_ = np.linalg.lstsq(A[sel], im[sel], rcond=None)
        bgm = A @ coef
        sel = band & (np.abs(im - bgm) < 8)
    gy, gx = np.gradient(im)
    passable = (np.abs(im - bgm) < 7) & (np.hypot(gx, gy) < 6)
    reach = np.zeros_like(passable)
    reach[0], reach[-1], reach[:, 0], reach[:, -1] = passable[0], passable[-1], passable[:, 0], passable[:, -1]
    while True:
        nb = reach.copy()
        nb[1:] |= reach[:-1]; nb[:-1] |= reach[1:]; nb[:, 1:] |= reach[:, :-1]; nb[:, :-1] |= reach[:, 1:]
        nb &= passable
        if (nb == reach).all():
            break
        reach = nb
    raw = ~reach
    M = Image.fromarray((raw * 255).astype(np.uint8))
    M = M.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.MinFilter(3))
    M = M.filter(ImageFilter.MinFilter(open_px)).filter(ImageFilter.MaxFilter(open_px))
    return raw, np.asarray(M) > 0


def run_containing(row, c):
    if not row[c]:
        return None
    a = c
    while a > 0 and row[a - 1]:
        a -= 1
    b = c
    while b < len(row) - 1 and row[b + 1]:
        b += 1
    return a, b


def side_profiles(path, apex_col, head_col, open_px=15):
    raw, m = body_mask(path, open_px)
    k = (Y_HEAD - Y_APEX) / (head_col - apex_col)
    out = []
    for x in range(apex_col, head_col + 1, 3):
        col = m[:, x]
        r = np.where(col)[0]
        if len(r) == 0:
            continue
        out.append((Y_APEX + (x - apex_col) * k, int(r.min()), int(r.max())))
    return k, out, m


def top_profiles(path, apex_row, head_row, cx, open_px=9, smooth=5):
    """Half-width per row, measured on the left side (the right side has an
    antenna and a tibia overlapping the outline)."""
    raw, m = body_mask(path, open_px)
    im = np.asarray(Image.open(path).convert("L")).astype(float)
    gap = (im >= 70) & (im <= 78)        # background grey between tibia and pronotum
    k = (Y_HEAD - Y_APEX) / (apex_row - head_row)
    rows, hws = [], []
    for r in range(head_row, apex_row + 1):
        run = run_containing(m[r], cx)
        if run is None:
            continue
        a = run[0]
        # a fore tibia lying against the pronotum is separated from it by a
        # 1-3 px gap of background grey with only a tibia's width beyond it
        for x in range(a + 5, a + 23):
            if gap[r, x] and gap[r, x + 1]:
                a = x + 2
                break
        rows.append(r)
        hws.append((cx - a) * k)
    hws = np.array(hws)
    med = np.array([np.median(hws[max(0, i - smooth):i + smooth + 1]) for i in range(len(hws))])
    return k, [(Y_APEX + (apex_row - r) * k, float(h)) for r, h in zip(rows, med)][::3], m


if __name__ == "__main__":
    side_k, side, side_m = side_profiles(os.path.join(REF, "tripo_side.png"), 100, 545)
    top_k, top, top_m = top_profiles(os.path.join(REF, "tripo_top.png"), 595, 148, 250)
    Image.fromarray((side_m * 255).astype(np.uint8)).save(os.path.join(REF, "tripo_side_mask.png"))
    Image.fromarray((top_m * 255).astype(np.uint8)).save(os.path.join(REF, "tripo_top_mask.png"))
    json.dump({"side_k": side_k, "side": side, "top_k": top_k, "top": top},
              open(os.path.join(REF, "tripo_profiles.json"), "w"), indent=0)
    print("side cm/px", side_k, "top cm/px", top_k)

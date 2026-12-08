"""Compare the model's body outline with the Tripo outlines.

Builds the model (stag_beetle.py), measures from the mesh vertices
  side: top / bottom edge per Y,  top: half-width per Y
for the body parts (no legs, antennae, mandibles), and plots them over the
Tripo profiles from reference/tripo_profiles.json (red = Tripo, blue = model).

usage: python tools/compare.py   (needs the bpy module)  -> renders/outline_compare.png
"""
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
sys.argv = [sys.argv[0]]
import stag_beetle  # noqa: E402
import bpy  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

BODY = ("Elytra", "Pronotum", "Head", "Mesothorax", "Ventral", "Eye")


def model_profiles(step=0.05):
    pts = []
    for ob in bpy.data.objects:
        if ob.type == "MESH" and ob.name.split(".")[0] in BODY:
            mw = ob.matrix_world
            v = np.array([(mw @ p.co)[:] for p in ob.data.vertices])
            pts.append(v)
    v = np.concatenate(pts)
    ys = np.arange(-3.6, 3.2, step)
    top, bot, hw = [], [], []
    for y in ys:
        s = v[np.abs(v[:, 1] - y) < step / 2]
        if len(s) == 0:
            top.append(np.nan); bot.append(np.nan); hw.append(np.nan)
            continue
        top.append(s[:, 2].max()); bot.append(s[:, 2].min()); hw.append(np.abs(s[:, 0]).max())
    return ys, np.array(top), np.array(bot), np.array(hw)


def tripo_profiles(model_top_peak):
    d = json.load(open(os.path.join(HERE, "reference", "tripo_profiles.json")))
    k = d["side_k"]
    side = np.array(d["side"], float)
    Y, rt, rb = side[:, 0], side[:, 1], side[:, 2]
    # vertical anchor: the elytral peak (Y < -0.3) matches the model's
    el = Y < -0.3
    z0 = model_top_peak + rt[el].min() * k
    top = np.array(d["top"], float)
    return Y, z0 - rt * k, z0 - rb * k, top[:, 0], top[:, 1]


def plot(path, curves, yr=(-3.7, 3.3), zr=(-0.2, 3.0), title=""):
    W, H, pad = 1400, 420, 30
    img = Image.new("RGB", (W, H), "white")
    dr = ImageDraw.Draw(img)
    fx = lambda y: pad + (y - yr[0]) / (yr[1] - yr[0]) * (W - 2 * pad)
    fz = lambda z: H - pad - (z - zr[0]) / (zr[1] - zr[0]) * (H - 2 * pad)
    for g in np.arange(np.ceil(yr[0]), yr[1], 1.0):
        dr.line([(fx(g), pad), (fx(g), H - pad)], fill=(225, 225, 225))
        dr.text((fx(g) + 2, H - pad + 4), f"{g:.0f}", fill=(120, 120, 120))
    for g in np.arange(np.ceil(zr[0]), zr[1], 0.5):
        dr.line([(pad, fz(g)), (W - pad, fz(g))], fill=(235, 235, 235))
    for ys, zs, col in curves:
        p = [(fx(a), fz(b)) for a, b in zip(ys, zs) if np.isfinite(b)]
        dr.line(p, fill=col, width=3)
    dr.text((pad, 8), title, fill=(0, 0, 0))
    img.save(path)
    return img


if __name__ == "__main__":
    stag_beetle.main()
    ys, mt, mb, mh = model_profiles()
    peak = np.nanmax(mt[ys < -0.3])
    tY, tt, tb, tYw, thw = tripo_profiles(peak)
    out = os.path.join(HERE, "renders")
    a = plot(os.path.join(out, "_side_cmp.png"),
             [(tY, tt, (220, 40, 40)), (tY, tb, (220, 40, 40)), (ys, mt, (40, 80, 220)), (ys, mb, (40, 80, 220))],
             title="SIDE  top/bottom edge (cm)   red = Tripo   blue = model")
    b = plot(os.path.join(out, "_top_cmp.png"),
             [(tYw, thw, (220, 40, 40)), (ys, mh, (40, 80, 220))], zr=(0, 2.8),
             title="TOP  half-width (cm)   red = Tripo   blue = model")
    w = Image.new("RGB", (1400, 840), "white"); w.paste(a, (0, 0)); w.paste(b, (0, 420))
    w.save(os.path.join(out, "outline_compare.png"))
    os.remove(os.path.join(out, "_side_cmp.png")); os.remove(os.path.join(out, "_top_cmp.png"))
    print("  Y    top(T)  top(M)   bot(T)  bot(M)   hw(T)  hw(M)")
    for y in np.arange(-3.3, 3.01, 0.3):
        i = np.argmin(abs(ys - y))
        j = np.argmin(abs(tY - y)); jw = np.argmin(abs(tYw - y))
        print(f"{y:5.1f}  {tt[j]:6.2f}  {mt[i]:6.2f}   {tb[j]:6.2f}  {mb[i]:6.2f}   {thw[jw]:5.2f}  {mh[i]:5.2f}")

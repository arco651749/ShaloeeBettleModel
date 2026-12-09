"""Measure body-shell profiles from the Tripo 3D model (reference/tripo_model.glb).

Run in two stages:

    blender -b -P tools/glb_profiles.py -- sample   # ray-cast height maps -> /tmp/glb_hm.npz
    python tools/glb_profiles.py profiles           # mask body, register, print cm profiles

Stage 1 casts vertical rays through the mesh on a 2.5 mm grid and records the
top/bottom hit heights plus the base-colour texture at each hit. Stage 2 drops
the brown (leg/antenna) texels, keeps the largest grey component (body shell),
registers it to the generator's frame (elytral apex -> y=-3.40 cm, head front
-> y=+3.00 cm, elytra underside at z=0.45 cm) and prints half-width / top /
bottom every 0.1 cm along the body. Those numbers are what the el_*, pr_* and
hd_* control points in stag_beetle.py were read from.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
GLB = os.path.join(HERE, "..", "reference", "tripo_model.glb")
HM = os.environ.get("GLB_HM", "/tmp/glb_hm.npz")
STEP = 0.0025
APEX, HEAD = -0.39, 0.26   # landmarks in GLB units (after flipping to head +Y)


def sample():
    import bpy
    import numpy as np
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=GLB)
    ob = [o for o in bpy.context.scene.objects if o.type == "MESH"][0]
    me = ob.data
    img = None
    for n in me.materials[0].node_tree.nodes:
        if n.type == "BSDF_PRINCIPLED" and n.inputs["Base Color"].links:
            img = n.inputs["Base Color"].links[0].from_node.image
    W, H = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)
    uv = me.uv_layers.active.data
    V = [ob.matrix_world @ v.co for v in me.vertices]
    polys = [tuple(p.vertices) for p in me.polygons]
    loops = [tuple(p.loop_indices) for p in me.polygons]
    tree = BVHTree.FromPolygons(V, polys)
    Vn = np.array([v[:] for v in V])

    def colour(loc, fi):
        vi, li = polys[fi], loops[fi]
        a, b, c = Vn[vi[0]], Vn[vi[1]], Vn[vi[2]]
        v0, v1, v2 = b - a, c - a, np.array(loc[:]) - a
        d00, d01, d11 = v0 @ v0, v0 @ v1, v1 @ v1
        d20, d21 = v2 @ v0, v2 @ v1
        den = d00 * d11 - d01 * d01
        if den == 0:
            return np.full(3, np.nan)
        w1 = (d11 * d20 - d01 * d21) / den
        w2 = (d00 * d21 - d01 * d20) / den
        u = ((1 - w1 - w2) * np.array(uv[li[0]].uv) + w1 * np.array(uv[li[1]].uv)
             + w2 * np.array(uv[li[2]].uv))
        x = int(np.clip(u[0] % 1 * W, 0, W - 1))
        y = int(np.clip(u[1] % 1 * H, 0, H - 1))
        return px[y, x, :3]

    xs = np.arange(-0.36, 0.36 + 1e-9, STEP)
    ys = np.arange(-0.52, 0.52 + 1e-9, STEP)
    top = np.full((len(ys), len(xs)), np.nan)
    bot = top.copy()
    ctop = np.full((len(ys), len(xs), 3), np.nan)
    for j, y in enumerate(ys):
        for i, x in enumerate(xs):
            h = tree.ray_cast(Vector((x, y, 5)), Vector((0, 0, -1)))
            if h[0] is not None:
                top[j, i] = h[0].z
                ctop[j, i] = colour(h[0], h[2])
                bot[j, i] = tree.ray_cast(Vector((x, y, -5)), Vector((0, 0, 1)))[0].z
    np.savez(HM, xs=xs, ys=ys, top=top, bot=bot, ctop=ctop)
    print("wrote", HM)


def profiles():
    import numpy as np
    from scipy import ndimage as ndi

    D = np.load(HM)
    xs, ys, top, bot, c = D["xs"], D["ys"], D["top"], D["bot"], D["ctop"]
    mx, mn = np.nanmax(c, axis=2), np.nanmin(c, axis=2)
    sat = (mx - mn) / np.maximum(mx, 1e-4)
    brown = (c[..., 0] - c[..., 2] > 0.05) & (sat > 0.28)
    m = ndi.binary_opening(np.isfinite(top) & ~brown, iterations=2)
    lab, n = ndi.label(m)
    m = ndi.binary_fill_holes(lab == np.argmax(ndi.sum(m, lab, range(1, n + 1))) + 1)
    # GLB faces -Y: flip so the head points +Y like the generator
    ys, m, top, bot = -ys[::-1], m[::-1], top[::-1], bot[::-1]

    S = 6.40 / (HEAD - APEX)
    DY = -3.40 - APEX * S
    Y = ys * S + DY
    hw = np.full(len(ys), np.nan)
    tp, bt = hw.copy(), hw.copy()
    for j in range(len(ys)):
        r = np.where(m[j])[0]
        if len(r) < 3:
            continue
        hw[j] = (xs[r.max()] - xs[r.min()]) / 2 * S
        tp[j] = np.nanmax(top[j][m[j]])
        sel = m[j] & (np.abs(xs) < 0.6 * hw[j] / S)
        if sel.any():
            bt[j] = np.nanmin(bot[j][sel])
    z0 = np.nanmedian(bt[(Y > -2.5) & (Y < -1.0)]) - 0.45 / S
    tp, bt = (tp - z0) * S, (bt - z0) * S
    hw, tp, bt = (ndi.median_filter(np.nan_to_num(a, nan=0), 3) for a in (hw, tp, bt))
    print("scale %.3f  dy %.3f  z0 %.4f" % (S, DY, z0))
    print("   y     hw    top    bot   (cm)")
    for y in np.arange(-3.4, 3.05, 0.1):
        j = np.argmin(abs(Y - y))
        print("%5.2f  %5.2f  %5.2f  %5.2f" % (y, hw[j], tp[j], bt[j]))


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    {"sample": sample, "profiles": profiles}[args[0] if args else "profiles"]()

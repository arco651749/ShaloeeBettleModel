"""
Realistic stag beetle (Lucanidae, Dorcus-type male) built procedurally in Blender.

Run inside Blender:
    blender --background --python stag_beetle.py -- [--render] [--samples N]
or with the standalone `bpy` module:
    python stag_beetle.py [--render] [--samples N]

Output (next to this script):
    stag_beetle.blend         the model, materials, lights and cameras
    renders/*.png             preview renders (with --render)

Scene units: 1 Blender unit = 1 cm. The beetle is ~8.3 cm long
(mandible tip to elytra apex), facing +Y, standing on the ground at Z = 0.
"""

import math
import os
import sys


import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
TAU = 2.0 * math.pi


# --------------------------------------------------------------------------
# small math helpers
# --------------------------------------------------------------------------
def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def gauss(x, w):
    return np.exp(-(x / w) ** 2)


def profile(ctrl, sigma=0.035):
    """Smooth 1-D profile through (t, value) control points, t in [0, 1]."""
    ts = np.array([c[0] for c in ctrl], float)
    vs = np.array([c[1] for c in ctrl], float)
    grid = np.linspace(-0.25, 1.25, 3001)
    lin = np.interp(grid, ts, vs)
    step = grid[1] - grid[0]
    half = int(4 * sigma / step)
    k = np.exp(-0.5 * (np.arange(-half, half + 1) * step / sigma) ** 2)
    k /= k.sum()
    sm = np.convolve(np.pad(lin, half, mode="edge"), k, mode="valid")
    return lambda t: np.interp(t, grid, sm)


def end_round(t, eps0, eps1):
    """1 in the middle, quarter-circle fall-off to 0 within eps of either end."""
    f = np.ones_like(np.asarray(t, float))
    if eps0 > 0:
        a = np.clip(t / eps0, 0, 1)
        f = f * np.sqrt(np.clip(1 - (1 - a) ** 2, 0, 1))
    if eps1 > 0:
        b = np.clip((1 - t) / eps1, 0, 1)
        f = f * np.sqrt(np.clip(1 - (1 - b) ** 2, 0, 1))
    return f


def cone(s, th, s0, hw, h, tc, aw, p=1.25):
    """Pointed conical protrusion centred at (s0, tc) on a swept surface."""
    ang = np.angle(np.exp(1j * (th - tc)))
    r = np.sqrt(((s - s0) / hw) ** 2 + (ang / aw) ** 2)
    return h * np.clip(1 - r, 0, 1) ** p


def se(theta, n):
    """Superellipse direction (cos, sin) with exponent n (2 = ellipse)."""
    c, s = np.cos(theta), np.sin(theta)
    return np.sign(c) * np.abs(c) ** (2.0 / n), np.sign(s) * np.abs(s) ** (2.0 / n)


def catmull_rom(points, samples_per_seg=40):
    p = [np.array(x, float) for x in points]
    p = [2 * p[0] - p[1]] + p + [2 * p[-1] - p[-2]]
    out = []
    for i in range(1, len(p) - 2):
        p0, p1, p2, p3 = p[i - 1], p[i], p[i + 1], p[i + 2]
        for j in range(samples_per_seg):
            t = j / samples_per_seg
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t +
                              (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
                              (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    out.append(p[-2])
    return np.array(out)


def resample(poly, m):
    seg = np.linalg.norm(np.diff(poly, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    target = np.linspace(0, s[-1], m)
    return np.stack([np.interp(target, s, poly[:, i]) for i in range(3)], 1), s[-1]


def spine_frames(points, m, ref=(0, 0, 1)):
    """Arc-length resampled curve with parallel-transported frames.
    Returns C, T, N, B, length. N = T x B ("right"), B ~ ref ("up")."""
    C, length = resample(catmull_rom(points), m)
    T = np.gradient(C, axis=0)
    T /= np.linalg.norm(T, axis=1)[:, None]
    ref = np.array(ref, float)
    if abs(np.dot(ref, T[0])) > 0.95:
        ref = np.array([0.0, 1.0, 0.0]) if abs(T[0][1]) < 0.9 else np.array([1.0, 0, 0])
    B = np.zeros_like(C)
    b = ref - np.dot(ref, T[0]) * T[0]
    B[0] = b / np.linalg.norm(b)
    for i in range(1, m):
        b = B[i - 1] - np.dot(B[i - 1], T[i]) * T[i]
        B[i] = b / np.linalg.norm(b)
    N = np.cross(T, B)
    return C, T, N, B, length


# --------------------------------------------------------------------------
# mesh building
# --------------------------------------------------------------------------
class Part:
    """Accumulates mesh pieces (vertices, faces, material) for one object."""

    def __init__(self, name):
        self.name = name
        self.verts, self.faces, self.mats = [], [], []
        self.nv = 0

    def add(self, verts, faces, mat):
        verts = np.asarray(verts, float)
        self.verts.append(verts)
        self.faces.extend([[i + self.nv for i in f] for f in faces])
        self.mats.extend([mat] * len(faces))
        self.nv += len(verts)


def loft(part, mat, C, T, N, B, section, K=48, cap0=True, cap1=True,
         tip0=0.0, tip1=0.0):
    """Sweep a closed section along a spine.
    section(t, theta) -> (u, v, w): offsets along N, B, T for ring at t."""
    M = len(C)
    theta = np.linspace(0, TAU, K, endpoint=False)
    ts = np.linspace(0, 1, M)
    rings = []
    for i in range(M):
        u, v, w = section(ts[i], theta)
        w = np.broadcast_to(w, theta.shape)
        rings.append(C[i] + u[:, None] * N[i] + v[:, None] * B[i] + w[:, None] * T[i])
    verts = np.concatenate(rings)
    faces = []
    idx = np.arange(K)
    for i in range(M - 1):
        a = i * K + idx
        b = i * K + (idx + 1) % K
        faces.extend(np.stack([a, b, b + K, a + K], 1).tolist())
    extra = []
    if cap0:
        p = rings[0].mean(0) - T[0] * tip0
        extra.append(p)
        pi = len(verts) + len(extra) - 1
        faces.extend([[pi, (k + 1) % K, k] for k in range(K)])
    if cap1:
        p = rings[-1].mean(0) + T[-1] * tip1
        extra.append(p)
        pi = len(verts) + len(extra) - 1
        base = (M - 1) * K
        faces.extend([[pi, base + k, base + (k + 1) % K] for k in range(K)])
    if extra:
        verts = np.concatenate([verts, np.array(extra)])
    part.add(verts, faces, mat)


def body_loft(part, mat, y0, y1, M, K, section, cap0=True, cap1=True):
    """Loft along the world Y axis. section(t, theta) -> (x, z, dy)."""
    ys = np.linspace(y0, y1, M)
    C = np.stack([np.zeros(M), ys, np.zeros(M)], 1)
    T = np.tile([0.0, 1.0, 0.0], (M, 1))
    N = np.tile([1.0, 0.0, 0.0], (M, 1))
    B = np.tile([0.0, 0.0, 1.0], (M, 1))
    loft(part, mat, C, T, N, B, section, K=K, cap0=cap0, cap1=cap1)


def tube(part, mat, points, radius, K=32, M=None, flat=1.0, ref=(0, 0, 1),
         bumps=None, tip0=0.0, tip1=0.0, cap0=True, cap1=True):
    """Tapered tube along a curve. radius(s) -> r. flat scales the B axis.
    bumps: list of (s0, half_width, height, theta_center, ang_width)."""
    pts = np.array(points, float)
    approx = np.sum(np.linalg.norm(np.diff(pts, axis=0), axis=1))
    if M is None:
        M = max(8, int(approx / 0.012))
    C, T, N, B, length = spine_frames(points, M, ref)

    def sec(s, th):
        r = radius(s)
        u = r * np.cos(th)
        v = r * flat * np.sin(th)
        if bumps:
            d = np.zeros_like(th)
            for s0, hw, h, tc, aw in bumps:
                d += cone(s, th, s0, hw, h, tc, aw)
            u = u + d * np.cos(th)
            v = v + d * np.sin(th)
        return u, v, 0.0

    loft(part, mat, C, T, N, B, sec, K=K, tip0=tip0, tip1=tip1, cap0=cap0, cap1=cap1)
    return C, T, N, B


def ellipsoid(part, mat, center, radii, axis=(0, 0, 1), up=(0, 0, 1), K=32, M=20):
    """Ellipsoid with radii (along axis, along 'right', along 'up')."""
    axis = Vector(axis).normalized()
    up = Vector(up)
    if abs(axis.dot(up.normalized())) > 0.95:
        up = Vector((1, 0, 0)) if abs(axis.x) < 0.9 else Vector((0, 1, 0))
    right = axis.cross(up).normalized()
    up2 = right.cross(axis).normalized()
    a, b, c = radii
    ts = np.linspace(0, 1, M)
    th = np.linspace(0, TAU, K, endpoint=False)
    rings = []
    for t in ts[1:-1]:
        z = (2 * t - 1)
        r = math.sqrt(max(0.0, 1 - z * z))
        pts = []
        for x in th:
            p = (Vector(center) + axis * (a * z) + right * (b * r * math.cos(x))
                 + up2 * (c * r * math.sin(x)))
            pts.append(p[:])
        rings.append(pts)
    verts = [p for ring in rings for p in ring]
    faces = []
    R = len(rings)
    for i in range(R - 1):
        for k in range(K):
            faces.append([i * K + k, i * K + (k + 1) % K, (i + 1) * K + (k + 1) % K,
                          (i + 1) * K + k])
    s0 = len(verts)
    verts.append((Vector(center) - axis * a)[:])
    verts.append((Vector(center) + axis * a)[:])
    faces.extend([[s0, (k + 1) % K, k] for k in range(K)])
    base = (R - 1) * K
    faces.extend([[s0 + 1, base + k, base + (k + 1) % K] for k in range(K)])
    part.add(verts, faces, mat)


MATERIALS = {}
# Leg pose: "standing", or "mold" (all six legs laid flat on the ground, for
# making a mould). Each pose is saved to its own file; see POSE_FILES and main().
POSE_LIFT = {"standing": 0.40, "mold": -0.07}   # body height: feet / flat legs on Z = 0 (cm)
POSE_FILES = {"standing": "stag_beetle.blend", "mold": "stag_beetle_mold.blend"}
LEG_POSE = "mold"
LIFT = POSE_LIFT[LEG_POSE]


def set_pose(pose):
    global LEG_POSE, LIFT
    LEG_POSE, LIFT = pose, POSE_LIFT[pose]
COLLECTION = None
ROOT = None


def build_object(part, mirror=False, suffix=""):
    """Create a Blender object from a Part (optionally its X mirror too)."""
    objs = []
    verts = np.concatenate(part.verts)
    variants = [(verts, part.faces, suffix)]
    if mirror:
        mv = verts * np.array([-1.0, 1.0, 1.0])
        mf = [list(reversed(f)) for f in part.faces]
        variants = [(verts, part.faces, ".R"), (mv, mf, ".L")]
    for vv, ff, suf in variants:
        name = part.name + suf
        me = bpy.data.meshes.new(name)
        me.from_pydata(vv.tolist(), [], ff)
        mat_names = list(dict.fromkeys(part.mats))
        for mn in mat_names:
            me.materials.append(MATERIALS[mn])
        idx = [mat_names.index(m) for m in part.mats]
        me.polygons.foreach_set("material_index", idx)
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        me.shade_smooth()
        ob = bpy.data.objects.new(name, me)
        if not part.name.startswith("Leg"):
            ob.location.z = LIFT
        COLLECTION.objects.link(ob)
        ob.parent = ROOT
        objs.append(ob)
    return objs


# --------------------------------------------------------------------------
# materials
# --------------------------------------------------------------------------
def principled_material(name, base, rough, coat=0.0, coat_rough=0.05,
                        bump_scale=300.0, bump_strength=0.08, pits=0.0,
                        pit_scale=60.0, striae=0.0, sheen=0.0, tint=None,
                        tint_amount=0.0, facets=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nodes, links = nt.nodes, nt.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    out.location = (900, 0)
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (600, 0)
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["IOR"].default_value = 1.56            # chitin
    if coat > 0:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = coat_rough
        bsdf.inputs["Coat IOR"].default_value = 1.55
    if sheen > 0:
        bsdf.inputs["Sheen Weight"].default_value = sheen
        bsdf.inputs["Sheen Roughness"].default_value = 0.4

    tc = nodes.new("ShaderNodeTexCoord")
    tc.location = (-900, 0)

    # colour: subtle mottling between base and tint
    noise_c = nodes.new("ShaderNodeTexNoise")
    noise_c.location = (-600, 300)
    noise_c.inputs["Scale"].default_value = 6.0
    noise_c.inputs["Detail"].default_value = 4.0
    links.new(tc.outputs["Object"], noise_c.inputs["Vector"])
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.location = (300, 300)
    mix.inputs["A"].default_value = (*base, 1)
    mix.inputs["B"].default_value = (*(tint or base), 1)
    ramp = nodes.new("ShaderNodeMapRange")
    ramp.location = (0, 300)
    ramp.inputs["From Min"].default_value = 0.35
    ramp.inputs["From Max"].default_value = 0.75
    ramp.inputs["To Max"].default_value = tint_amount
    links.new(noise_c.outputs["Fac"], ramp.inputs["Value"])
    links.new(ramp.outputs["Result"], mix.inputs["Factor"])
    links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])

    # height: fine micro-noise + punctures + striae + facets
    height_nodes = []
    noise = nodes.new("ShaderNodeTexNoise")
    noise.location = (-600, 0)
    noise.inputs["Scale"].default_value = bump_scale
    noise.inputs["Detail"].default_value = 2.0
    links.new(tc.outputs["Object"], noise.inputs["Vector"])
    height_nodes.append((noise.outputs["Fac"], 1.0))
    if pits > 0:
        vor = nodes.new("ShaderNodeTexVoronoi")
        vor.location = (-600, -250)
        vor.feature = "F1"
        vor.inputs["Scale"].default_value = pit_scale
        vor.inputs["Randomness"].default_value = 1.0
        links.new(tc.outputs["Object"], vor.inputs["Vector"])
        mr = nodes.new("ShaderNodeMapRange")
        mr.location = (-350, -250)
        mr.inputs["From Min"].default_value = 0.0
        mr.inputs["From Max"].default_value = 0.22
        links.new(vor.outputs["Distance"], mr.inputs["Value"])
        height_nodes.append((mr.outputs["Result"], pits))
    if striae > 0:
        wave = nodes.new("ShaderNodeTexWave")
        wave.location = (-600, -500)
        wave.wave_type = "BANDS"
        wave.bands_direction = "X"
        wave.inputs["Scale"].default_value = 0.9
        wave.inputs["Distortion"].default_value = 0.6
        wave.inputs["Detail"].default_value = 1.0
        links.new(tc.outputs["Object"], wave.inputs["Vector"])
        height_nodes.append((wave.outputs["Fac"], striae))
    if facets > 0:
        vor2 = nodes.new("ShaderNodeTexVoronoi")
        vor2.location = (-600, -750)
        vor2.feature = "DISTANCE_TO_EDGE"
        vor2.inputs["Scale"].default_value = 260.0
        links.new(tc.outputs["Object"], vor2.inputs["Vector"])
        height_nodes.append((vor2.outputs["Distance"], facets))

    acc = None
    y = -100
    for sock, w in height_nodes:
        m = nodes.new("ShaderNodeMath")
        m.operation = "MULTIPLY"
        m.location = (-100, y)
        y -= 160
        links.new(sock, m.inputs[0])
        m.inputs[1].default_value = w
        if acc is None:
            acc = m.outputs[0]
        else:
            a = nodes.new("ShaderNodeMath")
            a.operation = "ADD"
            a.location = (100, y)
            links.new(acc, a.inputs[0])
            links.new(m.outputs[0], a.inputs[1])
            acc = a.outputs[0]
    bump = nodes.new("ShaderNodeBump")
    bump.location = (350, -150)
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.002
    links.new(acc, bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    if coat > 0:
        # the coat stays mostly smooth: only a hint of the micro relief
        bump2 = nodes.new("ShaderNodeBump")
        bump2.location = (350, -350)
        bump2.inputs["Strength"].default_value = bump_strength * 0.25
        bump2.inputs["Distance"].default_value = 0.002
        links.new(acc, bump2.inputs["Height"])
        links.new(bump2.outputs["Normal"], bsdf.inputs["Coat Normal"])
    MATERIALS[name] = mat
    return mat


def make_materials():
    principled_material("Chitin_Elytra", (0.010, 0.008, 0.007), 0.42, coat=0.6,
                        coat_rough=0.09, bump_scale=420, bump_strength=0.08,
                        striae=0.25, pits=0.15, pit_scale=90,
                        tint=(0.030, 0.016, 0.009), tint_amount=0.6)
    principled_material("Chitin_Pronotum", (0.011, 0.009, 0.008), 0.48, coat=0.45,
                        coat_rough=0.12, bump_scale=380, bump_strength=0.16,
                        pits=0.6, pit_scale=70,
                        tint=(0.028, 0.017, 0.010), tint_amount=0.5)
    principled_material("Chitin_Head", (0.010, 0.008, 0.007), 0.62, coat=0.12,
                        coat_rough=0.25, bump_scale=300, bump_strength=0.35,
                        pits=1.0, pit_scale=55,
                        tint=(0.030, 0.016, 0.010), tint_amount=0.5)
    principled_material("Chitin_Mandible", (0.011, 0.008, 0.007), 0.32, coat=0.6,
                        coat_rough=0.06, bump_scale=350, bump_strength=0.12,
                        pits=0.35, pit_scale=80,
                        tint=(0.028, 0.014, 0.009), tint_amount=0.7)
    principled_material("Chitin_Leg", (0.016, 0.009, 0.007), 0.33, coat=0.5,
                        coat_rough=0.08, bump_scale=300, bump_strength=0.12,
                        pits=0.4, pit_scale=90,
                        tint=(0.055, 0.022, 0.012), tint_amount=0.7)
    principled_material("Chitin_Tarsus", (0.040, 0.016, 0.009), 0.38, coat=0.3,
                        coat_rough=0.1, bump_scale=300, bump_strength=0.1,
                        tint=(0.10, 0.040, 0.018), tint_amount=0.6)
    principled_material("Chitin_Ventral", (0.012, 0.009, 0.008), 0.45, coat=0.3,
                        coat_rough=0.15, bump_scale=250, bump_strength=0.2,
                        pits=0.8, pit_scale=60,
                        tint=(0.035, 0.018, 0.010), tint_amount=0.5)
    principled_material("Eye", (0.012, 0.010, 0.010), 0.15, coat=1.0,
                        coat_rough=0.02, bump_scale=600, bump_strength=0.3,
                        facets=1.0, tint=(0.06, 0.03, 0.02), tint_amount=0.5)
    principled_material("Antenna_Club", (0.045, 0.026, 0.016), 0.75, sheen=0.8,
                        bump_scale=500, bump_strength=0.35,
                        tint=(0.09, 0.05, 0.025), tint_amount=0.6)
    principled_material("Setae_Orange", (0.16, 0.07, 0.025), 0.85, sheen=1.0,
                        bump_scale=900, bump_strength=0.6,
                        tint=(0.45, 0.22, 0.06), tint_amount=0.7)
    principled_material("Joint_Membrane", (0.05, 0.02, 0.012), 0.55,
                        bump_scale=200, bump_strength=0.1)

    # studio backdrop
    bg = bpy.data.materials.new("Backdrop")
    bg.use_nodes = True
    b = bg.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (0.55, 0.55, 0.54, 1)
    b.inputs["Roughness"].default_value = 0.65
    MATERIALS["Backdrop"] = bg


# --------------------------------------------------------------------------
# anatomy
# --------------------------------------------------------------------------
# Proportions -------------------------------------------------------------------
# Measured from the dorsal specimen photo (k = 0.0143 cm per pixel, Y = 0 at the
# hind edge of the pronotum):
#   mandibles 1.8 | head 1.5 | pronotum 1.43 | elytra 3.43   (cm, along Y)
#   head front angles 1.87, pronotum 1.75, elytra 1.42      (half-widths)
# Side silhouette (lateral photo): three convex masses - elytra+abdomen spindle,
# a pinched waist, a bulging prothorax - and the head carried highest of all.

# Elytra ---------------------------------------------------------------------
EL_Y0, EL_Y1 = -3.40, 0.00
# all body profiles below are measured from the Tripo 3D model (reference/tripo_model.glb)
# with tools/glb_profiles.py: elytral apex at Y = -3.40, front of the head at Y = 3.00
el_top = profile([(0.0, 0.95), (0.029, 1.22), (0.059, 1.37), (0.118, 1.57), (0.176, 1.72),
                  (0.235, 1.85), (0.294, 1.97), (0.353, 2.06), (0.412, 2.14),
                  (0.529, 2.28), (0.647, 2.40), (0.735, 2.43), (0.824, 2.42),
                  (0.882, 2.35), (0.941, 2.29), (0.97, 2.23), (1.0, 2.15)], sigma=0.02)
el_bot = profile([(0.0, 0.95), (0.029, 0.82), (0.059, 0.76), (0.118, 0.68), (0.176, 0.64),
                  (0.26, 0.62), (0.4, 0.62), (0.7, 0.62), (0.9, 0.60), (1.0, 0.62)], sigma=0.02)


el_hw = profile([(0.0, 0.00), (0.029, 0.35), (0.059, 0.53), (0.118, 0.75), (0.176, 0.91),
                 (0.235, 1.03), (0.294, 1.14), (0.353, 1.20), (0.412, 1.25), (0.529, 1.33),
                 (0.647, 1.40), (0.735, 1.45), (0.824, 1.47), (0.882, 1.42), (0.941, 1.41),
                 (0.97, 1.36), (1.0, 1.30)], sigma=0.02)


def el_halfwidth(t):
    return el_hw(t) * end_round(t, 0, 0.03)


def el_surface_top(t):
    """Height of the elytral surface on the midline (for the scutellum)."""
    H = el_top(t) - el_bot(t)
    g = end_round(t, 0.035, 0.03)
    return el_bot(t) + 0.32 * H + 0.68 * H * g


def elytra():
    part = Part("Elytra")

    def sec(t, th):
        hw = el_halfwidth(t)
        g = end_round(t, 0.035, 0.03)
        bot, top = el_bot(t), el_top(t)
        H = top - bot
        zc = bot + 0.32 * H
        ht, hb = 0.68 * H * g, 0.32 * H * g
        c1, s1 = se(th, 2.1)
        c2, s2 = se(th, 2.0)
        upper = np.sin(th) >= 0
        x = np.where(upper, c1, c2) * hw
        z = zc + np.where(upper, s1 * ht, s2 * hb)
        # sutural groove with slightly raised margins, fading at the apex
        fade = smoothstep(0.02, 0.12, t)
        rel = x / np.maximum(hw, 1e-4)
        groove = (-0.028 * gauss(x, 0.03) + 0.010 * gauss(np.abs(x) - 0.075, 0.04))
        z = z + np.where(upper, groove * fade * (1 - rel ** 2), 0)
        # lateral margin: marginal gutter above, raised flange, epipleuron tucked in below
        dr = np.angle(np.exp(1j * th))                    # right side: 0 at the equator
        dl = -np.angle(np.exp(1j * (th - math.pi)))       # left side, + = upward
        d = np.where(np.cos(th) >= 0, dr, dl)
        flange = (0.100 * gauss(d + 0.04, 0.080)          # rim
                  - 0.050 * gauss(d - 0.22, 0.080)        # gutter above it
                  - 0.060 * smoothstep(-0.12, -0.45, d))  # epipleuron tucked under
        x = x + np.sign(x) * flange * g
        z = z - 0.03 * gauss(d + 0.04, 0.075) * g         # rim sits a little low
        # humeral callus (shoulder bump)
        hum = 0.035 * gauss(t - 0.92, 0.05) * gauss(np.abs(rel) - 0.8, 0.12)
        z = z + np.where(upper, hum, 0)
        return x, z, 0.0

    body_loft(part, "Chitin_Elytra", EL_Y0, EL_Y1, 220, 400, sec)
    build_object(part)


# Abdomen + thorax underside (the convex belly line of the side view) -----------
ab_bot = profile([(0.0, 0.75), (0.1, 0.64), (0.3, 0.58), (0.5, 0.47), (0.6, 0.44),
                  (0.8, 0.43), (0.95, 0.45), (1.0, 0.48)], sigma=0.03)
st_bot = profile([(0.0, 0.72), (0.2, 0.62), (0.45, 0.66), (0.62, 0.52), (0.8, 0.50),
                  (0.93, 0.58), (1.0, 0.72)])


def ventral():
    part = Part("Ventral")

    def sec_abd(t, th):
        te = 0.42
        ell = np.sqrt(np.clip(1 - ((te - t) / te) ** 2, 0, 1))
        hw = 1.12 * np.where(t < te, ell, 1.0) * end_round(t, 0, 0.06)
        g = end_round(t, 0.06, 0.06)
        bot = ab_bot(t)
        top = 0.98
        c, s = se(th, 3.4)
        zc = bot + 0.55 * (top - bot)
        z = zc + s * np.where(s < 0, 0.55, 0.45) * (top - bot) * g
        # sternite sutures (5 visible ventrites)
        groove = 0.0
        for tg in (0.25, 0.42, 0.57, 0.71, 0.84):
            groove = groove + 0.018 * gauss(t - tg, 0.008)
        z = z + np.where(s < 0, groove * (1 - np.abs(c) ** 4), 0)
        return c * hw, z, 0.0

    body_loft(part, "Chitin_Ventral", -3.15, -0.35, 150, 96, sec_abd)

    # meso/metasternum + prosternum: deep underneath the waist and pronotum
    def sec_st(t, th):
        hw = (0.70 + 0.32 * gauss(t - 0.35, 0.3)) * end_round(t, 0.06, 0.08)
        g = end_round(t, 0.06, 0.08)
        bot = st_bot(t)
        top = 1.05
        c, s = se(th, 2.3)
        zc = bot + 0.5 * (top - bot)
        z = zc + s * 0.5 * (top - bot) * g
        return c * hw, z, 0.0

    body_loft(part, "Chitin_Ventral", -1.6, 1.55, 110, 96, sec_st)
    build_object(part)


# Waist (mesothorax) + scutellum ------------------------------------------------
def mesothorax():
    part = Part("Mesothorax")

    def sec(t, th):
        g = end_round(t, 0.2, 0.2)
        hw = 1.30 * g
        c, s = se(th, 2.4)
        return c * hw, 1.25 + s * 0.55 * g, 0.0

    body_loft(part, "Chitin_Ventral", -0.30, 0.40, 40, 64, sec)

    # scutellum: small rounded triangle sitting on the elytral base
    def sec2(t, th):
        hw = 0.20 * np.sqrt(np.clip(t, 0, 1)) * end_round(t, 0.0, 0.25)
        y = EL_Y1 - 0.02 - 0.34 * (1 - t)
        tt = (y - EL_Y0) / (EL_Y1 - EL_Y0)
        base = el_surface_top(tt) - 0.035
        c, s = se(th, 2.5)
        return c * hw, base + np.maximum(s, -0.2) * 0.045, 0.0

    body_loft(part, "Chitin_Elytra", EL_Y1 - 0.36, EL_Y1 - 0.02, 30, 48, sec2)
    build_object(part)


# Pronotum ---------------------------------------------------------------------
PR_Y0, PR_Y1 = -0.15, 1.90
pr_hw = profile([(0.0, 1.30), (0.073, 1.40), (0.122, 1.61), (0.171, 1.72), (0.22, 1.80),
                 (0.268, 1.84), (0.317, 1.99), (0.366, 2.04), (0.415, 2.04), (0.463, 2.02),
                 (0.56, 2.01), (0.66, 1.98), (0.76, 1.94), (0.805, 1.93), (0.854, 1.87),
                 (0.93, 1.82), (1.0, 1.78)], sigma=0.02)
# widths, top and bottom edges measured from the Tripo 3D model (see the elytra)
pr_top = profile([(0.0, 2.05), (0.05, 2.25), (0.073, 2.32), (0.122, 2.40), (0.171, 2.44),
                  (0.22, 2.51), (0.268, 2.57), (0.317, 2.63), (0.366, 2.67), (0.415, 2.71),
                  (0.49, 2.72), (0.56, 2.70), (0.66, 2.67), (0.76, 2.63), (0.85, 2.58),
                  (0.93, 2.53), (1.0, 2.50)], sigma=0.025)
pr_bot = profile([(0.0, 0.55), (0.1, 0.48), (0.3, 0.46), (0.4, 0.40), (0.47, 0.38),
                  (0.53, 0.42), (0.6, 0.55), (0.8, 0.58), (1.0, 0.60)], sigma=0.025)


def pronotum():
    part = Part("Pronotum")

    def sec(t, th):
        hw = pr_hw(t) * end_round(t, 0.01, 0.02)
        g = end_round(t, 0.03, 0.03)
        top, bot = pr_top(t), pr_bot(t)
        H = top - bot
        zc = bot + 0.24 * H
        upper = np.sin(th) >= 0
        c1, s1 = se(th, 2.35)
        c2, s2 = se(th, 2.0)
        x = np.where(upper, c1, c2) * hw
        z = zc + np.where(upper, s1 * 0.76 * H * g, s2 * 0.24 * H * g)
        rel = x / np.maximum(hw, 1e-4)
        arel = np.abs(rel)
        # raised lateral rim + marginal furrow
        rim = 0.025 * gauss(arel - 0.955, 0.025) - 0.018 * gauss(arel - 0.9, 0.03)
        z = z + np.where(upper, rim, 0)
        # faint median line and paired disc impressions
        z = z + np.where(upper, -0.010 * gauss(x, 0.04) * smoothstep(0.1, 0.4, t), 0)
        z = z + np.where(upper, -0.02 * gauss(arel * hw - 0.8, 0.25) * gauss(t - 0.45, 0.15), 0)
        # shallow anterior emargination (head sits in it), slightly lobed base
        front = smoothstep(0.75, 1.0, t)
        rear = 1 - smoothstep(0.0, 0.3, t)
        dy = -0.14 * front * np.clip(1 - arel ** 2.4, 0, 1)
        dy = dy - 0.05 * rear * np.clip(1 - arel ** 2, 0, 1)
        return x, z, dy

    body_loft(part, "Chitin_Pronotum", PR_Y0, PR_Y1, 160, 320, sec)
    build_object(part)


# Head -------------------------------------------------------------------------
HD_Y0, HD_Y1 = 1.55, 3.00
SEAM_DEPTH, SEAM_WIDTH = 0.06, 0.020   # head/pronotum panel line (cm)
EYE_T, EYE_SIZE = 0.68, (0.30, 0.27, 0.27)   # eye position along the head, semi-axes (cm)
hd_hw = profile([(0.0, 1.78), (0.17, 1.72), (0.24, 1.72), (0.31, 1.78), (0.38, 1.80),
                 (0.45, 1.80), (0.52, 1.77), (0.59, 1.75), (0.66, 1.70), (0.72, 1.72),
                 (0.79, 1.72), (0.86, 1.74), (0.93, 1.67), (1.0, 1.55)], sigma=0.02)
hd_top = profile([(0.0, 2.45), (0.17, 2.42), (0.24, 2.40), (0.31, 2.38), (0.38, 2.35),
                  (0.45, 2.29), (0.52, 2.21), (0.59, 2.14), (0.66, 2.10), (0.72, 2.07),
                  (0.79, 2.02), (0.86, 1.88), (0.93, 1.74), (1.0, 1.62)], sigma=0.02)
hd_bot = profile([(0.0, 0.58), (0.17, 0.61), (0.3, 0.66), (0.4, 0.66), (0.59, 0.62),
                  (0.79, 0.57), (0.93, 0.53), (1.0, 0.55)], sigma=0.025)


def head():
    part = Part("Head")

    def sec(t, th):
        hw = hd_hw(t) * end_round(t, 0.0, 0.035)
        g = end_round(t, 0.0, 0.012)
        top, bot = hd_top(t), hd_bot(t)
        H = top - bot
        zc = bot + 0.35 * H
        upper = np.sin(th) >= 0
        c1, s1 = se(th, 2.4)
        c2, s2 = se(th, 2.4)
        x = np.where(upper, c1, c2) * hw
        z = zc + np.where(upper, s1 * 0.65 * H * g, s2 * 0.35 * H * g)
        rel = x / np.maximum(hw, 1e-4)
        arel = np.abs(rel)
        # smooth, sculptural top: only a faint frontal hollow and anterior lip
        frons = -0.03 * gauss(x, 0.7) * smoothstep(0.55, 0.75, t) * (1 - smoothstep(0.85, 0.97, t))
        lip = 0.03 * gauss(t - 0.92, 0.03) * gauss(x, 1.0)
        z = z + np.where(upper, frons + lip, 0)
        # eye socket on the side of the head under an overhanging brow (canthus)
        zE = bot + 0.42 * H                                # eye centre height (see eyes())
        side = smoothstep(0.80, 0.97, arel)
        socket = -0.10 * gauss(t - EYE_T, 0.10) * gauss(z - zE, 0.24) * side
        brow = 0.11 * gauss(t - EYE_T - 0.02, 0.12) * gauss(z - zE - 0.36, 0.09) * side
        x = x + np.sign(x) * (socket + brow)
        # panel line (V-groove) along the curved front edge of the pronotum,
        # all the way round the head
        y_abs = HD_Y0 + t * (HD_Y1 - HD_Y0)
        y_edge = PR_Y1 - 0.14 * np.clip(1 - np.clip(arel * hw / float(pr_hw(1.0)), 0, 1) ** 2.4, 0, 1)
        groove = SEAM_DEPTH * np.exp(-0.5 * ((y_abs - y_edge - 0.012) / SEAM_WIDTH) ** 2)
        r = np.maximum(np.hypot(x, z - zc), 1e-4)
        x = x - groove * x / r
        z = z - groove * (z - zc) / r
        frontc = smoothstep(0.8, 1.0, t)
        dy = -0.06 * smoothstep(0.85, 1.0, t) * gauss(x, 0.18)    # median notch
        dy = dy - 0.08 * frontc * np.clip(1 - arel ** 6, 0, 1)     # projecting front angles
        return x, z, dy

    body_loft(part, "Chitin_Head", HD_Y0, HD_Y1, 300, 300, sec, cap0=True)

    # labrum: plate between the mandible bases with three small points
    def sec2(t, th):
        hw = 0.42 * end_round(t, 0.0, 0.2)
        c, s = se(th, 2.6)
        x = c * hw
        pts = 0.16 * gauss(x, 0.07) + 0.10 * gauss(np.abs(x) - 0.27, 0.06)
        dy = pts * smoothstep(0.6, 1.0, t)
        return x, 0.88 + s * 0.07 * end_round(t, 0.0, 0.3), dy

    body_loft(part, "Chitin_Head", 2.83, 3.19, 30, 96, sec2)

    # mentum (chin plate) underneath
    def sec3(t, th):
        hw = 0.5 * end_round(t, 0.2, 0.3)
        c, s = se(th, 2.8)
        return c * hw, 0.68 + s * 0.07, 0.0

    body_loft(part, "Chitin_Ventral", 2.26, 2.96, 24, 48, sec3)
    build_object(part)


# Mandibles --------------------------------------------------------------------
def mandible():
    part = Part("Mandible")
    # large, broad mandibles: sweep outward, then hook inward; tips dip slightly
    pts = [(0.78, 2.70, 0.94), (1.25, 3.30, 0.92), (1.68, 4.05, 0.86),
           (1.86, 4.85, 0.78), (1.74, 5.55, 0.70), (1.40, 6.00, 0.64),
           (1.02, 6.18, 0.62)]
    M = 340
    C, T, N, B, L = spine_frames(pts, M, ref=(0, 0, 1))
    inner = math.pi            # -N points toward the midline (right mandible)
    teeth = [  # (s, half-width in s, height, angle offset towards dorsal, ang width)
        (0.12, 0.065, 0.16, 0.20, 0.8),    # basal molar
        (0.38, 0.070, 0.58, 0.80, 0.75),   # large tooth, pointing up and inward
        (0.56, 0.026, 0.15, 0.05, 0.45),
        (0.65, 0.024, 0.14, 0.05, 0.45),
        (0.74, 0.022, 0.12, 0.05, 0.45),
        (0.83, 0.020, 0.09, 0.03, 0.45),
        (0.95, 0.035, 0.16, 1.35, 0.55),   # dorsal prong of the forked tip
    ]

    def sec(s, th):
        a = 0.56 * (1 - s) ** 0.50 + 0.03
        b = 0.30 * (1 - s) ** 0.55 + 0.022
        c, sn = np.cos(th), np.sin(th)
        # blade: thinner toward the inner cutting edge
        blade = 1 - 0.45 * np.clip(-c, 0, 1) ** 1.5
        u = a * c
        v = b * sn * blade
        # dorsal carina
        v = v + 0.035 * (1 - s) * gauss(c, 0.35) * (sn > 0)
        d = np.zeros_like(th)
        for s0, hw, h, up, aw in teeth:
            d += cone(s, th, s0, hw, h, inner - up, aw, p=1.9)
        u = u + d * c
        v = v + d * sn
        return u, v, 0.0

    loft(part, "Chitin_Mandible", C, T, N, B, sec, K=96, tip1=0.03)
    build_object(part, mirror=True)


# Eyes ---------------------------------------------------------------------------
def eyes():
    part = Part("Eye")
    t = EYE_T
    hw = float(hd_hw(t))
    y = HD_Y0 + t * (HD_Y1 - HD_Y0)
    z = float(hd_bot(t) + 0.42 * (hd_top(t) - hd_bot(t)))
    ellipsoid(part, "Eye", (hw - 0.20, y, z), EYE_SIZE,
              axis=(0, 1, 0), K=48, M=32)
    build_object(part, mirror=True)


# Antennae -----------------------------------------------------------------------
ANTENNA_THICK = 2.0   # cross-section scale of the antennae (club scaled with it)


def antenna():
    part = Part("Antenna")
    A = ANTENNA_THICK
    a0 = np.array([1.45, 2.76, 0.84])
    a1 = np.array([2.65, 3.03, 0.84])          # elbow
    # scape (long first segment), slightly club-shaped
    tube(part, "Chitin_Leg", [a0, (2.05, 2.96, 0.88), a1],
         lambda s: (0.042 + 0.022 * s ** 2) * A, K=24, tip1=0.01 * A)
    ellipsoid(part, "Joint_Membrane", a1, (0.05 * A, 0.05 * A, 0.05 * A), K=16, M=10)
    # funicle: 6 bead-like segments
    fdir = np.array([0.55, 0.60, -0.10])
    fdir = fdir / np.linalg.norm(fdir)
    p = a1.copy()
    for i in range(6):
        seg = 0.085
        q = p + fdir * seg
        tube(part, "Chitin_Leg", [p, (p + q) / 2, q],
             lambda s: (0.026 + 0.017 * math.sin(math.pi * min(s, 1)) ** 0.8) * A, K=16)
        p = q
    # lamellate club: 4 plates projecting to the outer side (a comb)
    cdir = np.array([0.62, 0.70, -0.12])
    cdir /= np.linalg.norm(cdir)
    side = np.cross(cdir, [0, 0, 1])
    side = -side / np.linalg.norm(side)
    tube(part, "Chitin_Leg", [p - cdir * 0.02 * A, p + cdir * 0.09 * A, p + cdir * 0.19 * A],
         lambda s: 0.03 * A, K=16)
    for i in range(4):
        c = p + cdir * (0.03 + 0.048 * i) * A
        L = (0.10 + (0.025 if 0 < i < 3 else 0.0)) * A
        ellipsoid(part, "Antenna_Club", c + side * L * 0.6,
                  (L, 0.062 * A, 0.020 * A), axis=side, up=cdir, K=24, M=14)
    build_object(part, mirror=True)


# Mouthparts ---------------------------------------------------------------------
def mouthparts():
    part = Part("Mouthparts")
    # maxillary palps (4 segments) and labial palps (3 segments)
    for base, dirs, lens, r in (
        ((0.42, 2.93, 0.70), [(0.35, 0.6, -0.25), (0.2, 0.8, -0.4), (0.1, 0.9, -0.3), (0.0, 1, -0.2)],
         [0.10, 0.12, 0.10, 0.16], 0.030),
        ((0.18, 2.91, 0.66), [(0.25, 0.8, -0.35), (0.15, 0.9, -0.3), (0.05, 1.0, -0.2)],
         [0.09, 0.10, 0.14], 0.024),
    ):
        p = np.array(base)
        for d, L in zip(dirs, lens):
            d = np.array(d, float)
            d /= np.linalg.norm(d)
            q = p + d * L
            tube(part, "Chitin_Tarsus", [p, (p + q) / 2, q],
                 lambda s, r=r: r * (0.8 + 0.3 * math.sin(math.pi * s)), K=14)
            p = q
    # orange setal brushes of the maxillae, visible at the mandible bases
    ellipsoid(part, "Setae_Orange", (0.58, 3.05, 0.82), (0.08, 0.05, 0.04),
              axis=(0.3, 1, -0.2), K=24, M=14)
    ellipsoid(part, "Setae_Orange", (0.32, 3.11, 0.76), (0.07, 0.04, 0.035),
              axis=(0.1, 1, -0.3), K=20, M=12)
    build_object(part, mirror=True)


# Legs ---------------------------------------------------------------------------

def spike(part, mat, base, direction, length, r0, bend=(0, 0, -1), bend_amt=0.15):
    d = np.array(direction, float)
    d /= np.linalg.norm(d)
    bend = np.array(bend, float)
    p0 = np.array(base, float)
    p1 = p0 + d * length * 0.5 + bend * length * bend_amt * 0.3
    p2 = p0 + d * length + bend * length * bend_amt
    tube(part, mat, [p0, p1, p2], lambda s: r0 * (1 - s) ** 0.9 + 0.002, K=12,
         M=14, tip1=0.004)


LEG_THICK = 2.0   # cross-section scale of all legs (joint positions unchanged)
TARSUS_THICK = 2.0   # extra scale for the tarsi and claws on top of LEG_THICK
CLAW_SCALE = 1.8     # extra size of the tarsal claws


def leg(name, coxa, f0, knee, t1, tarsus, femur_r, tibia_r, front=False,
        fmid=None, tmid=None, lifted=False, claws="ground"):
    """One leg (built for +X and mirrored). Standing pose: coxa/f0/knee are body
    coordinates and get LIFT added, t1 and tarsus are world coordinates.
    lifted=True: every point is already in world coordinates. claws: "ground"
    (hook down to the ground), "up" (hook up into the body above) or "flat"
    (lie on the ground, curving toward the midline)."""
    part = Part(name)
    S = LEG_THICK
    femur_r, tibia_r = femur_r * S, tibia_r * S
    coxa, f0, knee, t1 = map(lambda v: np.array(v, float), (coxa, f0, knee, t1))
    lift = np.array([0, 0, LIFT])
    if not lifted:
        coxa, f0, knee = coxa + lift, f0 + lift, knee + lift
    # coxa + trochanter
    ellipsoid(part, "Chitin_Leg", coxa, (0.18 * S, 0.15 * S, 0.12 * S), axis=f0 - coxa, K=32, M=18)
    ellipsoid(part, "Chitin_Leg", (coxa + f0) / 2 + np.array([0, 0, -0.02]),
              (0.13 * S, 0.085 * S, 0.075 * S), axis=f0 - coxa, K=24, M=14)
    # femur: flattened, bowed upward
    fmid = (f0 + knee) / 2 + np.array([0, 0, 0.08]) if fmid is None else np.array(fmid, float)
    tube(part, "Chitin_Leg", [f0, fmid, knee],
         lambda s: femur_r * (0.78 + 0.32 * math.sin(math.pi * s) ** 0.6) * (1 - 0.15 * s),
         K=40, flat=0.62)
    ellipsoid(part, "Joint_Membrane", knee, (0.075 * S, 0.07 * S, 0.07 * S), K=20, M=12)

    # tibia: widens distally; outer edge armed with teeth (fossorial fore tibia)
    tdir = t1 - knee
    outward = np.array([1.0, 0.0, 0.25]) if front else np.array([0.9, 0.0, 0.5])
    # angle of "outward" in the tibia frame
    C, T, N, B, L = spine_frames([knee, (knee + t1) / 2, t1], 20)
    mid = 10
    oa = math.atan2(np.dot(outward, B[mid]), np.dot(outward, N[mid]))
    if front:
        bumps = [(s, 0.05 * S, (0.05 + 0.015 * k) * S, oa, 0.55)
                 for k, s in enumerate((0.45, 0.58, 0.70, 0.81, 0.92))]
        bumps.append((0.985, 0.07 * S, 0.08 * S, oa + 0.6, 0.6))
        bumps.append((0.985, 0.07 * S, 0.08 * S, oa - 0.6, 0.6))
    else:
        bumps = [(0.5, 0.05 * S, 0.04 * S, oa, 0.5), (0.72, 0.05 * S, 0.045 * S, oa, 0.5)]
    tmid = (knee + t1) / 2 + np.array([0, 0, 0.04]) if tmid is None else np.array(tmid, float)
    tube(part, "Chitin_Leg", [knee, tmid, t1],
         lambda s: tibia_r * (0.62 + 0.48 * s ** 1.2), K=40, flat=0.8, bumps=bumps)
    # fringe of small spines along the tibia's outer/lower edge
    Ct, Tt, Nt, Bt, Lt = spine_frames([knee, tmid, t1], 40)
    n_sp = 0 if front else 3
    for k in range(n_sp):
        i = int(8 + k * (30 / n_sp))
        r = tibia_r * (0.62 + 0.48 * (i / 39) ** 1.2)
        ang = oa + (0.9 if k % 2 else -0.9)
        dvec = math.cos(ang) * Nt[i] + math.sin(ang) * Bt[i]
        base = Ct[i] + dvec * r * 0.85
        spike(part, "Chitin_Leg", base, dvec + Tt[i] * 1.2, 0.05 * S, 0.012 * S)
    # apical spurs
    tar = np.array(tarsus[1], float) - t1
    for sgn in (-1, 1):
        dvec = tar / np.linalg.norm(tar) + sgn * 0.5 * Nt[-1] - 0.3 * Bt[-1]
        spike(part, "Chitin_Leg", t1 + Nt[-1] * sgn * 0.03 * S, dvec, 0.12 * S, 0.020 * S)
    ellipsoid(part, "Joint_Membrane", t1, (0.05 * S, 0.05 * S, 0.05 * S), K=16, M=10)

    # tarsus: 5 segments, last one long, ending in a pair of claws
    ST = S * TARSUS_THICK
    up = np.array([0, 0, 0.045 * (ST - 1) if claws == "ground" else 0.0])
    poly, _ = resample(catmull_rom([t1] + [np.array(p, float) + up for p in tarsus[1:]]), 400)
    seglen = np.linalg.norm(np.diff(poly, axis=0), axis=1)
    cum = np.concatenate([[0], np.cumsum(seglen)])
    total = cum[-1]
    fracs = [0.0, 0.17, 0.31, 0.45, 0.59, 1.0]
    for k in range(5):
        a, b = fracs[k] * total, fracs[k + 1] * total
        sel = np.linspace(a + 0.008, b, 8)
        pts = np.stack([np.interp(sel, cum, poly[:, j]) for j in range(3)], 1)
        r0 = (0.050 if k < 4 else 0.042) * ST
        tube(part, "Chitin_Tarsus", pts,
             lambda s, r0=r0: r0 * (0.65 + 0.45 * s ** 1.5 - 0.15 * (s > 0.92)),
             K=20, flat=0.85, M=24)
        # tiny ventral setae pads (golden) at segment ends
        if k < 4:
            ellipsoid(part, "Setae_Orange", pts[-1] + np.array([0, 0, -0.025 * ST]),
                      (0.025 * ST, 0.03 * ST, 0.012 * ST), axis=pts[-1] - pts[-2], K=12, M=8)
    tip = poly[-1]
    tdir2 = (poly[-1] - poly[-12])
    tdir2 /= np.linalg.norm(tdir2)
    lat = np.cross(tdir2, [0, 0, 1])
    lat /= np.linalg.norm(lat)
    for sgn in (-1, 1):
        p0 = tip - tdir2 * 0.01
        k = ST * CLAW_SCALE
        if claws == "up":     # close together, hooking up into the body
            p1 = tip + (tdir2 * 0.07 + lat * sgn * 0.014 + np.array([0, 0, 0.005])) * k
            p2 = tip + (tdir2 * 0.12 + lat * sgn * 0.022 + np.array([0, 0, 0.025])) * k
            p3 = tip + (tdir2 * 0.13 + lat * sgn * 0.024 + np.array([0, 0, 0.06])) * k
        elif claws == "flat":  # on the ground, hooking round toward the midline
            inward = -lat if np.dot(lat, [tip[0], 0, 0]) > 0 else lat
            fl = np.array([0, 0, -0.004])
            p1 = tip + (tdir2 * 0.06 + lat * sgn * 0.012 + fl) * k
            p2 = tip + (tdir2 * 0.09 + inward * 0.03 + lat * sgn * 0.016 + fl) * k
            p3 = tip + (tdir2 * 0.09 + inward * 0.07 + lat * sgn * 0.018 + fl) * k
        else:
            p1 = tip + (tdir2 * 0.07 + lat * sgn * 0.035 + np.array([0, 0, 0.005])) * ST * CLAW_SCALE
            p2 = tip + (tdir2 * 0.12 + lat * sgn * 0.055 + np.array([0, 0, -0.035])) * ST * CLAW_SCALE
            p3 = tip + (tdir2 * 0.13 + lat * sgn * 0.06 + np.array([0, 0, -0.08])) * ST * CLAW_SCALE
        # bend the hook less if it would go through the ground (tip just touches it)
        drop = tip[2] - p3[2]
        if claws == "ground" and drop > tip[2] - 0.01:
            k = (tip[2] - 0.01) / drop
            for q in (p1, p2, p3):
                q[2] = tip[2] + (q[2] - tip[2]) * k
        tube(part, "Chitin_Mandible", [p0, p1, p2, p3],
             lambda s: (0.016 * (1 - s) ** 0.8 + 0.002) * ST * CLAW_SCALE, K=12, M=24, tip1=0.005)
    build_object(part, mirror=True)


def legs():
    if LEG_POSE == "mold":
        legs_mold()
    else:
        legs_standing()


def belly_sampler(names=("Elytra", "Mesothorax", "Pronotum", "Head", "Ventral")):
    """Height of the body's underside (body coordinates, i.e. without LIFT),
    found by casting rays upward at the body meshes."""
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    dg = bpy.context.evaluated_depsgraph_get()
    trees = [BVHTree.FromObject(o, dg) for o in COLLECTION.objects
             if o.type == "MESH" and o.name in names]

    def at(x, y):
        best = None
        for t in trees:
            hit = t.ray_cast(Vector((x, y, -2.0)), Vector((0, 0, 1)), 10)
            if hit[0] is not None and (best is None or hit[0].z < best):
                best = hit[0].z
        return best

    def belly(x, y, r=0.0):
        # highest underside within radius r: the leg is sunk into the body
        # everywhere around the point, so no gap (undercut) opens above it
        zs = [at(x + dx * r, y + dy * r) for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1))]
        zs = [z for z in zs if z is not None]
        return max(zs) if zs else None
    return belly


# Mould pose: all six legs laid flat on the ground, spread in plan view so they
# do not overlap: fore legs bent with the knee out past the pronotum, the tibia
# running forward to the mandible and the tarsus under it; mid legs bent in a
# triangle, knee well out past the body edge and the tarsus back under the body; hind legs out from the hip, then back along the side of the abdomen.
MOLD = {
    "Leg_Fore": dict(coxa=(0.75, 0.38), f0=(0.95, 0.40), knee=(2.30, 1.00), t1=(1.55, 2.80),
                     tarsus=[(1.62, 3.30), (1.70, 3.75)], fr=0.21, tr=0.145, front=True,
                     claws="up", reach_up=True),
    "Leg_Mid": dict(coxa=(0.75, -0.35), f0=(0.95, -0.40), knee=(2.30, -0.62), t1=(1.45, -1.15),
                    tarsus=[(1.20, -1.05), (0.97, -0.98)], fr=0.185, tr=0.125, front=False,
                    claws="up", reach_up=False),
    "Leg_Hind": dict(coxa=(0.55, -1.45), f0=(0.75, -1.55), knee=(1.95, -1.70), t1=(1.62, -2.85),
                     tarsus=[(1.45, -3.12), (1.25, -3.40)], fr=0.185, tr=0.125, front=False,
                     claws="flat", reach_up=False),
}


def legs_mold():
    under = belly_sampler(("Elytra", "Mesothorax", "Pronotum", "Head", "Ventral", "Mandible.R"))
    S, ST = LEG_THICK, LEG_THICK * TARSUS_THICK
    lift = np.array([0, 0, LIFT])
    vr_tar = 0.05 * ST * 0.95 * 0.85
    for name, L in MOLD.items():
        fr, tr = L["fr"] * S, L["tr"] * S
        vr_f = lambda s: fr * (0.78 + 0.32 * math.sin(math.pi * s) ** 0.6) * (1 - 0.15 * s) * 0.62
        vr_t = lambda s: tr * (0.62 + 0.48 * s ** 1.2) * 0.8
        f0, knee, t1 = (np.array(L[k], float) for k in ("f0", "knee", "t1"))
        fm, tm = (f0 + knee) / 2, (knee + t1) / 2

        def W(xy, vr):
            # world point resting on the ground (bottom at Z = 0); for the fore
            # legs, raised where needed to touch the underside of the mandible
            z = vr
            if L["reach_up"]:
                u = under(*xy)
                if u is not None and u + LIFT - (z + vr) < 0.4:
                    z = max(z, u + LIFT - 0.8 * vr)
            return np.array([xy[0], xy[1], z])

        coxa = np.array(L["coxa"], float)
        tar = [W(t1, vr_t(1))] + [W(q, vr_tar) for q in L["tarsus"]]
        leg(name, coxa=np.array([*coxa, (under(*coxa) or 0.4) - 0.05]) + lift,
            f0=W(f0, vr_f(0)), knee=W(knee, vr_f(1)), t1=tar[0], tarsus=tar,
            femur_r=L["fr"], tibia_r=L["tr"], front=L["front"],
            fmid=W(fm, vr_f(0.5)), tmid=W(tm, vr_t(0.5)), lifted=True, claws=L["claws"])


def legs_standing():
    # Attachment points read from the ventral views of the specimen:
    # fore coxae in the hind half of the prothorax, femora straight out and the
    # toothed tibiae running forward along the body; mid legs from under the
    # elytral shoulders; hind femora from the abdomen, emerging at mid-elytra.
    leg("Leg_Fore",
        coxa=(0.75, 0.38, 0.40), f0=(0.95, 0.36, 0.38), knee=(2.02, 0.35, 0.42),
        t1=(2.12, 2.00, 0.11),
        tarsus=[(2.12, 2.00, 0.11), (2.16, 2.30, 0.10), (2.21, 2.60, 0.06), (2.24, 2.85, 0.03)],
        femur_r=0.21, tibia_r=0.145, front=True)
    leg("Leg_Mid",
        coxa=(0.75, -0.35, 0.40), f0=(0.95, -0.40, 0.39), knee=(1.82, -0.88, 0.44),
        t1=(2.28, -1.58, 0.11),
        tarsus=[(2.28, -1.58, 0.11), (2.52, -1.82, 0.10), (2.76, -2.06, 0.06), (2.92, -2.26, 0.03)],
        femur_r=0.185, tibia_r=0.125)
    leg("Leg_Hind",
        coxa=(0.55, -1.45, 0.40), f0=(0.75, -1.55, 0.39), knee=(1.82, -1.98, 0.44),
        t1=(1.89, -3.15, 0.11),
        tarsus=[(1.89, -3.15, 0.11), (1.94, -3.45, 0.10), (1.98, -3.75, 0.06), (2.00, -4.01, 0.03)],
        femur_r=0.185, tibia_r=0.125)


# --------------------------------------------------------------------------
# scene: lights, backdrop, cameras, render settings
# --------------------------------------------------------------------------
def look_at(obj, target):
    d = Vector(target) - obj.location
    obj.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def setup_scene(samples):
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    sc.unit_settings.scale_length = 0.01
    sc.unit_settings.length_unit = "CENTIMETERS"
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = samples
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 8
    sc.render.film_transparent = False
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"

    world = bpy.data.worlds.new("Studio")
    world.use_nodes = True
    wn = world.node_tree.nodes
    wl = world.node_tree.links
    bgn = wn["Background"]
    bgn.inputs["Color"].default_value = (0.8, 0.82, 0.85, 1)
    bgn.inputs["Strength"].default_value = 0.03
    cam_bg = wn.new("ShaderNodeBackground")
    cam_bg.inputs["Color"].default_value = (0.86, 0.86, 0.86, 1)
    cam_bg.inputs["Strength"].default_value = 1.0
    lp = wn.new("ShaderNodeLightPath")
    mixw = wn.new("ShaderNodeMixShader")
    wl.new(lp.outputs["Is Camera Ray"], mixw.inputs[0])
    wl.new(bgn.outputs["Background"], mixw.inputs[1])
    wl.new(cam_bg.outputs["Background"], mixw.inputs[2])
    wl.new(mixw.outputs["Shader"], wn["World Output"].inputs["Surface"])
    sc.world = world

    # seamless backdrop (floor curving up behind)
    me = bpy.data.meshes.new("Backdrop")
    verts, faces = [], []
    nx, ny = 2, 40
    for j in range(ny + 1):
        a = j / ny
        if a < 0.6:
            y, z = -40 + a / 0.6 * 55, 0.0
        else:
            ang = (a - 0.6) / 0.4 * (math.pi / 2)
            y, z = 15 + 12 * math.sin(ang), 12 * (1 - math.cos(ang))
        for i in range(nx + 1):
            verts.append((-40 + 80 * i / nx, y, z))
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i
            faces.append([a, a + 1, a + nx + 2, a + nx + 1])
    me.from_pydata(verts, [], faces)
    me.shade_smooth()
    me.materials.append(MATERIALS["Backdrop"])
    bd = bpy.data.objects.new("Backdrop", me)
    sc.collection.objects.link(bd)

    def area(name, loc, target, size, power, color=(1, 1, 1)):
        ld = bpy.data.lights.new(name, "AREA")
        ld.size = size
        ld.energy = power
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        look_at(lo, target)
        sc.collection.objects.link(lo)
        return lo

    def no_gloss(lo):
        lo.visible_glossy = False

    area("Key", (-6, -5, 12), (0, 0, 0.8), 4, 3200, (1.0, 0.97, 0.92))
    area("Fill", (9, 3, 6), (0, 0, 0.8), 6, 650, (0.92, 0.95, 1.0))
    area("Rim", (2, 12, 7), (0, 0, 1.0), 3, 1800)
    area("Softbox", (0, -1, 14), (0, -1, 0), 4, 900)
    no_gloss(area("Backdrop_Wash", (0, -8, 18), (0, 6, 0), 20, 9000))
    # lights for the underside view only (switched on in render_all)
    for nm, loc in (("Under_Key", (-5, -3, -10)), ("Under_Fill", (6, 6, -8))):
        lo = area(nm, loc, (0, 0, 0.6), 6, 2600 if nm == "Under_Key" else 900)
        lo.hide_render = True

    cams = {}

    def cam(name, loc, target, lens=None, ortho=None):
        cd = bpy.data.cameras.new(name)
        if ortho:
            cd.type = "ORTHO"
            cd.ortho_scale = ortho
        else:
            cd.lens = lens
        cd.clip_start = 0.1
        cd.clip_end = 500
        co = bpy.data.objects.new(name, cd)
        co.location = loc
        look_at(co, target)
        sc.collection.objects.link(co)
        cams[name] = co
        return co

    c = cam("Cam_Top", (0, 1.15, 40), (0, 1.15, 0), ortho=11.4)
    c.rotation_euler = (0, 0, 0)
    cam("Cam_Side", (-46, 1.1, 1.4), (0, 1.1, 1.2), lens=135)
    cam("Cam_ThreeQuarter", (-14.0, 16.0, 9.0), (0.0, 1.0, 0.9), lens=85)
    cam("Cam_HeadCloseup", (-7.0, 11.5, 4.6), (0.0, 3.6, 1.2), lens=80)
    cam("Cam_Low", (12, 12.5, 2.0), (0.0, 1.2, 0.9), lens=70)
    # straight up from below (backdrop hidden): shows the legs folded under the body
    c = cam("Cam_Bottom", (0, 1.15, -40), (0, 1.15, 0), ortho=11.4)
    c.rotation_euler = (math.pi, 0, math.pi)   # head up (mirror image, seen from below)
    # orthographic right view matching reference/tripo_side.png (for overlays)
    c = cam("Cam_SideRef", (40, 4.96 - (693 - 350.5) * 0.01404,
                            0.43 + LIFT + (195 - 161.5) * 0.01404), (0, 0, 0), ortho=701 * 0.01404)
    c.rotation_euler = (math.radians(90), 0, math.radians(90))
    # oblique right-front view matching the Tripo 3/4 screenshot
    cam("Cam_RefOblique", (25.5, 7.5, 9.4), (0.0, 1.2, 1.0), lens=85)
    sc.camera = cams["Cam_ThreeQuarter"]
    return cams



# --------------------------------------------------------------------------
# reference images (Tripo screenshots) as image empties
# --------------------------------------------------------------------------
REFERENCES = [
    # file, location, rotation (deg), display size, align?  (aligned = scaled to the model)
    # top: mandible tip (row 33) .. elytral apex (row 595) = 562 px -> 8.325 cm
    ("tripo_top.png", (0.0, 4.96 - (350.5 - 33) * 0.01481, -0.02), (0, 0, 0), 701 * 0.01481, True),
    # front: seen from +Y (Ctrl+Numpad1), body centre at column ~600, belly at row ~290
    ("tripo_front.png", ((600 - 486) * 0.0055, 7.5, 0.71 + LIFT), (90, 0, 180), 972 * 0.0055, True),
    # side: seen from +X (Numpad 3), elytral apex col ~100 .. mandible tip col ~693
    # = 593 px -> 8.325 cm; belly (row ~195) set to the model's belly height
    ("tripo_side.png", (6.0, 4.96 - (693 - 350.5) * 0.01404, 0.43 + LIFT + (195 - 161.5) * 0.01404),
     (90, 0, 90), 701 * 0.01404, True),
]
GALLERY = ["tripo_oblique.png", "tripo_top_head.png", "tripo_top_elytra.png", "tripo_ventral_front.png",
           "tripo_ventral_rear.png", "tripo_side_oblique.png",
           "tripo_side_head_oblique.png", "tripo_side_elytra_oblique.png"]


def add_references():
    folder = os.path.join(HERE, "reference")
    if not os.path.isdir(folder):
        return
    coll = bpy.data.collections.new("Reference")
    bpy.context.scene.collection.children.link(coll)

    def image_empty(name, path, loc, rot, size, axis_only):
        img = bpy.data.images.load(path, check_existing=True)
        img.pack()
        ob = bpy.data.objects.new("Ref_" + name, None)
        ob.empty_display_type = "IMAGE"
        ob.data = img
        ob.empty_display_size = size
        ob.empty_image_offset = (-0.5, -0.5)
        ob.location = loc
        ob.rotation_euler = [math.radians(a) for a in rot]
        ob.use_empty_image_alpha = True
        ob.color[3] = 0.6
        ob.show_empty_image_only_axis_aligned = axis_only
        ob.show_empty_image_perspective = not axis_only
        ob.hide_render = True
        ob.hide_select = axis_only
        coll.objects.link(ob)
        return ob

    for f, loc, rot, size, _ in REFERENCES:
        path = os.path.join(folder, f)
        if os.path.exists(path):
            image_empty(os.path.splitext(f)[0], path, loc, rot, size, True)
    # board of the other views, standing behind the model (+X side), 5 cm tall each
    x = 6.0
    for i, f in enumerate(GALLERY):
        path = os.path.join(folder, f)
        if not os.path.exists(path):
            continue
        col, row = i % 4, i // 4
        image_empty(os.path.splitext(f)[0], path,
                    (x, -7.5 + col * 5.5, 3.0 + (1 - row) * 5.5), (90, 0, 90), 5.0, False)


def render_all(cams, percent=100, only=None):
    sc = bpy.context.scene
    sc.render.resolution_percentage = percent
    out = os.path.join(HERE, "renders")
    os.makedirs(out, exist_ok=True)
    shots = [("Cam_Top", 1000, 1300), ("Cam_Side", 1600, 800),
             ("Cam_ThreeQuarter", 1600, 1000), ("Cam_HeadCloseup", 1600, 1000),
             ("Cam_Low", 1600, 900), ("Cam_SideRef", 1402, 646),
             ("Cam_RefOblique", 1418, 842), ("Cam_Bottom", 1000, 1300)]
    for name, w, h in shots:
        if only and name not in only:
            continue
        below = name == "Cam_Bottom"
        sc.objects["Backdrop"].hide_render = below
        for nm in ("Under_Key", "Under_Fill"):
            sc.objects[nm].hide_render = not below
        sc.camera = cams[name]
        sc.render.resolution_x = w
        sc.render.resolution_y = h
        sc.render.filepath = os.path.join(out, name.replace("Cam_", "").lower() + ".png")
        bpy.ops.render.render(write_still=True)
        print("rendered", sc.render.filepath)
    sc.camera = cams["Cam_ThreeQuarter"]


# --------------------------------------------------------------------------
def main():
    global COLLECTION, ROOT
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    do_render = "--render" in argv
    samples = 128
    if "--samples" in argv:
        samples = int(argv[argv.index("--samples") + 1])
    percent = int(argv[argv.index("--percent") + 1]) if "--percent" in argv else 100
    only = argv[argv.index("--only") + 1].split(",") if "--only" in argv else None

    # --pose standing|mold builds one file; default: both, rendering the mould pose
    poses = [argv[argv.index("--pose") + 1]] if "--pose" in argv else ["standing", "mold"]
    for pose in poses:
        set_pose(pose)
        cams = build(samples)
        path = os.path.join(HERE, POSE_FILES[pose])
        bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)
        print("saved", path)
    if do_render:
        render_all(cams, percent, only)


def build(samples):
    global COLLECTION, ROOT
    bpy.ops.wm.read_factory_settings(use_empty=True)
    make_materials()
    COLLECTION = bpy.data.collections.new("StagBeetle")
    bpy.context.scene.collection.children.link(COLLECTION)
    ROOT = bpy.data.objects.new("StagBeetle", None)
    ROOT.empty_display_type = "ARROWS"
    COLLECTION.objects.link(ROOT)

    elytra()
    mesothorax()
    pronotum()
    head()
    ventral()
    mandible()
    eyes()
    antenna()
    mouthparts()
    legs()

    add_references()
    return setup_scene(samples)


if __name__ == "__main__":
    main()

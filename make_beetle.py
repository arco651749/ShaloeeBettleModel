"""
台灣扁鍬形蟲 (Dorcus titanus sika) 寫實冰棒模型 (矽膠模用，細部照真實比例)
用法:  blender -b --python make_beetle.py        (加 -- --no-render 可跳過預覽圖)

設計座標先用「設計單位」，最後乘上 FINAL_SCALE 變成 mm。
頭朝 +Y，Z 朝上，身體由六隻腳撐起，腳尖落在 Z=0。
輸出: beetle.blend / beetle.stl / preview_top.png / preview_angle.png / preview_side.png
"""
import math
import os
import struct
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

OUT = os.path.dirname(os.path.abspath(__file__))
FINAL_SCALE = 0.75   # 設計單位 → mm，最後全長約 110 mm
VOXEL = 0.2          # 融合網格的精細度 (設計單位)
TARGET_TRIS = 500_000

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 0.001
scene.unit_settings.length_unit = "MILLIMETERS"

parts = []


def new_obj(name, bm):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    parts.append(ob)
    return ob


# ====================================================================== 形狀工具
def ellipsoid(name, center, scale, seg=32, rings=24, rot_z=0.0):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    rot = Matrix.Rotation(math.radians(rot_z), 3, "Z")
    for v in bm.verts:
        p = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2]))
        v.co = rot @ p + Vector(center)
    return new_obj(name, bm)


def superquad(name, center, size, a_front=2.0, a_back=2.0, b=2.0, z_low=None,
              taper_front=0.0, taper_back=0.0, mod=None, seg=128, rings=96):
    """超二次曲面：輪廓 (XY) 用指數 a (前/後半可不同)，側面輪廓 (Z) 用指數 b。
    a 越大輪廓越方；b < 2 邊緣變薄 (像前胸那種銳利的側緣)。
    size = (半寬, 半長, 上半高)，z_low = 下半高。taper 負值 = 該端變寬。"""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    sx, sy, sz = size
    for v in bm.verts:
        d = v.co.copy()
        a = a_front if d.y > 0 else a_back
        F = (abs(d.x) ** a + abs(d.y) ** a) ** (b / a) + abs(d.z) ** b
        p = d * F ** (-1.0 / b)
        x, y, z = p.x, p.y, p.z
        x *= (1 - taper_front * y) if y > 0 else (1 - taper_back * -y)
        z *= sz if z >= 0 else (z_low if z_low is not None else sz)
        loc = Vector((x * sx, y * sy, z))
        if mod:
            loc = mod(loc)
        v.co = loc + Vector(center)
    return new_obj(name, bm)


def tube(name, pts, radii, sides=20, squash_z=1.0, samples=10):
    """沿著控制點 (Catmull-Rom) 掃出粗細漸變的管子，兩端封口。
    squash_z < 1 讓斷面變扁 (大顎、腿節)。"""
    P = [Vector(p) for p in pts]
    E = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]
    dense, dr = [], []
    for i in range(1, len(E) - 2):
        a, b_, c, d = E[i - 1], E[i], E[i + 1], E[i + 2]
        for s in range(samples):
            t = s / samples
            q = 0.5 * ((2 * b_) + (-a + c) * t + (2 * a - 5 * b_ + 4 * c - d) * t * t
                       + (-a + 3 * b_ - 3 * c + d) * t ** 3)
            dense.append(q)
            dr.append(radii[i - 1] * (1 - t) + radii[i] * t)
    dense.append(P[-1])
    dr.append(radii[-1])

    bm = bmesh.new()
    rings = []
    up = Vector((0, 0, 1))
    for i, p in enumerate(dense):
        tan = (dense[min(i + 1, len(dense) - 1)] - dense[max(i - 1, 0)]).normalized()
        side = tan.cross(up)
        if side.length < 1e-4:
            side = Vector((1, 0, 0))
        side.normalize()
        nrm = side.cross(tan).normalized()
        ring = []
        for k in range(sides):
            ang = 2 * math.pi * k / sides
            off = side * math.cos(ang) * dr[i] + nrm * math.sin(ang) * dr[i] * squash_z
            ring.append(bm.verts.new(p + off))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for k in range(sides):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % sides],
                          rings[i + 1][(k + 1) % sides], rings[i + 1][k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return new_obj(name, bm)


def spike(name, base, tip, r0, r1, squash_z=1.0):
    """錐形的齒 / 刺 / 爪，尖端圓頭。"""
    tube(name, [base, tip], [r0, r1], sides=16, squash_z=squash_z, samples=6)
    ellipsoid(name + "_tip", tip, (r1, r1, r1 * squash_z), seg=16, rings=10)


def beads(name, p0, p1, n, r_big, r_small, sides=14):
    """一節一節的構造 (跗節、觸角鞭節)。"""
    p0, p1 = Vector(p0), Vector(p1)
    pts = [p0.lerp(p1, i / (2 * n)) for i in range(2 * n + 1)]
    radii = [r_big if i % 2 else r_small for i in range(2 * n + 1)]
    tube(name, pts, radii, sides=sides, samples=4)


def mirror(p, s):
    return (s * p[0], p[1], p[2])


# ====================================================================== 身體
SUTURE_W = 1.4


def elytra_mod(p):
    """鞘翅中縫。"""
    if p.z > 3 and abs(p.x) < SUTURE_W and -27 < p.y < 29.5:
        p.z -= 0.7 * (1 - abs(p.x) / SUTURE_W) ** 1.5
    return p


def head_mod(p):
    """頭頂中央微凹、整個頭往前上方仰起。"""
    if p.z > 0:
        k = max(0.0, 1 - (p.x / 22) ** 2) * max(0.0, 1 - (p.y / 11) ** 2)
        p.z -= 1.4 * k * min(1.0, p.z / 4)
    p.z += 0.2 * p.y
    return p


def pron_mod(p):
    """前胸往前隆起。"""
    p.z += 0.12 * p.y
    return p


def on_head(p, dz=0.0):
    """頭上的小構造：跟著頭一起抬高、仰起。"""
    x, y, z = p
    return (x, y, z + 12 + 0.32 * (y - 96) + dz)


# 鞘翅：高拱、U 字形 (肩膀方、尾端圓)
superquad("elytra", (0, 29, 21), (24.5, 30, 14), a_front=3.6, a_back=2.3, b=2.2,
          z_low=11, taper_back=0.06, mod=elytra_mod)
# 鞘翅側緣的唇邊
superquad("elytra_rim", (0, 29.3, 20.6), (25.3, 30.6, 1.0), a_front=3.6, a_back=2.3, b=2.0,
          z_low=1.0, taper_back=0.06, seg=128, rings=24)
# 中胸 (前胸和鞘翅之間的細腰)
ellipsoid("mesothorax", (0, 59.5, 20), (14, 5, 8))
# 前胸背板：寬、側緣銳利
superquad("pronotum", (0, 72, 22), (31.5, 12.5, 9), a_front=3.2, a_back=2.6, b=1.7,
          z_low=9, taper_front=0.03, taper_back=0.12, mod=pron_mod)
# 頸
ellipsoid("neck", (0, 85, 22), (18, 4.5, 6.5))
# 頭：平扁的大板子，前端較寬
superquad("head", (0, 96, 25), (28, 12.5, 7.5), a_front=4.5, a_back=3.0, b=2.4,
          z_low=7, taper_front=-0.06, taper_back=0.06, mod=head_mod)
# 腹面 (胸部、腹部)，讓腳的根部有地方接
ellipsoid("sternum", (0, 62, 15), (14, 16, 5.5))
ellipsoid("abdomen", (0, 32, 15.5), (19, 28, 6))

# 頭的細節
for s, t in ((1, "R"), (-1, "L")):
    ellipsoid(f"canthus_{t}", mirror(on_head((28.3, 102.5, 12.8), 0.6), s), (4.5, 6.5, 2.2))
    ellipsoid(f"eye_{t}", mirror(on_head((29.3, 94.5, 11.8), 1.0), s), (2.6, 3.0, 2.8))
for i, x in enumerate((0, 5.5, -5.5)):
    ellipsoid(f"clypeus_{i}", on_head((x, 109 - abs(x) * 0.1, 11.5)), (2.3, 2.3, 1.8))
tube("head_ridge", [on_head(p, 2.0) for p in ((-23, 105, 15.2), (0, 106, 15.6), (23, 105, 15.2))],
     [1.3, 1.5, 1.3], sides=12)

# ====================================================================== 大顎
for s, t in ((1, "R"), (-1, "L")):
    path = [(15, 104, 26.5), (21, 113, 28.2), (26, 122, 29.6), (28, 131, 30.6),
            (26.5, 139, 31.0), (22, 145, 30.6), (16.5, 148, 29.8)]
    tube(f"mandible_{t}", [mirror(p, s) for p in path],
         [6.5, 6.3, 5.7, 4.9, 4.0, 2.8, 1.4], sides=28, squash_z=0.5)
    ellipsoid(f"mandible_tip_{t}", mirror((16.5, 148, 29.8), s), (1.4, 1.4, 0.8))
    # 內側的齒：基部小齒、中段大齒、前段兩顆小鋸齒
    for i, (b0, b1, r0, r1) in enumerate((
            ((17, 112, 28.0), (12.5, 114.5, 28.0), 2.4, 0.8),
            ((23, 123, 29.7), (16, 128, 30.2), 3.4, 0.9),
            ((24.5, 132, 30.6), (20, 135.5, 30.8), 1.8, 0.6),
            ((24, 138.5, 30.9), (19, 141.5, 31.0), 1.6, 0.55))):
        spike(f"mand_tooth_{t}{i}", mirror(b0, s), mirror(b1, s), r0, r1, squash_z=0.6)

# ====================================================================== 觸角：柄節 + 膝狀轉折 + 鞭節 + 鰓片錘節
for s, t in ((1, "R"), (-1, "L")):
    tube(f"scape_{t}", [mirror(p, s) for p in ((24, 100, 23.5), (31, 103, 24.5), (38, 104.5, 25))],
         [1.8, 1.6, 1.5], sides=14)
    ellipsoid(f"elbow_{t}", mirror((38, 104.5, 25), s), (1.6, 1.6, 1.6))
    beads(f"funicle_{t}", mirror((38, 104.5, 25), s), mirror((45, 113, 23), s), 4, 1.25, 0.95)
    end = Vector((45, 113, 23))
    d = (end - Vector((38, 104.5, 25))).normalized()
    ang = math.degrees(math.atan2(d.y, d.x)) - 90
    for i in range(3):
        c = end + d * (0.6 + 1.2 * i)
        ellipsoid(f"club_{t}{i}", mirror(c, s), (2.5, 1.0, 2.2), rot_z=ang * s)

# ====================================================================== 腳：從身體下方長出，膝蓋抬起，跗節貼地
LEGS = {
    #        基節            腿節中段          膝              脛節中段        踝             跗節末端
    "front": [(8, 76, 15),   (20, 80, 14),    (32, 84, 19),   (37, 92, 11),   (40, 100, 2.6), (42, 112, 1.4)],
    "mid":   [(8, 57, 14),   (20, 54, 14),    (32, 50, 19),   (39, 42, 11),   (44, 34, 2.6),  (48, 22, 1.4)],
    "hind":  [(8, 42, 14),   (19, 37, 14),    (30, 30, 19),   (35, 20, 11),   (38, 10, 2.6),  (40, -4, 1.4)],
}
for name, (coxa, fem, knee, tib, ankle, toe) in LEGS.items():
    for s, t in ((1, "R"), (-1, "L")):
        m = lambda p: mirror(p, s)
        # 腿節：粗而扁
        tube(f"femur_{name}_{t}", [m(coxa), m(fem), m(knee)], [2.6, 2.8, 2.4], sides=20, squash_z=0.7)
        ellipsoid(f"knee_{name}_{t}", m(knee), (2.2, 2.2, 1.9))
        # 脛節：前腳寬扁、外側有鋸齒；中後腳細長有刺
        if name == "front":
            tube(f"tibia_{name}_{t}", [m(knee), m(tib), m(ankle)], [2.3, 2.5, 2.0], sides=18, squash_z=0.65)
        else:
            tube(f"tibia_{name}_{t}", [m(knee), m(tib), m(ankle)], [1.8, 1.6, 1.4], sides=18)
        k, a = Vector(knee), Vector(ankle)
        d = (a - k)
        outer = Vector((d.y, -d.x, 0)).normalized()   # 往身體外側 (右側為 +X)
        n_teeth = 4 if name == "front" else 2
        for i in range(n_teeth):
            f = 0.3 + 0.5 * i / max(1, n_teeth - 1)
            base = k.lerp(a, f)
            tip = base + outer * (3.0 if name == "front" else 2.4) + d.normalized() * 0.8
            spike(f"tib_spine_{name}_{t}{i}", m(base), m(tip), 0.9 if name == "front" else 0.7, 0.4)
        # 跗節 (5 節) + 一對爪
        beads(f"tarsus_{name}_{t}", m(ankle), m(toe), 5, 1.45, 1.05)
        dirv = (Vector(toe) - Vector(ankle)).normalized()
        for j, ang in enumerate((28, -28)):
            r = Matrix.Rotation(math.radians(ang), 3, "Z") @ dirv
            claw_tip = Vector(toe) + r * 3.6 + Vector((0, 0, -0.6))
            spike(f"claw_{name}_{t}{j}", m(toe), m(claw_tip), 0.95, 0.6)

# ====================================================================== 合併、融成一體
bpy.ops.object.select_all(action="DESELECT")
for ob in parts:
    ob.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
beetle = bpy.context.active_object
beetle.name = "StagBeetle"

beetle.data.remesh_voxel_size = VOXEL
beetle.data.remesh_voxel_adaptivity = 0.0
bpy.ops.object.voxel_remesh()

sm = beetle.modifiers.new("smooth", "SMOOTH")
sm.factor = 0.5
sm.iterations = 3
bpy.ops.object.modifier_apply(modifier=sm.name)

n_tris = sum(len(p.vertices) - 2 for p in beetle.data.polygons)
if n_tris > TARGET_TRIS:
    dec = beetle.modifiers.new("decimate", "DECIMATE")
    dec.ratio = TARGET_TRIS / n_tris
    bpy.ops.object.modifier_apply(modifier=dec.name)

# 腳尖切出小平面 (Z=0)，方便放穩和列印
bm = bmesh.new()
bm.from_mesh(beetle.data)
bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-4,
                       plane_co=(0, 0, 0), plane_no=(0, 0, 1), clear_inner=True)
bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
bm.to_mesh(beetle.data)
bm.free()

# 置中、縮放成 mm
xs = [v.co.x for v in beetle.data.vertices]
ys = [v.co.y for v in beetle.data.vertices]
beetle.data.transform(Matrix.Translation((-(min(xs) + max(xs)) / 2, -(min(ys) + max(ys)) / 2, 0)))
beetle.data.transform(Matrix.Scale(FINAL_SCALE, 4))
for p in beetle.data.polygons:
    p.use_smooth = True
beetle.data.update()

co = [v.co for v in beetle.data.vertices]
dims = [max(c[i] for c in co) - min(c[i] for c in co) for i in range(3)]
print(f"尺寸 (mm): 寬 {dims[0]:.1f} x 長 {dims[1]:.1f} x 高 {dims[2]:.1f}")
print(f"三角面數: {len(beetle.data.polygons)}")

# ====================================================================== 材質 (預覽用)
mat = bpy.data.materials.new("shell")
mat.use_nodes = True
bsdf = mat.node_tree.nodes["Principled BSDF"]
bsdf.inputs["Base Color"].default_value = (0.012, 0.010, 0.010, 1)
bsdf.inputs["Roughness"].default_value = 0.38
bsdf.inputs["Coat Weight"].default_value = 0.4
bsdf.inputs["Coat Roughness"].default_value = 0.15
beetle.data.materials.append(mat)

# ====================================================================== 匯出
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "beetle.blend"))
me = beetle.data
me.calc_loop_triangles()
with open(os.path.join(OUT, "beetle.stl"), "wb") as f:
    f.write(b"Stag beetle popsicle model (mm)".ljust(80, b" "))
    f.write(struct.pack("<I", len(me.loop_triangles)))
    for t in me.loop_triangles:
        f.write(struct.pack("<3f", *t.normal))
        for vi in t.vertices:
            f.write(struct.pack("<3f", *me.vertices[vi].co))
        f.write(b"\0\0")

if "--no-render" in sys.argv:
    sys.exit(0)

# ====================================================================== 預覽渲染
bpy.ops.mesh.primitive_plane_add(size=4000, location=(0, 0, -0.01))
ground = bpy.context.active_object
gm = bpy.data.materials.new("ground")
gm.use_nodes = True
gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.45, 0.5, 0.42, 1)
gm.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.85
ground.data.materials.append(gm)

world = bpy.data.worlds.new("w")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.9, 0.93, 0.95, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.3


def add_light(name, loc, energy, size):
    ld = bpy.data.lights.new(name, "AREA")
    ld.energy = energy
    ld.size = size
    lo = bpy.data.objects.new(name, ld)
    lo.location = loc
    scene.collection.objects.link(lo)
    lo.rotation_euler = (Vector((0, 0, 10)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


add_light("key", (-120, 60, 200), 2.2e6, 150)
add_light("fill", (140, 40, 110), 7e5, 150)
add_light("rim", (0, -220, 90), 9e5, 120)

cam_d = bpy.data.cameras.new("cam")
cam = bpy.data.objects.new("cam", cam_d)
scene.collection.objects.link(cam)
scene.camera = cam
scene.render.engine = "CYCLES"
scene.cycles.samples = 64
scene.cycles.use_denoising = False
scene.render.resolution_x = 1200
scene.render.resolution_y = 1200
if "Filmic" in bpy.types.ColorManagedViewSettings.bl_rna.properties["view_transform"].enum_items.keys():
    scene.view_settings.view_transform = "Filmic"


def shoot(name, loc, target, lens=50, ortho=None):
    cam.location = loc
    cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    cam_d.lens = lens
    cam_d.type = "ORTHO" if ortho else "PERSP"
    if ortho:
        cam_d.ortho_scale = ortho
    scene.render.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True)


shoot("preview_top.png", (0, 0, 400), (0, 0, 0), ortho=125)
shoot("preview_angle.png", (-105, 95, 72), (0, 2, 12), lens=50)
shoot("preview_side.png", (150, -8, 20), (0, 0, 13), lens=50)
print("完成")

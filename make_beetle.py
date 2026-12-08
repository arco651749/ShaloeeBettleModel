"""
台灣扁鍬形蟲 (Dorcus titanus sika) 冰棒模型
用法:  blender -b --python make_beetle.py

單位: 1 Blender unit = 1 mm。頭朝 +Y，底面平放在 Z=0。
輸出: beetle.blend / beetle.stl / preview_top.png / preview_angle.png
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

FINAL_SCALE = 0.72  # 整體縮小，最後約 110 mm 長
OUT = os.path.dirname(os.path.abspath(__file__))
VOXEL = 0.5  # 融合網格的精細度 (mm)，越小越細但越慢

# ---------------------------------------------------------------- 場景清理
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


# ---------------------------------------------------------------- 形狀工具
def ellipsoid(name, center, scale, seg=64, rings=48, poles_on_y=True, mod=None, z_low=None):
    """橢球。poles_on_y 讓經線沿著身體長軸 (Y)，方便刻中縫。"""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    if poles_on_y:
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0),
                         matrix=__import__("mathutils").Matrix.Rotation(math.radians(90), 3, "X"))
    for v in bm.verts:
        v.co.x *= scale[0]
        v.co.y *= scale[1]
        v.co.z *= scale[2]
        if z_low is not None and v.co.z < 0:
            v.co.z *= z_low / scale[2]
        if mod:
            mod(v)
        v.co += Vector(center)
    return new_obj(name, bm)


def rounded_block(name, center, size, taper_front=0.0, taper_back=0.0, n=3.5, z_low=None):
    """圓角方塊 (superellipsoid)。size = 半寬/半長/半高；n 越大越方 (2 = 橢球)。
    taper 讓前/後端變窄。"""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=96, v_segments=64, radius=1.0)
    sx, sy, sz = size
    for v in bm.verts:
        x, y, z = v.co
        f = (abs(x) ** n + abs(y) ** n + abs(z) ** n) ** (-1.0 / n)
        x, y, z = x * f, y * f, z * f
        if y > 0:
            x *= 1 - taper_front * y
        else:
            x *= 1 - taper_back * (-y)
        zz = z * (z_low if (z_low is not None and z < 0) else sz)
        v.co = Vector((x * sx, y * sy, zz)) + Vector(center)
    return new_obj(name, bm)


def tube(name, pts, radii, sides=20, squash_z=1.0, cap=True):
    """沿著折線掃出一根粗細漸變的管子 (大顎、腳、觸角)。"""
    # 用 Catmull-Rom 把控制點補密
    dense, dr = [], []
    P = [Vector(p) for p in pts]
    P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]
    for i in range(1, len(P) - 2):
        for s in range(10):
            t = s / 10
            a, b, c, d = P[i - 1], P[i], P[i + 1], P[i + 2]
            q = 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t
                       + (-a + 3 * b - 3 * c + d) * t ** 3)
            dense.append(q)
            dr.append(radii[i - 1] * (1 - t) + radii[min(i, len(radii) - 1)] * t)
    dense.append(Vector(pts[-1]))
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
            a = 2 * math.pi * k / sides
            off = side * math.cos(a) * dr[i] + nrm * math.sin(a) * dr[i] * squash_z
            ring.append(bm.verts.new(p + off))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for k in range(sides):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % sides],
                          rings[i + 1][(k + 1) % sides], rings[i + 1][k]))
    if cap:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return new_obj(name, bm)


# ---------------------------------------------------------------- 身體 (依標本照片的比例，Q 版化)
EL_C, EL_A, EL_B = 30.0, 26.0, 31.0  # 鞘翅中心 y、半寬、半長


def elytra_shape(v):
    """鞘翅：寬的 U 字形 (肩膀方、兩側近乎平行、尾端圓)，中央刻一條縫。
    v 進來時已經是 (半寬, 半長, 半高) 縮放後、尚未平移的座標。"""
    u, w = v.co.x / EL_A, v.co.y / EL_B
    rho = math.hypot(u, w)
    if rho > 1e-6:
        cu, cw = u / rho, w / rho
        n = 3.2 if w > 0 else 2.3          # 前半較方、後半較圓
        f = (abs(cu) ** n + abs(cw) ** n) ** (-1.0 / n)
        v.co.x *= f
        v.co.y *= f
    v.co.x *= 1 + 0.06 * (v.co.y / EL_B)   # 尾端略收
    if v.co.z > 2 and abs(v.co.x) < 2.0 and v.co.y < EL_B * 0.8:
        v.co.z -= 1.2 * (1 - abs(v.co.x) / 2.0) ** 1.5


def foot(name, p, r):
    """圓頭 (腳尖、觸角尾端、大顎尖)。"""
    ellipsoid(name, p, (r, r, r), seg=24, rings=16, poles_on_y=False)


# 背甲都墊高到 SHELL_Z，下半部往內收 (z_low)，腳才能從殼底下伸出來
SHELL_Z = 6.5

# 鞘翅
ellipsoid("elytra", (0, EL_C, SHELL_Z), (EL_A, EL_B, 12), seg=128, rings=96,
          mod=elytra_shape, z_low=SHELL_Z)
# 前胸背板
rounded_block("pronotum", (0, 67, SHELL_Z), (30, 13, 10.5), taper_front=0.04, n=3.6, z_low=SHELL_Z)
# 頭：Q 版放大，跟前胸一樣寬
rounded_block("head", (0, 93, SHELL_Z), (31, 15, 11), taper_front=0.0, n=4.5, z_low=SHELL_Z)
# 腹面 (藏在殼底下，讓底部是實心的)
ellipsoid("belly", (0, 52, 2.5), (18, 52, 4.5), poles_on_y=False)

# 頭的細節：前角、眉骨、前緣小突起、眼睛
for s_, tag in ((1, "R"), (-1, "L")):
    ellipsoid(f"head_corner_{tag}", (s_ * 30, 101, 9), (5.5, 7.0, 6.0), seg=32, rings=24, poles_on_y=False)
    ellipsoid(f"eye_{tag}", (s_ * 31.5, 90, 9.5), (3.0, 3.6, 3.6), seg=24, rings=16, poles_on_y=False)
tube("brow", [(-23, 103, 15.5), (-11, 105, 16.3), (11, 105, 16.3), (23, 103, 15.5)],
     [2.8, 3.0, 3.0, 2.8], sides=16)
for i, (x, y) in enumerate(((0, 108.5), (6.5, 108), (-6.5, 108))):
    ellipsoid(f"clypeus_{i}", (x, y, 10), (3.0, 3.0, 2.8), seg=24, rings=16, poles_on_y=False)

# ---------------------------------------------------------------- 大顎：外弓、尖端內鉤、內側兩顆齒
for s_, tag in ((1, "R"), (-1, "L")):
    mand = [(13, 97, 6), (18, 106, 6.5), (24, 115, 7), (26, 125, 7), (24, 135, 6.8), (18, 142, 6.5), (12, 145, 6.5)]
    tube(f"mandible_{tag}", [(s_ * x, y, z) for x, y, z in mand],
         [10.0, 10.5, 9.8, 8.4, 6.8, 5.2, 4.0], sides=28, squash_z=0.8)
    ellipsoid(f"mandible_tip_{tag}", (s_ * 12, 145, 6.5), (3.9, 3.9, 3.2), seg=24, rings=16, poles_on_y=False)
    tube(f"tooth_a_{tag}", [(s_ * 24, 126, 6.6), (s_ * 18, 131, 6.6), (s_ * 12.5, 135, 6.6)],
         [5.5, 4.0, 2.7], sides=20, squash_z=0.85)
    foot(f"tooth_a_tip_{tag}", (s_ * 12.5, 135, 6.6), 2.7)
    tube(f"tooth_b_{tag}", [(s_ * 23.5, 113, 6.6), (s_ * 18.5, 116.5, 6.6), (s_ * 13.5, 119, 6.6)],
         [4.8, 3.5, 2.4], sides=20, squash_z=0.85)
    foot(f"tooth_b_tip_{tag}", (s_ * 13.5, 119, 6.6), 2.4)

# ---------------------------------------------------------------- 觸角：從頭側往外橫掃、圓頭
for s_, tag in ((1, "R"), (-1, "L")):
    ant = [(29, 102, 7), (38, 104, 7), (47, 109, 7)]
    tube(f"antenna_{tag}", [(s_ * x, y, z) for x, y, z in ant], [3.3, 2.9, 2.6], sides=16)
    foot(f"antenna_club_{tag}", (s_ * 47, 109, 7), 4.3)

# ---------------------------------------------------------------- 腳：從殼底下的中線長出，貼地往外伸
legs = {
    "front": [(5, 70, 3.2), (20, 70, 3.4), (34, 68, 3.4), (40, 60, 3.4), (41, 49, 3.4)],
    "mid":   [(5, 44, 3.2), (20, 44, 3.4), (32, 42, 3.4), (40, 35, 3.4), (44, 26, 3.4)],
    "hind":  [(5, 22, 3.2), (18, 19, 3.4), (27, 13, 3.4), (32, 3, 3.4), (34, -8, 3.4)],
}
for name, path in legs.items():
    for s_, tag in ((1, "R"), (-1, "L")):
        tube(f"leg_{name}_{tag}", [(s_ * x, y, z) for x, y, z in path],
             [4.6, 4.6, 4.3, 4.0, 3.6], sides=20)
        x, y, z = path[-1]
        foot(f"foot_{name}_{tag}", (s_ * x, y, z), 4.0)

# ---------------------------------------------------------------- 合併 + 融成一體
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

# 柔順化
sm = beetle.modifiers.new("smooth", "SMOOTH")
sm.factor = 0.6
sm.iterations = 12
bpy.ops.object.modifier_apply(modifier=sm.name)

# 底面切平 (Z=0) 並封口
bm = bmesh.new()
bm.from_mesh(beetle.data)
geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
res = bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-4, plane_co=(0, 0, 0),
                             plane_no=(0, 0, 1), clear_inner=True)
cut_edges = [e for e in res["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
bm.to_mesh(beetle.data)
bm.free()
for p in beetle.data.polygons:
    p.use_smooth = True
beetle.data.update()

# 把物件原點移到底面中心
bbox = [beetle.matrix_world @ Vector(c) for c in beetle.bound_box]
cx = (min(v.x for v in bbox) + max(v.x for v in bbox)) / 2
cy = (min(v.y for v in bbox) + max(v.y for v in bbox)) / 2
beetle.data.transform(__import__("mathutils").Matrix.Translation((-cx, -cy, 0)))
beetle.data.transform(__import__("mathutils").Matrix.Scale(FINAL_SCALE, 4))
beetle.data.update()

xs = [v.co.x for v in beetle.data.vertices]
ys = [v.co.y for v in beetle.data.vertices]
zs = [v.co.z for v in beetle.data.vertices]
dims = Vector((max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)))
print(f"尺寸 (mm): 寬 {dims.x:.1f} x 長 {dims.y:.1f} x 高 {dims.z:.1f}")
print(f"三角面數: {len(beetle.data.polygons)}")

# ---------------------------------------------------------------- 材質 (只用來預覽)
mat = bpy.data.materials.new("shell")
mat.use_nodes = True
bsdf = mat.node_tree.nodes["Principled BSDF"]
bsdf.inputs["Base Color"].default_value = (0.018, 0.010, 0.008, 1)
bsdf.inputs["Roughness"].default_value = 0.35
bsdf.inputs["Specular IOR Level"].default_value = 0.35
beetle.data.materials.append(mat)

# ---------------------------------------------------------------- 匯出
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "beetle.blend"))
import struct

me = beetle.data
me.calc_loop_triangles()
with open(os.path.join(OUT, "beetle.stl"), "wb") as f:
    f.write(b"Stag beetle popsicle model (mm)".ljust(80, b" "))
    f.write(struct.pack("<I", len(me.loop_triangles)))
    for t in me.loop_triangles:
        n = t.normal
        f.write(struct.pack("<3f", n.x, n.y, n.z))
        for vi in t.vertices:
            c = me.vertices[vi].co
            f.write(struct.pack("<3f", c.x, c.y, c.z))
        f.write(b"\0\0")

# ---------------------------------------------------------------- 預覽渲染
if "--no-render" in sys.argv:
    sys.exit(0)

ground_me = bpy.data.meshes.new("ground")
bpy.ops.mesh.primitive_plane_add(size=4000, location=(0, 0, -0.01))
ground = bpy.context.active_object
gm = bpy.data.materials.new("ground")
gm.use_nodes = True
gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.55, 0.6, 0.5, 1)
gm.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.8
ground.data.materials.append(gm)

world = bpy.data.worlds.new("w")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.9, 0.93, 0.95, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6


def add_light(name, kind, loc, energy, size=None):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = energy
    if size:
        ld.size = size
    lo = bpy.data.objects.new(name, ld)
    lo.location = loc
    scene.collection.objects.link(lo)
    d = Vector((0, 0, 20)) - Vector(loc)
    lo.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


add_light("key", "AREA", (-120, 40, 220), 2.5e6, 160)
add_light("fill", "AREA", (140, 60, 120), 8e5, 160)
add_light("rim", "AREA", (0, 260, 80), 8e5, 120)

cam_d = bpy.data.cameras.new("cam")
cam = bpy.data.objects.new("cam", cam_d)
scene.collection.objects.link(cam)
scene.camera = cam

scene.render.engine = "CYCLES"
scene.cycles.samples = 64
scene.cycles.use_denoising = False
scene.render.resolution_x = 1200
scene.render.resolution_y = 1200
scene.view_settings.view_transform = "Filmic" if "Filmic" in \
    bpy.types.ColorManagedViewSettings.bl_rna.properties["view_transform"].enum_items.keys() else "Standard"


def shoot(name, loc, target, lens, ortho=None):
    cam.location = loc
    cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    cam_d.lens = lens
    if ortho:
        cam_d.type = "ORTHO"
        cam_d.ortho_scale = ortho
    else:
        cam_d.type = "PERSP"
    scene.render.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True)


shoot("preview_top.png", (0, 0, 400), (0, 0, 0), 50, ortho=130)
shoot("preview_angle.png", (80, 120, 75), (0, 2, 5), 45)
shoot("preview_side.png", (140, -30, 22), (0, 3, 6), 50)
print("完成")

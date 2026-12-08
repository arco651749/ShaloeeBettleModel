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

OUT = os.path.dirname(os.path.abspath(__file__))
VOXEL = 0.55  # 融合網格的精細度 (mm)，越小越細但越慢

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
def ellipsoid(name, center, scale, seg=64, rings=48, poles_on_y=True, mod=None):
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
        if mod:
            mod(v)
        v.co += Vector(center)
    return new_obj(name, bm)


def rounded_block(name, center, size, taper_front=0.0, taper_back=0.0, bevel=0.35):
    """圓角方塊 (前胸用)。size = 半寬/半長/半高；taper 讓前/後端變窄。"""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=6, use_grid_fill=True)
    sx, sy, sz = size
    for v in bm.verts:
        x, y, z = v.co
        # 把方塊推向圓角 (superellipsoid 風格)
        n = Vector((x, y, z))
        r = max(abs(x), abs(y), abs(z))
        l = n.length
        if l > 0:
            k = (1 - bevel) + bevel * (r / l)
            v.co = n * k
        yy = v.co.y
        if yy > 0:
            v.co.x *= 1 - taper_front * yy
        else:
            v.co.x *= 1 - taper_back * (-yy)
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
        v.co += Vector(center)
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


# ---------------------------------------------------------------- 身體
# 鞘翅 (橢圓亮面背甲)，中央刻一條縫
def elytra_groove(v):
    if v.co.z > 2 and v.co.y < 33 * 1.0 + 20 and abs(v.co.x) < 1.6:
        depth = 0.9 * (1 - abs(v.co.x) / 1.6) ** 1.5
        v.co.z -= depth


ellipsoid("elytra", (0, 34, 0), (25, 36, 15), seg=96, rings=72, mod=elytra_groove)

# 後胸 (前胸後面那條橫帶)
rounded_block("thorax_rear", (0, 75, 0), (26, 13, 11.5), taper_front=0.0, bevel=0.75)
# 前胸背板 (大塊，往頭部變窄)
rounded_block("pronotum", (0, 97, 0), (25, 15, 11.5), taper_front=0.02, bevel=0.78)
# 頭
ellipsoid("head", (0, 113, 0), (13.5, 7.5, 7.5), poles_on_y=False)

# ---------------------------------------------------------------- 大顎 (左右對稱)
for s, tag in ((1, "R"), (-1, "L")):
    mand = [(7, 114, 4), (11, 121, 4.5), (15, 130, 4.5), (15.5, 140, 4.2),
            (12, 148, 4), (6.5, 151, 3.8)]
    tube(f"mandible_{tag}", [(s * x, y, z) for x, y, z in mand],
         [7.2, 6.4, 5.4, 4.2, 3.2, 2.5], sides=28, squash_z=0.85)
    # 大顎內側的齒
    tooth = ellipsoid(f"tooth_{tag}", (s * 9.5, 131, 3.5), (4.5, 5.0, 3.8), seg=24, rings=16,
                      poles_on_y=False)

# ---------------------------------------------------------------- 觸角 (做粗，方便脫模)
for s, tag in ((1, "R"), (-1, "L")):
    ant = [(12, 109, 3.4), (20, 111, 3.6), (28, 115, 3.8), (33, 121, 4.0)]
    tube(f"antenna_{tag}", [(s * x, y, z) for x, y, z in ant], [3.0, 2.8, 2.5, 2.2], sides=14)

# ---------------------------------------------------------------- 腳 (三對)
legs = {
    "front": [(18, 87, 4), (28, 89, 4.2), (36, 93, 4.2), (40, 99, 4)],
    "mid":   [(18, 52, 4), (28, 50, 4.2), (36, 45, 4.2), (40, 36, 4)],
    "hind":  [(16, 26, 4), (28, 23, 4.2), (38, 18, 4.2), (45, 9, 4)],
}
for name, path in legs.items():
    for s, tag in ((1, "R"), (-1, "L")):
        tube(f"leg_{name}_{tag}", [(s * x, y, z) for x, y, z in path],
             [5.0, 4.2, 3.6, 2.8], sides=18, squash_z=1.0)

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

dims = beetle.dimensions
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
bpy.ops.mesh.primitive_plane_add(size=600, location=(0, 0, -0.01))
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


shoot("preview_top.png", (0, 5, 400), (0, 5, 0), 50, ortho=190)
shoot("preview_angle.png", (120, -170, 150), (0, 40, 0), 50)
print("完成")

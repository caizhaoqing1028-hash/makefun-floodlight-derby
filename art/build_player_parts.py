# Floodlight Derby — builds the footballers' body parts (and a terrace fan) in Blender, smooths
# them with a Subdivision Surface modifier and writes game/assets/player-parts.bin, which
# game/src/model-library.js reads. Every shape is lofted here from elliptical cross-sections:
# no downloaded models. Run inside Blender:
#   exec(compile(open(r"<repo>/art/build_player_parts.py").read(), "build_player_parts", "exec"))
# Coordinates are the game's (three.js): y up, the body faces +z; each part's origin is the joint
# the game's rig turns it about (see player-model.js).
import math
import os
import struct

import bpy

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) if "__file__" in globals() else r"E:\赏金猎人\soccer-game"
OUT = os.path.join(REPO, "game", "assets", "player-parts.bin")


def ring(cx, cy, cz, hx, hz, n=20, power=2.0, axis="y"):
    """An elliptical (or squarish, power > 2) cross-section of n points around (cx, cy, cz)."""
    pts = []
    for i in range(n):
        a = 2 * math.pi * i / n
        c, s = math.cos(a), math.sin(a)
        u = math.copysign(abs(c) ** (2 / power), c) * hx
        v = math.copysign(abs(s) ** (2 / power), s) * hz
        if axis == "y":
            pts.append((cx + u, cy, cz + v))
        else:  # rings across the z axis (shoes): u across x, v up y
            pts.append((cx + u, cy + v, cz))
    return pts


def loft(rings, cap_start=None, cap_end=None):
    """Join rings into a tube of quads, closing each end with a fan to a cap point."""
    verts, faces = [], []
    n = len(rings[0])
    for r in rings:
        verts.extend(r)
    for k in range(len(rings) - 1):
        a, b = k * n, (k + 1) * n
        for i in range(n):
            j = (i + 1) % n
            faces.append((a + i, a + j, b + j, b + i))
    if cap_start is not None:
        c = len(verts)
        verts.append(cap_start)
        for i in range(n):
            faces.append((c, (i + 1) % n, i))
    if cap_end is not None:
        c = len(verts)
        verts.append(cap_end)
        base = (len(rings) - 1) * n
        for i in range(n):
            faces.append((c, base + i, base + (i + 1) % n))
    return verts, faces


def merge(*parts):
    verts, faces = [], []
    for v, f in parts:
        off = len(verts)
        verts.extend(v)
        faces.extend(tuple(i + off for i in face) for face in f)
    return verts, faces


def ellipsoid(cx, cy, cz, rx, ry, rz, rows=10, n=16, shape=None):
    """A lofted ellipsoid; shape(x, y, z) may push each vertex for faces and jaws."""
    rings = []
    for k in range(1, rows):
        t = math.pi * k / rows
        y = cy + ry * math.cos(t)
        r = math.sin(t)
        rings.append(ring(cx, y, cz, rx * r, rz * r, n))
    v, f = loft(rings, cap_start=(cx, cy + ry, cz), cap_end=(cx, cy - ry, cz))
    if shape:
        v = [shape(*p) for p in v]
    # The tube runs top to bottom, so flip the winding to face outward.
    f = [tuple(reversed(face)) for face in f]
    return v, f


# ---- the parts ---------------------------------------------------------------------------

def torso():
    # Waist to shoulders: a squarish section that widens into the chest and the shoulders.
    rows = [
        (0.00, 0.190, 0.125, 0.000), (0.10, 0.198, 0.130, 0.004), (0.22, 0.215, 0.140, 0.010),
        (0.34, 0.245, 0.152, 0.016), (0.46, 0.282, 0.150, 0.008), (0.54, 0.300, 0.132, -0.004),
        (0.60, 0.250, 0.110, -0.010), (0.645, 0.140, 0.085, -0.008),
    ]
    rings = [ring(0, y, z, hx, hz, 24, 2.6) for (y, hx, hz, z) in rows]
    return loft(rings, cap_start=(0, -0.02, 0), cap_end=(0, 0.665, -0.005))


def shorts():
    rows = [(-0.20, 0.235, 0.150), (-0.08, 0.240, 0.152), (0.04, 0.225, 0.145), (0.14, 0.205, 0.135)]
    rings = [ring(0, y, 0, hx, hz, 22, 2.4) for (y, hx, hz) in rows]
    return loft(rings, cap_start=(0, -0.22, 0), cap_end=(0, 0.15, 0))


def tube(profile, n=16, cap_top=True, cap_bottom=True, squash=1.0, forward=None):
    """A limb segment along -y from its joint: profile is [(y, radius)], top first."""
    rings = []
    for (y, r) in profile:
        dz = forward(y) if forward else 0.0
        rings.append(ring(0, y, dz, r, r * squash, n))
    top = (0, profile[0][0] + profile[0][1] * 0.6, 0) if cap_top else None
    bottom = (0, profile[-1][0] - profile[-1][1] * 0.5, 0) if cap_bottom else None
    v, f = loft(rings, cap_start=top, cap_end=bottom)
    f = [tuple(reversed(face)) for face in f]
    return v, f


def thigh_shorts():
    return tube([(0.02, 0.118), (-0.10, 0.122), (-0.22, 0.126), (-0.25, 0.124)])


def thigh_skin():
    calf = lambda y: 0.012 * math.sin((y + 0.2) / 0.27 * math.pi)
    return tube([(-0.20, 0.090), (-0.28, 0.088), (-0.38, 0.078), (-0.47, 0.068)], forward=calf)


def shin_sock():
    calf = lambda y: -0.018 * math.sin(min(1.0, max(0.0, -y / 0.25)) * math.pi)
    return tube([(0.02, 0.068), (-0.08, 0.074), (-0.18, 0.068), (-0.30, 0.052), (-0.42, 0.044)], forward=calf)


def boot():
    # Heel to toe along +z, sole flat at y = -0.52.
    rows = [(-0.075, 0.044, 0.050, -0.462), (-0.04, 0.052, 0.058, -0.462), (0.03, 0.056, 0.048, -0.472),
            (0.10, 0.056, 0.038, -0.482), (0.16, 0.046, 0.030, -0.490), (0.195, 0.030, 0.022, -0.498)]
    rings = [ring(0, y, z, hx, hy, 16, 2.6, axis="z") for (z, hx, hy, y) in rows]
    v, f = loft(rings, cap_start=(0, -0.462, -0.085), cap_end=(0, -0.500, 0.205))
    v = [(x, max(y, -0.52), z) for (x, y, z) in v]
    return v, f


def arm_sleeve():
    return tube([(0.04, 0.090), (-0.04, 0.094), (-0.12, 0.088), (-0.17, 0.084)])


def arm_skin():
    return tube([(-0.15, 0.064), (-0.25, 0.060), (-0.36, 0.052)])


def forearm():
    v1, f1 = tube([(0.02, 0.054), (-0.10, 0.052), (-0.22, 0.040), (-0.27, 0.036)], cap_bottom=False)
    hand = [ring(0, y, 0.005, hx, hz, 16, 2.4) for (y, hx, hz) in
            [(-0.27, 0.036, 0.026), (-0.31, 0.048, 0.024), (-0.36, 0.046, 0.022), (-0.39, 0.030, 0.018)]]
    v2, f2 = loft(hand, cap_end=(0, -0.405, 0.005))
    f2 = [tuple(reversed(face)) for face in f2]
    return merge((v1, f1), (v2, f2))


def glove():
    hand = [ring(0, y, 0.005, hx, hz, 16, 2.4) for (y, hx, hz) in
            [(-0.25, 0.050, 0.040), (-0.30, 0.066, 0.036), (-0.36, 0.064, 0.032), (-0.41, 0.044, 0.026)]]
    v, f = loft(hand, cap_start=(0, -0.24, 0.005), cap_end=(0, -0.43, 0.005))
    f = [tuple(reversed(face)) for face in f]
    return v, f


def head():
    def face(x, y, z):
        # Jaw: narrower and forward below the cheeks; brow ridge; flatter back of the head.
        if y < -0.02:
            k = min(1.0, (-0.02 - y) / 0.12)
            x *= 1 - 0.22 * k
            z += 0.018 * k if z > 0 else 0
        if z < 0:
            z *= 0.94
        if 0.02 < y < 0.07 and z > 0.1:
            z += 0.008
        return (x, y, z)
    skull = ellipsoid(0, 0.0, 0.0, 0.142, 0.172, 0.158, rows=12, n=20, shape=face)
    nose = tube([(0.035, 0.016), (-0.01, 0.022), (-0.035, 0.024)], n=10, squash=0.9)
    nose = ([(x, y, z + 0.158) for (x, y, z) in nose[0]], nose[1])
    ears = []
    for s in (-1, 1):
        e = ellipsoid(s * 0.142, 0.005, -0.005, 0.018, 0.045, 0.03, rows=6, n=10)
        ears.append(e)
    return merge(skull, nose, *ears)


def hair_short():
    def cut(x, y, z):
        # Trim the cap above the brow at the front and down to the nape at the back.
        lim = 0.045 if z > 0.05 else (-0.06 if z < -0.03 else 0.0)
        return (x, max(y, lim), z)
    return ellipsoid(0, 0.012, -0.008, 0.152, 0.178, 0.165, rows=12, n=20, shape=cut)


def hair_afro():
    def cut(x, y, z):
        lim = 0.05 if z > 0.06 else -0.02
        return (x, max(y, lim), z)
    return ellipsoid(0, 0.06, -0.02, 0.2, 0.19, 0.2, rows=12, n=20, shape=cut)


def hair_bun():
    cap = hair_short()
    bun = ellipsoid(0, 0.13, -0.15, 0.06, 0.055, 0.055, rows=8, n=12)
    return merge(cap, bun)


def neck():
    return tube([(0.10, 0.062), (0.0, 0.066), (-0.04, 0.07)])


def skirt():
    rings = [ring(0, y, 0, hx, hz, 22, 2.2) for (y, hx, hz) in
             [(0.10, 0.20, 0.13), (0.0, 0.25, 0.18), (-0.12, 0.32, 0.25), (-0.18, 0.34, 0.27)]]
    v, f = loft(rings)
    inner = [tuple(reversed(face)) for face in f]
    return v, f + inner


def pompom():
    v, f = ellipsoid(0, 0, 0, 0.11, 0.11, 0.11, rows=8, n=12,
                     shape=lambda x, y, z: (x * (1 + 0.25 * math.sin(9 * y + 7 * z)), y * (1 + 0.25 * math.sin(11 * x)), z))
    return v, f


def eyes():
    parts = []
    for s in (-1, 1):
        parts.append(ellipsoid(s * 0.05, 0.022, 0.138, 0.022, 0.017, 0.012, rows=6, n=10))
    return merge(*parts)


def brows():
    parts = []
    for s in (-1, 1):
        parts.append(ellipsoid(s * 0.052, 0.06, 0.140, 0.032, 0.009, 0.012, rows=4, n=8))
    return merge(*parts)


def torus(cx, cy, cz, radius, tube_r, n=20, m=8, axis="y", squash=1.0):
    """A ring (cuffs, sock bands, scarves): rings of a small circle swept round a big one."""
    rings = []
    for i in range(n + 1):
        a = 2 * math.pi * i / n
        ca, sa = math.cos(a), math.sin(a)
        pts = []
        for j in range(m):
            b = 2 * math.pi * j / m
            r = radius + tube_r * math.cos(b)
            h = tube_r * math.sin(b)
            if axis == "y":
                pts.append((cx + r * ca, cy + h, cz + r * sa * squash))
            else:
                pts.append((cx + h, cy + r * ca, cz + r * sa))
        rings.append(pts)
    return loft(rings)


def cuff():
    return torus(0, -0.165, 0, 0.086, 0.014, n=16, m=6)


def sock_band():
    return torus(0, -0.02, 0.0, 0.07, 0.016, n=16, m=6)


def sole():
    rows = [(-0.08, 0.046), (-0.02, 0.054), (0.08, 0.056), (0.16, 0.046), (0.205, 0.028)]
    rings = [ring(0, -0.515, z, hx, 0.012, 12, 3.0, axis="z") for (z, hx) in rows]
    return loft(rings, cap_start=(0, -0.515, -0.085), cap_end=(0, -0.515, 0.212))


# ---- the terrace supporter, in parts the game colours separately ----------------------------

def fan_shirt():
    rows = [(0.30, 0.17, 0.11), (0.42, 0.18, 0.115), (0.56, 0.20, 0.12), (0.66, 0.215, 0.115), (0.73, 0.16, 0.09)]
    rings = [ring(0, y, 0, hx, hz, 10, 2.6) for (y, hx, hz) in rows]
    return loft(rings, cap_start=(0, 0.28, 0), cap_end=(0, 0.76, 0))


def fan_skin():
    neck = tube([(0.80, 0.045), (0.74, 0.05)], n=8)
    head = ellipsoid(0, 0.9, 0.0, 0.1, 0.12, 0.11, rows=6, n=8)
    nose = ellipsoid(0, 0.885, 0.105, 0.018, 0.026, 0.02, rows=3, n=5)
    return merge(neck, head, nose)


def fan_hair():
    def cut(x, y, z):
        lim = 0.93 if z > 0.04 else 0.86
        return (x, max(y, lim), z)
    return ellipsoid(0, 0.915, -0.01, 0.108, 0.125, 0.118, rows=6, n=8, shape=cut)


def fan_scarf():
    return torus(0, 0.755, 0.0, 0.1, 0.035, n=10, m=4)


def fan_legs():
    legs = []
    for s in (-1, 1):
        v, f = tube([(0.32, 0.085), (0.16, 0.075), (0.0, 0.065)], n=6)
        legs.append(([(x + s * 0.09, y, z) for (x, y, z) in v], f))
    return merge(*legs)


def fan_arm_sleeves():
    arms = []
    for s in (-1, 1):
        v, f = tube([(0.0, 0.058), (-0.12, 0.054), (-0.24, 0.05)], n=6)
        arms.append(([(x + s * 0.24, y + 0.68, z) for (x, y, z) in v], f))
    return merge(*arms)


def fan_arm_hands():
    arms = []
    for s in (-1, 1):
        v, f = tube([(-0.22, 0.042), (-0.36, 0.038), (-0.44, 0.04)], n=6)
        arms.append(([(x + s * 0.24, y + 0.68, z) for (x, y, z) in v], f))
    return merge(*arms)


def fan_body():
    # A terrace supporter, standing: torso with shirt, head; arms are a separate part.
    body = merge(
        tube([(0.70, 0.17), (0.58, 0.20), (0.40, 0.19), (0.24, 0.17), (0.10, 0.15)], n=8, squash=0.75),
        ellipsoid(0, 0.86, 0.0, 0.11, 0.13, 0.12, rows=6, n=8),
    )
    return body


def fan_arms():
    arms = []
    for s in (-1, 1):
        v, f = tube([(0.0, 0.055), (-0.2, 0.05), (-0.42, 0.045)], n=8)
        v = [(x + s * 0.22, y + 0.66, z) for (x, y, z) in v]
        arms.append((v, f))
    return merge(*arms)


PARTS = {
    "torso": (torso, 1), "shorts": (shorts, 1), "thigh_shorts": (thigh_shorts, 1), "thigh_skin": (thigh_skin, 1),
    "shin_sock": (shin_sock, 1), "boot": (boot, 1), "arm_sleeve": (arm_sleeve, 1), "arm_skin": (arm_skin, 1),
    "forearm": (forearm, 1), "glove": (glove, 1), "head": (head, 1), "hair_short": (hair_short, 1),
    "hair_afro": (hair_afro, 1), "hair_bun": (hair_bun, 1), "neck": (neck, 1), "skirt": (skirt, 1),
    "pompom": (pompom, 1), "fan_body": (fan_body, 0), "fan_arms": (fan_arms, 0),
    "eyes": (eyes, 0), "brows": (brows, 0), "cuff": (cuff, 0), "sock_band": (sock_band, 0), "sole": (sole, 0),
    "fan_shirt": (fan_shirt, 0), "fan_skin": (fan_skin, 0), "fan_hair": (fan_hair, 0), "fan_scarf": (fan_scarf, 0),
    "fan_legs": (fan_legs, 0), "fan_arm_sleeves": (fan_arm_sleeves, 0), "fan_arm_hands": (fan_arm_hands, 0),
}


def to_blender(p):
    x, y, z = p
    return (x, -z, y)


def build_object(name, verts, faces, levels):
    mesh = bpy.data.meshes.new("fd_" + name)
    mesh.from_pydata([to_blender(v) for v in verts], [], faces)
    mesh.validate()
    # Make every face point outward: compare each face normal with the way out from the middle.
    cx = sum(v.co.x for v in mesh.vertices) / len(mesh.vertices)
    cy = sum(v.co.y for v in mesh.vertices) / len(mesh.vertices)
    cz = sum(v.co.z for v in mesh.vertices) / len(mesh.vertices)
    inward = sum(1 for p in mesh.polygons
                 if (p.center.x - cx) * p.normal.x + (p.center.y - cy) * p.normal.y + (p.center.z - cz) * p.normal.z < 0)
    if inward > len(mesh.polygons) / 2 and name != "skirt":
        mesh.flip_normals()
    obj = bpy.data.objects.new("fd_" + name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if levels:
        mod = obj.modifiers.new("smooth", "SUBSURF")
        mod.levels = levels
        mod.render_levels = levels
    for poly in mesh.polygons:
        poly.use_smooth = True
    return obj


def export_object(obj):
    """Triangles of the evaluated (smoothed) mesh with per-vertex normals, in game coordinates."""
    deps = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(deps)
    mesh = ev.to_mesh()
    mesh.calc_loop_triangles()
    pos = [(v.co.x, v.co.z, -v.co.y) for v in mesh.vertices]
    nor = [(v.normal.x, v.normal.z, -v.normal.y) for v in mesh.vertices]
    tris = [tuple(t.vertices) for t in mesh.loop_triangles]
    ev.to_mesh_clear()
    return pos, nor, tris


def main():
    for obj in [o for o in bpy.data.objects if o.name.startswith("fd_")]:
        bpy.data.objects.remove(obj, do_unlink=True)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    blob = bytearray(b"FDP1")
    blob += struct.pack("<I", len(PARTS))
    report = []
    for i, (name, (fn, levels)) in enumerate(PARTS.items()):
        verts, faces = fn()
        obj = build_object(name, verts, faces, levels)
        obj.location.x = (i % 10) * 0.8
        obj.location.y = (i // 10) * 1.2
        bpy.context.view_layer.update()
        obj_loc = obj.location.copy()
        obj.location = (0, 0, 0)
        bpy.context.view_layer.update()
        pos, nor, tris = export_object(obj)
        obj.location = obj_loc
        assert len(pos) < 65536, name
        key = name.encode("ascii")
        blob += struct.pack("<B", len(key)) + key
        blob += struct.pack("<II", len(pos), len(tris) * 3)
        for p in pos:
            blob += struct.pack("<3f", *p)
        for n in nor:
            blob += struct.pack("<3f", *n)
        for t in tris:
            blob += struct.pack("<3H", *t)
        if len(blob) % 4:
            blob += b"\0" * (4 - len(blob) % 4)
        report.append(f"{name}: {len(pos)} verts, {len(tris)} tris")
    with open(OUT, "wb") as fh:
        fh.write(blob)
    report.append(f"wrote {OUT} ({len(blob)} bytes)")
    return "\n".join(report)


RESULT = main()
print(RESULT)

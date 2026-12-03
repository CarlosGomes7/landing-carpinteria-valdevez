"""Biblioteca de herrajes en centímetros. Con Blender crea la escena editable; con Python exporta el mismo GLB."""
import json
import math
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GLB = ROOT / "dist/puertas/modelos/herrajes-v1.glb"
METAL, LENS = 0, 1


def loft(rings, material=METAL):
    """Une secciones de igual número de puntos. Normales suaves y tapas independientes."""
    sides = len(rings[0])
    points = [p for ring in rings for p in ring]
    triangles = []
    for row in range(len(rings) - 1):
        for i in range(sides):
            a = row * sides + i
            b = row * sides + (i + 1) % sides
            triangles.extend(((a, b, b + sides), (a, b + sides, a + sides)))
    for end, reverse in ((0, True), (-1, False)):
        ring = rings[end]
        center = len(points)
        points.append(tuple(sum(p[k] for p in ring) / sides for k in range(3)))
        points.extend(ring)
        for i in range(sides):
            a, b = center + 1 + i, center + 1 + (i + 1) % sides
            triangles.append((center, b, a) if reverse else (center, a, b))
    return points, triangles, material


def turned(profile, offset=(0, 0, 0), material=METAL):
    x, y, z = offset
    angles = [2 * math.pi * i / 40 for i in range(40)]
    return loft([[(x + r * math.cos(a), y + r * math.sin(a), z + depth) for a in angles]
                 for depth, r in profile], material)


def grip(axis, sections):
    # El perfil oval sigue el cuerpo de la pieza y se estrecha en los extremos.
    angles = [2 * math.pi * i / 20 for i in range(20)]
    rings = []
    for pos, depth, r, rz in sections:
        if axis == "x":
            rings.append([(pos, r * math.cos(a), depth + rz * math.sin(a)) for a in angles])
        else:
            rings.append([(r * math.cos(a), pos, depth - rz * math.sin(a)) for a in angles])
    return loft(rings)


rose = turned([(0, 2.45), (.12, 2.7), (.5, 2.7), (.69, 2.55), (.72, 1.25)])
stem = turned([(.60, 1.12), (.85, 1.16), (3.9, 1.04), (4.65, .92)])
keyhole = turned([(0, 1.42), (.16, 1.60), (.42, 1.55)], (0, -7, 0))
slot = grip("y", [(-7.65, .48, .18, .10), (-6.45, .48, .18, .10)])
slot = (*slot[:2], LENS)
models = {
    "manilla": [rose, stem, keyhole, slot, grip("x", [
        (-1.0, 4.6, .58, .57), (-.55, 4.7, 1.06, .92), (1.7, 4.85, 1.08, .97),
        (4.6, 5.05, .85, 1.03), (9.7, 5.28, .91, 1.11), (11.8, 5.23, 1, 1.12),
        (12.45, 5.08, .75, .88), (12.68, 5.02, .32, .39)])],
    "pomo": [turned([(0, 3.06), (.16, 3.38), (.48, 3.42), (.68, 3.25), (.78, 2.30),
                     (.91, 1.51), (1.25, 1.16), (2.05, 1.15), (2.55, 1.58),
                     (3.02, 2.24), (3.75, 2.67), (4.55, 2.79), (5.26, 2.69),
                     (5.87, 2.33), (6.27, 1.57), (6.47, .72), (6.49, .16)])],
    "tirador_barra": [grip("y", [(-.5, 5.3, 1.12, 1.12), (-.495, 5.3, 1.28, 1.28),
                                  (.495, 5.3, 1.28, 1.28), (.5, 5.3, 1.12, 1.12)])],
    "tirador_pie": [turned([(0, 1.48), (.2, 1.63), (.55, 1.55), (.70, 1.08), (4.78, 1.08)])],
    "bisagra": [grip("y", [(p, .27, r, r) for p, r in (
        (-4.5, .44), (-4.4, .56), (-1.6, .56), (-1.51, .43), (-1.40, .56),
        (1.40, .56), (1.51, .43), (1.6, .56), (4.4, .56), (4.5, .44))])],
    "mirilla": [turned([(0, 1.04), (.13, 1.19), (.31, 1.16), (.44, .88), (.49, .66)]),
                turned([(.45, .64), (.56, .56), (.62, .28), (.63, .08)], material=LENS)],
}


def normals(points, faces):
    result = [[0., 0., 0.] for _ in points]
    for face in faces:
        a, b, c = (points[i] for i in face)
        u = [b[j] - a[j] for j in range(3)]
        v = [c[j] - a[j] for j in range(3)]
        n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]
        for i in face:
            for j in range(3):
                result[i][j] += n[j]
    return [tuple(x / (math.hypot(*n) or 1) for x in n) for n in result]


def write_glb():
    blob = bytearray()
    views, accessors, meshes, nodes = [], [], [], []

    def accessor(rows, floats=True, bounds=False):
        size = len(rows[0])
        while len(blob) % 4:
            blob.append(0)
        start = len(blob)
        pack = struct.Struct("<" + ("f" if floats else "H") * size).pack
        for row in rows:
            blob.extend(pack(*row))
        views.append(dict(buffer=0, byteOffset=start, byteLength=len(blob)-start, target=34962 if floats else 34963))
        item = dict(bufferView=len(views)-1, componentType=5126 if floats else 5123,
                    count=len(rows), type="VEC3" if floats else "SCALAR")
        if bounds:
            item.update(min=list(map(min, zip(*rows))), max=list(map(max, zip(*rows))))
        accessors.append(item)
        return len(accessors)-1

    materials = [dict(name="Metal", pbrMetallicRoughness=dict(baseColorFactor=[.55,.55,.55,1], metallicFactor=.88, roughnessFactor=.27)),
                 dict(name="Lente", pbrMetallicRoughness=dict(baseColorFactor=[.018,.027,.03,1], metallicFactor=.2, roughnessFactor=.18))]
    for i, (name, parts) in enumerate(models.items()):
        primitives = []
        for points, faces, material in parts:
            pos = accessor([tuple(x / 100 for x in p) for p in points], bounds=True)
            norm = accessor(normals(points, faces))
            indices = accessor([(j,) for face in faces for j in face], False)
            primitives.append(dict(attributes=dict(POSITION=pos, NORMAL=norm), indices=indices, material=material))
        meshes.append(dict(name=name, primitives=primitives))
        nodes.append(dict(name=name, mesh=i, translation=[i * .19, 0, 0]))
    while len(blob) % 4:
        blob.append(0)
    doc = dict(asset=dict(version="2.0", generator="Carpintería Valdevez"), scene=0,
               scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes, materials=materials,
               accessors=accessors, bufferViews=views, buffers=[dict(byteLength=len(blob))])
    header = json.dumps(doc, separators=(",", ":")).encode()
    header += b" " * (-len(header) % 4)
    GLB.parent.mkdir(parents=True, exist_ok=True)
    GLB.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(header) + len(blob)) +
                    struct.pack("<I4s", len(header), b"JSON") + header +
                    struct.pack("<I4s", len(blob), b"BIN\0") + blob)


def build_in_blender(bpy):
    scene = bpy.data.scenes.new("Herrajes Valdevez")
    scene.unit_settings.system = "METRIC"
    materials = []
    for name, color, metal, rough in [("Metal", (.55,.55,.55,1), .88, .27), ("Lente", (.018,.027,.03,1), .2, .18)]:
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        shader = mat.node_tree.nodes.get("Principled BSDF")
        for key, value in (("Base Color", color), ("Metallic", metal), ("Roughness", rough)):
            shader.inputs[key].default_value = value
        materials.append(mat)
    for i, (name, parts) in enumerate(models.items()):
        vertices, faces, slots = [], [], []
        for points, polygons, slot_id in parts:
            offset = len(vertices)
            vertices.extend((x / 100, -z / 100, y / 100) for x, y, z in points)
            faces.extend(tuple(offset + k for k in face) for face in polygons)
            slots.extend([slot_id] * len(polygons))
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(vertices, [], faces)
        for mat in materials:
            mesh.materials.append(mat)
        for poly, slot_id in zip(mesh.polygons, slots):
            poly.material_index, poly.use_smooth = slot_id, True
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        scene.collection.objects.link(obj)
        obj.location.x = i * .19
    scenes = {scene}
    sample = ROOT / "scripts/modelos/muestra-v46.glb"
    if sample.exists():
        studio = bpy.data.scenes.new("Puerta V46")
        studio.unit_settings.system = "METRIC"
        bpy.context.window.scene = studio
        bpy.ops.import_scene.gltf(filepath=str(sample))
        scenes.add(studio)
    else:
        bpy.context.window.scene = scene
    out = ROOT / "scripts/modelos/puertas-valdevez.blend"
    bpy.data.libraries.write(str(out), scenes, fake_user=True, compress=True)


if __name__ == "__main__":
    write_glb()
    if "bpy" in sys.modules or "blender" in Path(sys.executable).stem.lower():
        import bpy
        build_in_blender(bpy)

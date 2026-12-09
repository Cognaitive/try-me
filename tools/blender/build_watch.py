"""Build one watch mesh from the photo reader and export a GLB.

Run with:
  blender --background --python tools/blender/build_watch.py -- spec.json out.glb

The spec is the watch the photos described. A missing case back or lock stays plain metal.
The dial and case back images are printed as they were cropped, not redrawn.
"""

import json
import math
import sys

import bpy
from mathutils import Matrix, Vector

CASE_W = 1.22
CASE_D = 0.32
SQUARE_WIDTH = 0.92
SQUARE_ALONG = 0.1
SQUARE_THICK = 0.028


def argv_after_double_dash():
    if "--" not in sys.argv:
        raise SystemExit("missing -- spec.json out.glb")
    args = sys.argv[sys.argv.index("--") + 1 :]
    if len(args) < 2:
        raise SystemExit("missing spec path and output path")
    return args[0], args[1]


def hex_rgba(value):
    text = str(value or "").strip().lstrip("#")
    if len(text) != 6:
        return (0.77, 0.79, 0.82, 1.0)
    try:
        channels = [int(text[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    except ValueError:
        return (0.77, 0.79, 0.82, 1.0)
    return (channels[0], channels[1], channels[2], 1.0)


def set_input(node, names, value):
    for name in names:
        socket = node.inputs.get(name)
        if socket is not None:
            socket.default_value = value
            return


def metal_material(name, color, rough):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    set_input(bsdf, ("Base Color",), hex_rgba(color))
    set_input(bsdf, ("Metallic",), 1.0)
    set_input(bsdf, ("Roughness",), rough)
    return mat


def leather_material(name, color):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    set_input(bsdf, ("Base Color",), hex_rgba(color))
    set_input(bsdf, ("Metallic",), 0.0)
    set_input(bsdf, ("Roughness",), 0.62)
    return mat


def photo_material(name, image_path):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    tex = tree.nodes.new("ShaderNodeTexImage")
    image = bpy.data.images.load(image_path)
    try:
        image.colorspace_settings.name = "sRGB"
    except TypeError:
        pass
    tex.image = image
    emit = tree.nodes.new("ShaderNodeEmission")
    set_input(emit, ("Strength",), 1.0)
    tree.links.new(tex.outputs["Color"], emit.inputs["Color"])
    output = tree.nodes.get("Material Output")
    tree.links.new(emit.outputs["Emission"], output.inputs["Surface"])
    return mat


def activate(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def apply_scale(obj):
    activate(obj)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)


def shade_flat(obj):
    for poly in obj.data.polygons:
        poly.use_smooth = False


def bevel_edges(obj, width):
    import bmesh

    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    if bm.edges:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=width, segments=2, affect="EDGES")
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def add_box(name, size, location, material, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    apply_scale(obj)
    if bevel > 0:
        bevel_edges(obj, bevel)
    shade_flat(obj)
    obj.data.materials.append(material)
    return obj


def add_plane(name, size_x, size_y, location, rotation, material, flip_u=False):
    bpy.ops.mesh.primitive_plane_add(size=1, location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (size_x, size_y, 1)
    apply_scale(obj)
    if flip_u and obj.data.uv_layers:
        for loop in obj.data.uv_layers[0].data:
            loop.uv.x = 1.0 - loop.uv.x
    obj.data.materials.append(material)
    return obj


def add_disc(name, radius, location, rotation, material):
    import bmesh

    bpy.ops.mesh.primitive_circle_add(vertices=72, radius=radius, fill_type="NGON", location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv = bm.loops.layers.uv.new("UVMap")
    span = radius * 2 or 1
    for face in bm.faces:
        for loop in face.loops:
            co = loop.vert.co
            loop[uv].uv = (co.x / span + 0.5, co.y / span + 0.5)
    bm.to_mesh(mesh)
    bm.free()
    shade_flat(obj)
    obj.data.materials.append(material)
    return obj


def case_size(spec):
    kind = spec.get("kind") or "round"
    aspect = float(spec.get("aspect") or 1)
    depth = max(0.7, min(1.4, float(spec.get("depth") or 1)))
    thick = CASE_D * depth
    if kind == "square":
        height = max(1.2, min(1.65, CASE_W * max(1.0, aspect)))
        return kind, CASE_W, height, thick
    if kind == "oval":
        radius = 0.62
        return kind, radius * 2, radius * 2 * max(1.32, min(1.62, aspect)), thick
    radius = 0.74
    return kind, radius * 2, radius * 2, thick


def build_case(spec, material):
    kind, width, height, thick = case_size(spec)
    if kind == "square":
        case = add_box("Case", (width, height, thick), (0, 0, 0), material, bevel=0.09)
    elif kind == "oval":
        bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=width / 2, depth=thick, location=(0, 0, 0))
        case = bpy.context.active_object
        case.name = "Case"
        case.scale = (1, height / width, 1)
        apply_scale(case)
        shade_flat(case)
        case.data.materials.append(material)
    else:
        bpy.ops.mesh.primitive_cylinder_add(vertices=80, radius=width / 2, depth=thick, location=(0, 0, 0))
        case = bpy.context.active_object
        case.name = "Case"
        shade_flat(case)
        case.data.materials.append(material)
    return kind, width, height, thick


def place_face(name, kind, width, height, thick, z, material, image, flip_u):
    rotation = (0, math.pi, 0) if z < 0 else (0, 0, 0)
    if kind == "square":
        face_w = width * (0.76 if z < 0 else 0.72)
        face_h = height * (0.76 if z < 0 else 0.74)
        add_plane(name, face_w, face_h, (0, 0, z), rotation, material, flip_u=flip_u and z < 0)
        return
    radius = min(width, height) * (0.46 if z < 0 else 0.40)
    if image:
        add_disc(name, radius, (0, 0, z), rotation, material)
        if flip_u and z < 0 and bpy.context.active_object.data.uv_layers:
            for loop in bpy.context.active_object.data.uv_layers[0].data:
                loop.uv.x = 1.0 - loop.uv.x
    else:
        add_disc(name, radius, (0, 0, z), rotation, material)


def crown(spec, kind, width, thick, material):
    reach = width / 2 + 0.02
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.07, depth=0.08, location=(reach, 0, 0), rotation=(0, math.pi / 2, 0))
    obj = bpy.context.active_object
    obj.name = "Crown"
    shade_flat(obj)
    obj.data.materials.append(material)
    if kind == "chrono":
        for index, side in enumerate((1, -1)):
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=16,
                radius=0.045,
                depth=0.06,
                location=(reach - 0.01, side * 0.22, 0),
                rotation=(0, math.pi / 2, 0),
            )
            pusher = bpy.context.active_object
            pusher.name = f"Pusher{index}"
            shade_flat(pusher)
            pusher.data.materials.append(material)


def band_points(ry, hug, steps=36):
    entry = ry * 0.99 if hug else max(0.75, ry * 1.01)
    drop = max(0.9, entry * 1.15)
    points = []
    for index in range(steps + 1):
        angle = (index / steps) * math.pi * 0.5
        points.append(Vector((0.0, math.cos(angle) * entry, -0.05 - math.sin(angle) * drop)))
    return points


def walk_curve(points, spacing, start):
    found = []
    travelled = 0.0
    target = start
    previous = points[0]
    for point in points[1:]:
        segment = point - previous
        length = segment.length
        if length < 1e-6:
            previous = point
            continue
        while travelled + length >= target and len(found) < 48:
            mix = (target - travelled) / length
            position = previous.lerp(point, mix)
            found.append((position, segment.normalized()))
            target += spacing
        travelled += length
        previous = point
    return found


def from_three(vector):
    # Blender is Z-up. glTF export turns (x, y, z) into (x, z, -y), which is the photo model's Y-up space.
    return Vector((vector.x, -vector.z, vector.y))


def apply_three(obj, position, x_axis, y_axis, z_axis):
    rotation = Matrix((from_three(x_axis), from_three(y_axis), from_three(z_axis))).transposed().to_4x4()
    obj.matrix_world = Matrix.Translation(from_three(position)) @ rotation


def basis_from_tangent(tangent, outward):
    y_axis = tangent.normalized()
    z_axis = outward.normalized()
    x_axis = y_axis.cross(z_axis)
    if x_axis.length < 1e-6:
        x_axis = Vector((1.0, 0.0, 0.0))
    x_axis.normalize()
    z_axis = x_axis.cross(y_axis).normalized()
    return x_axis, y_axis, z_axis


def spawn(proto, position, tangent, outward, offset=0.0):
    copy = proto.copy()
    bpy.context.collection.objects.link(copy)
    x_axis, y_axis, z_axis = basis_from_tangent(tangent, outward)
    apply_three(copy, position + x_axis * offset, x_axis, y_axis, z_axis)
    return copy


def outward_at(position):
    away = position - Vector((0.0, 0.0, -0.55))
    if away.length < 1e-6:
        away = Vector((0.0, 0.0, -1.0))
    return away.normalized()


def link_prototype(name, across, along, thick, material, bevel):
    obj = add_box(name, (across, along, thick), (0, 0, 8), material, bevel=bevel)
    return obj


def column_widths(width, columns, center_frac):
    if columns == 5:
        gap = width * 0.012
        center = width * 0.22
        side = width * 0.18
        outer = max(0.04, (width - center - side * 2 - gap * 4) / 2)
        side_at = center / 2 + gap + side / 2
        outer_at = side_at + side / 2 + gap + outer / 2
        return [(-outer_at, outer), (-side_at, side), (0, center), (side_at, side), (outer_at, outer)]
    if columns == 3:
        gap = width * 0.01
        center = width * max(0.28, min(0.7, center_frac))
        outer = (width - center - gap * 2) / 2
        if outer < width * 0.1:
            outer = width * 0.12
            center = width - outer * 2 - gap * 2
        step = center / 2 + outer / 2 + gap
        return [(-step, outer), (0, center), (step, outer)]
    return [(0, width * 0.9)]


def build_band(spec, kind, width, height, case_metal, band_metal, center_metal, leather):
    bracelet = spec.get("bracelet") or None
    hug = kind == "square"
    ry = height / 2
    if bracelet and not leather:
        columns = int(bracelet.get("columns") or 1)
        center_frac = float(bracelet.get("centerFrac") or 0.4)
        if kind == "square":
            band_w = CASE_W * SQUARE_WIDTH
            along = SQUARE_ALONG
            thick = SQUARE_THICK
            bevel = 0.003
        else:
            band_w = 0.7 if kind != "oval" else 0.98
            pitch = bracelet.get("pitch")
            along = 0.11 if not pitch else max(0.08, min(0.16, band_w * float(pitch)))
            thick = 0.05 if columns == 3 else 0.03
            bevel = 0.006
        columns = 5 if columns >= 5 else 3 if columns == 3 else 1
        layout = column_widths(band_w, columns, center_frac)
        protos = []
        for offset, across in layout:
            tone = center_metal if abs(offset) < 1e-4 else band_metal
            protos.append((offset, link_prototype(f"Link{len(protos)}", across, along, thick, tone, bevel)))
        points = band_points(ry, hug)
        stations = walk_curve(points, along * 1.04, along * 0.5)
        # Leave the last stretch for the clasp so the links meet the plate.
        if len(stations) > 2:
            stations = stations[:-2]
        for sign in (1, -1):
            for position, tangent in stations:
                placed = Vector((position.x, position.y * sign, position.z))
                turned = Vector((tangent.x, tangent.y * sign, tangent.z))
                away = outward_at(placed)
                for offset, proto in protos:
                    spawn(proto, placed, turned, away, offset)
        for _offset, proto in protos:
            bpy.data.objects.remove(proto, do_unlink=True)
        clasp_z = points[-1].z
        clasp_color = spec.get("claspColor") or spec.get("bandColor")
        clasp_mat = metal_material("Clasp", clasp_color, 0.22)
        clasp = add_box("FixClasp", (band_w * 0.78, 0.22, 0.055), (0, 0, 0), clasp_mat, bevel=0.008)
        apply_three(clasp, Vector((0.0, 0.0, clasp_z)), Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0)), Vector((0.0, 0.0, 1.0)))
        face = spec.get("claspImage")
        if face:
            photo = photo_material("ClaspFace", face)
            plate = add_plane("FixClaspPrint", band_w * 0.7, 0.18, (0, 0, 0), (0, 0, 0), photo, flip_u=True)
            apply_three(plate, Vector((0.0, 0.0, clasp_z - 0.03)), Vector((-1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0)), Vector((0.0, 0.0, -1.0)))
        return clasp
    hide = leather or spec.get("bandColor")
    tone = leather_material("Strap", leather) if leather else metal_material("Mesh", hide, 0.4)
    band_w = CASE_W * SQUARE_WIDTH if kind == "square" else 0.62
    along = 0.16 if leather else 0.035
    thick = 0.04 if leather else 0.012
    proto = link_prototype("StrapBit", band_w, along, thick, tone, 0.004 if leather else 0.001)
    points = band_points(ry, hug)
    stations = walk_curve(points, along * 1.02, along * 0.45)
    for sign in (1, -1):
        for position, tangent in stations:
            placed = Vector((position.x, position.y * sign, position.z))
            turned = Vector((tangent.x, tangent.y * sign, tangent.z))
            spawn(proto, placed, turned, outward_at(placed))
    bpy.data.objects.remove(proto, do_unlink=True)
    return None


def place_fixed_caseback(kind, width, height, thick, material):
    face_w = width * 0.76 if kind == "square" else min(width, height) * 0.9
    face_h = height * 0.76 if kind == "square" else face_w
    plate = add_plane("FixCaseback", face_w, face_h, (0, 0, 0), (0, 0, 0), material, flip_u=True)
    apply_three(
        plate,
        Vector((0.0, 0.0, -(thick / 2 + 0.014))),
        Vector((-1.0, 0.0, 0.0)),
        Vector((0.0, 1.0, 0.0)),
        Vector((0.0, 0.0, -1.0)),
    )


def build_full_round(spec):
    """Round ceramic case, warm lip, warm end links, mesh band. Built once so the photo model cannot redraw it."""
    radius = 0.74
    thick = 0.32
    case_mat = metal_material("Case", spec.get("metal") or "#161616", 0.16)
    accent = spec.get("accent") or spec.get("crownColor") or "#c9a48a"
    lip_mat = metal_material("Lip", accent, 0.22)
    end_mat = metal_material("EndLink", accent, 0.2)
    mesh_mat = metal_material("Mesh", spec.get("bandColor") or "#2a2a2a", 0.48)
    crown_mat = metal_material("Crown", spec.get("crownColor") or accent, 0.24)
    face = Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0)), Vector((0.0, 0.0, 1.0))

    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=radius, depth=thick, location=(0, 0, 6))
    case = bpy.context.active_object
    case.name = "Case"
    shade_flat(case)
    case.data.materials.append(case_mat)
    apply_three(case, Vector((0.0, 0.0, 0.0)), *face)

    bpy.ops.mesh.primitive_torus_add(
        major_radius=radius * 0.8,
        minor_radius=0.011,
        major_segments=96,
        minor_segments=8,
        location=(0, 0, 6),
    )
    lip = bpy.context.active_object
    lip.name = "Lip"
    lip.data.materials.append(lip_mat)
    apply_three(lip, Vector((0.0, 0.0, thick / 2 - 0.008)), *face)

    dial_path = spec.get("dialImage")
    dial_mat = photo_material("Dial", dial_path) if dial_path else metal_material("DialTone", spec.get("dialColor") or "#111111", 0.45)
    dial = add_disc("Dial", radius * 0.72, (0, 0, 6), (0, 0, 0), dial_mat)
    apply_three(dial, Vector((0.0, 0.0, thick / 2 + 0.004)), *face)

    band_w = 0.46
    for sign in (1.0, -1.0):
        link = add_box("EndLink", (band_w, 0.16, 0.036), (0, 0, 6), end_mat, bevel=0.004)
        apply_three(link, Vector((0.0, sign * (radius + 0.04), 0.0)), Vector((1.0, 0.0, 0.0)), Vector((0.0, sign, 0.0)), Vector((0.0, 0.0, 1.0)))

    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.055, depth=0.07, location=(0, 0, 6), rotation=(0, math.pi / 2, 0))
    crown = bpy.context.active_object
    crown.name = "Crown"
    shade_flat(crown)
    crown.data.materials.append(crown_mat)
    apply_three(crown, Vector((radius + 0.04, 0.0, 0.0)), Vector((0.0, 0.0, 1.0)), Vector((0.0, 1.0, 0.0)), Vector((1.0, 0.0, 0.0)))

    along = 0.028
    proto = link_prototype("MeshBit", band_w, along, 0.01, mesh_mat, 0.001)
    points = band_points(radius + 0.12, False)
    stations = walk_curve(points, along * 1.05, along * 2.2)
    for sign in (1.0, -1.0):
        for position, tangent in stations:
            placed = Vector((position.x, position.y * sign, position.z))
            turned = Vector((tangent.x, tangent.y * sign, tangent.z))
            spawn(proto, placed, turned, outward_at(placed))
    bpy.data.objects.remove(proto, do_unlink=True)


def main():
    spec_path, out_path = argv_after_double_dash()
    with open(spec_path, "r", encoding="utf-8") as handle:
        spec = json.load(handle)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    if spec.get("full") and (spec.get("kind") or "round") == "round" and not spec.get("bracelet") and not spec.get("leather"):
        build_full_round(spec)
        bpy.ops.export_scene.gltf(filepath=out_path, export_format="GLB", export_apply=True, export_yup=True)
        print("BLENDER_OK", out_path)
        return

    # Case, dial, bezel, and crown stay on the photo model. Blender only rebuilds the parts that were wrong:
    # the case back print, the strap, and the lock. A missing back or lock stays plain metal.
    kind, width, height, thick = case_size(spec)
    caseback_image = spec.get("casebackImage")
    if caseback_image:
        back_mat = photo_material("Caseback", caseback_image)
    else:
        back_mat = metal_material("CasebackMetal", spec.get("metal") or "#c5c9cf", 0.28)
    place_fixed_caseback(kind, width, height, thick, back_mat)

    band_mat = metal_material("Band", spec.get("bandColor") or spec.get("metal"), 0.34)
    center_mat = metal_material("Center", spec.get("centerColor") or spec.get("bandColor") or spec.get("metal"), 0.16)
    build_band(spec, kind, width, height, None, band_mat, center_mat, spec.get("leather"))

    bpy.ops.export_scene.gltf(filepath=out_path, export_format="GLB", export_apply=True, export_yup=True)
    print("BLENDER_OK", out_path)


if __name__ == "__main__":
    main()

"""Run with blender --background --python tools/build-wheel.py."""
import math
from pathlib import Path

import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)


def finish(obj, name, material):
    obj.name = name
    obj.data.materials.append(material)
    for polygon in obj.data.polygons:
        polygon.use_smooth = True
    return obj


def material(name, color, metal=0, roughness=.35, glow=0):
    result = bpy.data.materials.new(name)
    result.use_nodes = True
    shader = result.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Emission Color"].default_value = (*color, 1)
    shader.inputs["Emission Strength"].default_value = glow
    return result


def disc(name, radius, depth, z, surface, bevel):
    bpy.ops.mesh.primitive_cylinder_add(vertices=80, radius=radius, depth=depth, location=(0, 0, z))
    obj = finish(bpy.context.object, name, surface)
    edge = obj.modifiers.new("Machined edges", "BEVEL")
    edge.width, edge.segments = bevel, 2
    obj.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
    return obj


def ring(name, radius, thickness, z, surface):
    bpy.ops.mesh.primitive_torus_add(major_segments=80, minor_segments=8, location=(0, 0, z),
                                     major_radius=radius, minor_radius=thickness)
    return finish(bpy.context.object, name, surface)


gold = material("Champagne brass", (.69, .43, .17), .55, .28)
trim = material("Polished gold", (.92, .66, .29), .45, .23)
green = material("Pine enamel", (.035, .115, .074), .23)
red = material("Burgundy enamel", (.29, .045, .065), .2)
lamp = material("Amber glass", (.92, .49, .15), .12, .25, .38)

disc("Enamel chassis", 1.17, .33, -.12, green, .052)
disc("Stepped rear housing", 1.06, .12, -.29, green, .033)
ring("Upper side trim", 1.162, .015, -.055, trim)
ring("Lower side trim", 1.151, .024, -.23, gold)
ring("Rear side trim", 1.04, .021, -.328, trim)
disc("Brass bezel", 1.13, .08, .039, gold, .015)
ring("Outer gold bead", 1.133, .023, .076, trim)
ring("Inner gold bead", .993, .018, .101, trim)

bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=.027)
first_lamp = finish(bpy.context.object, "Lamp_01", lamp)
for i in range(20):
    bulb = first_lamp
    if i:
        bulb = first_lamp.copy()
        bpy.context.collection.objects.link(bulb)
    bulb.name = f"Lamp_{i + 1:02}"
    angle = i * math.tau / 20
    bulb.location = (1.066 * math.cos(angle), 1.066 * math.sin(angle), .094)

disc("Hub base", .192, .085, .15, green, .018)
disc("Hub medallion", .144, .065, .192, gold, .025)
ring("Hub gold bead", .144, .013, .213, trim)

# A raised eight-point ornament on the medallion.
def badge(name, outline, z, depth, surface):
    count = len(outline)
    points = [(x, y, height) for height in (z, z + depth) for x, y in outline]
    faces = [tuple(reversed(range(count))), tuple(range(count, 2 * count))]
    faces += [(i, (i + 1) % count, (i + 1) % count + count, i + count) for i in range(count)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(surface)
    edge = obj.modifiers.new("Soft edges", "BEVEL")
    edge.width, edge.segments = .007, 2


star = []
for i in range(8):
    angle = i * math.tau / 8
    radius = .083 if i % 2 == 0 else .027
    star.append((radius * math.cos(angle), radius * math.sin(angle)))
badge("Hub star", star, .226, .016, red)
badge("Pointer", [(0, .91), (.113, 1.145), (0, 1.21), (-.113, 1.145)], .153, .078, trim)
badge("Pointer_enamel", [(0, .974), (.054, 1.135), (0, 1.17), (-.054, 1.135)], .231, .012, red)

output = Path(__file__).resolve().parents[1] / "assets" / "wheel-stage.glb"
bpy.ops.export_scene.gltf(filepath=str(output), export_format="GLB", export_apply=True)

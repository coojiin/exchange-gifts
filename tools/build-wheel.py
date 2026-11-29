"""Export the roulette bowl with blender -b --python tools/build-wheel.py."""
from math import cos, sin, tau
from pathlib import Path

import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)


def metal(name, rgb, metallic, roughness):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = material.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = roughness
    return material


def lathe(name, profile, materials, surface_indices):
    sides = 96
    vertices = []
    for radius, height in profile:
        for side in range(sides):
            theta = tau * side / sides
            vertices.append((radius * cos(theta), radius * sin(theta), height))
    faces = []
    for row in range(len(profile) - 1):
        for side in range(sides):
            start = row * sides + side
            next_side = row * sides + (side + 1) % sides
            faces.append((start, next_side, next_side + sides, start + sides))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for material in materials:
        mesh.materials.append(material)
    for polygon in mesh.polygons:
        polygon.material_index = surface_indices[polygon.index // sides]
        polygon.use_smooth = True


walnut = metal("Dark walnut lacquer", (.095, .034, .016), .05, .26)
brass = metal("Machined brass", (.48, .29, .113), .82, .27)
steel = metal("Dark steel", (.052, .041, .029), .71, .29)
track = metal("Satin bronze", (.175, .100, .046), .68, .39)

# Profile runs from underside, up the outside, and inwards across the ball track.
lathe("Roulette bowl", [
    (.001, -.26), (1.04, -.26), (1.12, -.246), (1.16, -.21),
    (1.21, -.16), (1.24, -.085), (1.245, .025), (1.229, .10),
    (1.205, .148), (1.174, .162), (1.145, .16), (1.117, .122),
    (1.095, .07), (1.010, .025), (.955, -.009), (.902, -.035), (.001, -.035)
], [walnut, brass, steel, track], [2, 2, 2, 1, 0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 1, 2])

lathe("Crown spindle", [
    (.001, .004), (.42, .004), (.42, .037), (.39, .055), (.34, .063),
    (.23, .096), (.13, .126), (.112, .14), (.09, .198), (.065, .216),
    (.069, .246), (.048, .271), (.001, .282)
], [brass, steel], [1, 1, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0])

bpy.ops.export_scene.gltf(
    filepath=str(Path(__file__).resolve().parents[1] / "assets" / "roulette-bowl.glb"),
    export_format="GLB",
)

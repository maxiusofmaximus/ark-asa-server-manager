"""Build the server directory eclipse with Blender 4.5 LTS.
blender -b --factory-startup --python-exit-code 1 -P tools/blender/ark_orbital_scene.py
"""
import math
import random
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

OUT = Path(__file__).resolve().parents[2] / ".temp" / "blender"
OUT.mkdir(exist_ok=True, parents=True)
R = 4.27
PLANET = 2.325
random.seed(403)
rand = random.random
scene = bpy.context.scene


def material(name, surface=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    node = tree.nodes.new
    link = tree.links.new
    color = node("ShaderNodeVertexColor")
    color.layer_name = "Radiance"
    emission = node("ShaderNodeEmission")
    emission.location.x = 470
    output = node("ShaderNodeOutputMaterial")
    output.location.x = 690
    link(emission.outputs[0], output.inputs[0])
    link(color.outputs[0], emission.inputs[0])
    if surface:
        # Fractal relief modulates the atmospheric scattering along the horizon.
        tex = node("ShaderNodeTexNoise")
        tex.location = (-350, -200)
        tex.inputs["Scale"].default_value = 64
        tex.inputs["Detail"].default_value = 7
        tex.inputs["Roughness"].default_value = .68
        tex.inputs["Distortion"].default_value = .42
        ramp = node("ShaderNodeValToRGB")
        ramp.location = (30, -180)
        ramp.color_ramp.elements[0].position = .38
        ramp.color_ramp.elements[0].color = (.06, .06, .08, 1)
        ramp.color_ramp.elements[1].position = .61
        link(tex.outputs[0], ramp.inputs[0])
        link(ramp.outputs[0], emission.inputs[1])
    return mat


def radiance(mesh, colors):
    attr = mesh.color_attributes.new(name="Radiance", type="FLOAT_COLOR", domain="POINT")
    attr.data.foreach_set("color", np.asarray(colors, dtype=np.float32).ravel())


class Field:
    """Batch the luminous strokes into a single mesh per render pass."""
    def __init__(self):
        self.points, self.faces, self.colors = [], [], []

    def quad(self, points, rgb):
        i = len(self.points)
        self.points.extend(points)
        self.faces.append((i, i+1, i+2, i+3))
        self.colors.extend([(*rgb, 1)] * 4)

    def spark(self, p, size, rgb):
        x, y, z = p
        self.quad([(x-size,y,z), (x,y,z+size), (x+size,y,z), (x,y,z-size)], rgb)

    def stroke(self, a, b, width, rgb):
        u = Vector((a.z-b.z, 0, b.x-a.x)).normalized() * (width/2)
        self.quad([a-u, a+u, b+u, b-u], rgb)

    def build(self, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.points, [], self.faces)
        mesh.update()
        radiance(mesh, self.colors)
        obj = bpy.data.objects.new(name, mesh)
        mesh.materials.append(material(name))
        scene.collection.objects.link(obj)
        return obj


def stars():
    field = Field()
    for _ in range(26500):
        x, z = random.uniform(-6.95,6.95), random.uniform(-2.91,4.91)
        size = .002 + .008 * rand()**4
        light = .025 + rand()**6 * .6
        field.spark((x, 7+rand(), z), size, (light*.65, light*.78, light))
    return field.build("Perseids • deep field")


def globe():
    bpy.ops.mesh.primitive_uv_sphere_add(segments=768, ring_count=384, radius=PLANET)
    planet = bpy.context.object
    planet.name = "Terminator • basalt and ice"
    mesh = planet.data
    coords = np.empty(3 * len(mesh.vertices), np.float32)
    mesh.vertices.foreach_get("co", coords)
    x,y,z = coords.reshape(-1,3).T / PLANET
    sun = np.maximum(0, z-.15*x)
    amount = np.exp(-12*np.abs(y)) * (1.05*sun**.55 + 4*sun**6)
    amount += .28 * np.exp(-5*np.abs(y)) * sun
    colors = np.stack((amount*.81, amount*(.84+.39*sun**3),
                       amount*(.91+.67*sun**3), np.ones_like(x)), axis=1)
    radiance(mesh, colors)
    mesh.materials.append(material("Polar ice", surface=True))
    return planet


def luminous_grid():
    # Dual of a triangulated sphere. Share the actual 3D corners between cells.
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4)
    src = bpy.context.object
    mesh = src.data
    cells = [[] for _ in mesh.vertices]
    for face in mesh.polygons:
        c = face.center.normalized() * R
        for idx in face.vertices:
            cells[idx].append(c)
    field = Field()
    for v, corners in zip(mesh.vertices, cells):
        n = v.co.normalized()
        if n.y > .02:
            continue
        t = n.cross(Vector((0,1,0))).normalized()
        b = t.cross(n)
        corners.sort(key=lambda p: math.atan2(p.dot(b), p.dot(t)))
        x, _, z = n * R
        r = math.hypot(x,z)
        if r < 1.85:
            continue
        # A broken network, with the most energetic conductors at the sides.
        def patch(cx, cz, w, h):
            return math.exp(-((x-cx)/w)**2-((z-cz)/h)**2)
        hot = patch(3.58, -.13, .55, .76)
        blue = patch(-3.1, 2.35, .7, .67) + patch(2.77, 2.96, .75, .56)
        flare = patch(-3.72, -1.7, .53, .75)
        charge = hot + blue*.47 + flare*.63
        intensity = min(1, max(.02,(r-1.88)*1.4)) * (.04 + rand()**4 + charge*4)
        for start, end in zip(corners, corners[1:] + corners[:1]):
            prev = start
            for k in range(1,10):
                p = start.lerp(end,k/9).normalized() * R
                light = intensity * (.08+rand()**2) * (.07 + abs(k-5)/5)
                color = Vector((.34, .015, .95)) if rand()>.4 else Vector((.82,.025,.68))
                if hot > .3 and rand() < .62:
                    color = Vector((1,.32,.24)) if rand()<.6 else Vector((.12,1,.9))
                field.stroke(prev, p, .004+rand()*.008 + charge*.015, color*light)
                if rand() < .58:
                    field.spark(p+Vector((rand()-.5,0,rand()-.5))*.045,.009, color*light*1.8)
                prev = p
            if hot > .28 or flare > .38:
                field.spark(start, .022+charge*.024, (.65,.83,1))
            # Small concentric hexagonal beacons on the curved shell.
            if r > 3.65 or charge > .28:
                for scale in (.19,.26):
                    a = (n*R).lerp(start,scale).normalized()*(R+.016)
                    c = (n*R).lerp(end,scale).normalized()*(R+.016)
                    field.stroke(a, c, .008, Vector((.36,.23,1))*intensity*.7)
        if charge > .24:
            for corner in corners:
                q = corner.normalized()
                u = q.cross(Vector((0,0,1))).normalized()
                w = u.cross(q)
                points = [q*(R+.03) + (u*math.cos(i*math.pi/3)+w*math.sin(i*math.pi/3))*.052 for i in range(6)]
                for a,c in zip(points, points[1:]+points[:1]):
                    field.stroke(a,c,.012,(.56,.45,1.2))
    bpy.data.objects.remove(src, do_unlink=True)
    return field.build("Ionosphere • geodesic relays")


def main():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 12
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 0
    scene.render.film_transparent = True
    scene.render.resolution_x, scene.render.resolution_y = 3840, 2160
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "16"
    bpy.ops.object.camera_add(location=(0,-16,1.0),rotation=(math.pi/2,0,0))
    cam = bpy.context.object
    scene.camera = cam
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 13.76
    planet = globe()
    dust = stars()
    grid = luminous_grid()
    scene.render.filepath = str(OUT / "eclipse.png")
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT / "ark_orbital_scene.blend"))
    for name, obj in (("horizon",planet), ("shell",grid), ("stars",dust)):
        for item in (planet, grid, dust):
            item.hide_render = item != obj
        scene.render.filepath = str(OUT / (name + ".png"))
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()

import math
import bpy
from pathlib import Path
from mathutils import Vector

out = Path(__file__).resolve().parents[1] / 'web' / 'public' / 'furniture'
bpy.ops.wm.read_factory_settings(use_empty=True)

def material(name, color, roughness, metallic=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    return mat

reed = [material('Rattan cane ' + str(i + 1), color, .64) for i,color in enumerate([
    (.40,.225,.090), (.49,.280,.115), (.58,.354,.152), (.44,.249,.100), (.53,.308,.125)])]
binding = material('Linen edge lashing', (.35,.188,.068), .76)
metal = material('Dark bronze canopy', (.052,.034,.021), .34, .55)
porcelain = material('Opal pendant bulb', (.87,.81,.69), .245)
cord = material('Twisted dark linen cord', (.042,.034,.026), .73)

class Tubes:
    def __init__(self, name, mats):
        self.name, self.mats = name, mats
        self.vertices, self.faces, self.indices = [], [], []

    def add(self, points, radius, finish, closed=False, sides=6):
        start = len(self.vertices)
        for i, pt in enumerate(points):
            first = (i - 1) % len(points) if closed else max(i - 1,0)
            end = (i + 1) % len(points) if closed else min(i + 1,len(points) - 1)
            direction = (points[end] - points[first]).normalized()
            radial = Vector((pt.x,pt.y,0))
            if radial.length < .00001:
                radial = Vector((1,0,0))
            radial = (radial - direction * direction.dot(radial)).normalized()
            cross = direction.cross(radial)
            for q in range(sides):
                a = q * math.tau / sides
                self.vertices.append(pt + radius * (math.cos(a)*radial + math.sin(a)*cross))
        for i in range(len(points) if closed else len(points) - 1):
            now = start + i * sides
            nxt = start + ((i + 1) % len(points)) * sides
            for q in range(sides):
                f = (q + 1) % sides
                self.faces.append((now+q, now+f, nxt+f, nxt+q))
                self.indices.append(finish)
        if not closed:
            self.faces.append(tuple(start+i for i in reversed(range(sides))))
            end = start+(len(points)-1)*sides
            self.faces.append(tuple(end+i for i in range(sides)))
            self.indices.extend((finish,finish))

    def finish(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.vertices, [], self.faces)
        mesh.update()
        ob = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(ob)
        for mat in self.mats:
            mesh.materials.append(mat)
        for poly, index in zip(mesh.polygons,self.indices):
            poly.material_index = index
            poly.use_smooth = len(poly.vertices) == 4
        return ob

def profile(t):
    # Open lower lip and a rounded shoulder closing towards the cap.
    return .059 + .159 * math.cos(t * math.pi / 2) ** .72 + .016 * math.sin(t * math.pi)

def polar(radius, theta, z):
    return Vector((radius * math.cos(theta), radius * math.sin(theta), z))

shade = Tubes('Interlaced rattan shade', reed+[binding])
ribs = 32
for i in range(ribs):
    phase = i * math.tau / ribs
    points = []
    for j in range(33):
        t = j / 32
        rad = profile(t) + .0011 * math.sin(math.tau * t * 16 + i * math.pi)
        theta = phase + .012 * math.sin(math.pi*t)
        points.append(polar(rad,theta,.011 + .247*t))
    shade.add(points,.0020,i % len(reed),sides=7)

for row in range(28):
    t = (row + 1) / 29
    points = []
    for j in range(192):
        theta = j * math.tau / 192
        wave = .0026 * math.cos(theta * ribs / 2 + row * math.pi)
        points.append(polar(profile(t) + wave,theta,.011 + .247*t + .0008*math.sin(3*theta+row)))
    shade.add(points, .00195,(row*3+2) % len(reed),closed=True,sides=6)
for t in (0,.025,.972,1):
    shade.add([polar(profile(t), j*math.tau/144, .011 + .247*t) for j in range(144)],
        .0037 if t in (0,1) else .0026,len(reed),closed=True,sides=8)
shade.finish()

def cylinder(name, r, bottom, top, mat):
    bpy.ops.mesh.primitive_cylinder_add(vertices=48,radius=r,depth=top-bottom,location=(0,0,(top+bottom)/2))
    ob=bpy.context.object
    ob.name=name
    ob.data.materials.append(mat)
    for poly in ob.data.polygons:
        poly.use_smooth=poly.loop_total == 4
    return ob

cylinder('Pendant socket',.025,.214,.276,metal)
cylinder('Braided suspension',.00325,.272,.849,cord)
cylinder('Ceiling cover',.061,.847,.870,metal)
bpy.ops.mesh.primitive_uv_sphere_add(segments=40,ring_count=20,radius=.037,location=(0,0,.177))
bulb=bpy.context.object
bulb.name='Opal pendant bulb'
bulb.scale.z=1.14
bulb.data.materials.append(porcelain)
for poly in bulb.data.polygons:
    poly.use_smooth=True
bpy.ops.export_scene.gltf(filepath=str(out/'studio-woven-rattan-pendant.glb'),export_format='GLB')

"""Build the Lamna kitchen mixer and bentwood seating using Blender."""
import json
import math
import runpy
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Vector

root = Path(__file__).resolve().parents[1]
library = root / 'web/public/furniture'
preview = runpy.run_path(str(Path(__file__).with_name('generate-flower-arrangements.py')))['preview']


def finish(name, color, roughness, metal=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metal
    return mat


def tube(name, centers, widths, depths, material, sides=24):
    """Sweep an elliptical section. UV length follows the centreline in metres."""
    centers = [Vector(p) for p in centers]
    vertices, faces, uvs = [], [], []
    length = 0
    for i, center in enumerate(centers):
        tangent = (centers[min(i+1, len(centers)-1)] - centers[max(0,i-1)]).normalized()
        if not i:
            reference = Vector((0,0,1)) if abs(tangent.z) < .8 else Vector((0,1,0))
            across = tangent.cross(reference).normalized()
        else:
            across = (across - tangent * tangent.dot(across)).normalized()
            length += (center-centers[i-1]).length
        normal = tangent.cross(across)
        for j in range(sides):
            a = math.tau*j/sides
            vertices.append(center + across*(widths[i]*math.cos(a)) + normal*(depths[i]*math.sin(a)))
            uvs.append((j/sides*math.tau*widths[i]/1.8, length/1.8))
            if i:
                end=i*sides+j
                nxt=i*sides+(j+1)%sides
                faces.append((end-sides,nxt-sides,nxt,end))
    faces.extend([tuple(reversed(range(sides))),tuple(range(len(vertices)-sides,len(vertices)))])
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(vertices,[],faces)
    mesh.update()
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(material)
    layer=mesh.uv_layers.new()
    for face in mesh.polygons:
        face.use_smooth=len(face.vertices)==4
        for i in face.loop_indices:
            layer.data[i].uv=uvs[mesh.loops[i].vertex_index]
    return obj


def rod(name, start, end, r0, r1, mat):
    return tube(name,[start,end],[r0,r1],[r0,r1],mat)


def mixer():
    chrome=finish('Satin chrome',(.79,.80,.79),.18,.96)
    seal=finish('Graphite seal',(.028,.031,.029),.52)
    for name,z0,z1,r0,r1,mat in [
        ('Deck gasket',0,.003,.027,.027,seal),('Foot',.003,.011,.028,.026,chrome),
        ('Mixer body',.011,.126,.023,.021,chrome),('Swivel ring',.126,.129,.018,.018,seal)]:
        rod(name,(0,0,z0),(0,0,z1),r0,r1,mat)
    path=[(0,0,.129),(0,0,.293)]
    path += [(0,-.105*(1-math.cos(t)),.293+.105*math.sin(t)) for t in [i*math.pi/48 for i in range(1,49)]]
    path.append((0,-.210,.275))
    tube('Gooseneck spout',path,[.011]*len(path),[.011]*len(path),chrome)
    rod('Aerator rim',(0,-.21,.269),(0,-.21,.278),.013,.013,chrome)
    rod('Aerator mesh',(0,-.21,.268),(0,-.21,.269),.010,.010,seal)
    rod('Valve',(.014,0,.091),(.045,0,.091),.016,.018,chrome)
    rod('Lever',(.043,0,.091),(.051,.012,.169),.006,.005,chrome)

def rounded_box(name, size, center, material, radius):
    bpy.ops.mesh.primitive_cube_add(size=1,location=center)
    obj=bpy.context.object
    obj.name=name
    obj.scale=size
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    obj.data.materials.append(material)
    edge=obj.modifiers.new('Machined radius','BEVEL')
    edge.width=radius
    edge.segments=5
    bpy.ops.object.modifier_apply(modifier=edge.name)
    normals=obj.modifiers.new('Planar face normals','WEIGHTED_NORMAL')
    bpy.ops.object.modifier_apply(modifier=normals.name)


def dining_table():
    top=finish('Warm ivory satin',(.56,.51,.45),.34)
    leg=finish('Oiled timber',(.34,.22,.15),.37)
    tex=leg.node_tree.nodes.new('ShaderNodeTexImage')
    tex.image=bpy.data.images.load(str(root/'server/scripts/surfaces/oak-color.jpg'),check_existing=True)
    leg.node_tree.links.new(tex.outputs['Color'],leg.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
    rounded_box('Eased dining top',(1.80,.88,.030),(0,0,.735),top,.009)
    for x in (-1,1):
        for y in (-1,1):
            rod('Splayed oak leg',(x*.783,y*.37,.004),(x*.68,y*.27,.725),.018,.034,leg)
        rod('Underframe',(-.69,x*.27,.701),(.69,x*.27,.701),.018,.018,leg)


def balustrade():
    steel=finish('Brushed rail',(.30,.31,.32),.25,.88)
    glass=finish('Clear glass',(.98,.995,.99),.018)
    shader=glass.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Transmission Weight'].default_value=1
    shader.inputs['IOR'].default_value=1.50
    for x in (-1.15,0,1.15):
        rounded_box('Anchor plate',(.085,.085,.01),(x,0,.005),steel,.004)
        rounded_box('Post',(.026,.044,1.026),(x,0,.523),steel,.003)
    rounded_box('Cap rail',(2.32,.051,.035),(0,0,1.055),steel,.007)
    for x in (-.575,.575):
        rounded_box('Clear panel',(1.11,.01,.89),(x,0,.562),glass,.003)


def add_balustrade_finish(path):
    data = path.read_bytes()
    json_size = struct.unpack_from('<I', data, 12)[0]
    model = json.loads(data[20:20 + json_size])
    binary_chunk = data[20 + json_size:]
    steel_index = next(i for i, material in enumerate(model['materials']) if material['name'] == 'Brushed rail')
    extension = 'KHR_materials_variants'
    model.setdefault('extensionsUsed', []).append(extension)
    model.setdefault('extensions', {})[extension] = {'variants': [{'name': 'Matte charcoal powder coat'}]}
    coat_index = len(model['materials'])
    model['materials'].append({
        'name': 'Matte charcoal powder coat',
        'pbrMetallicRoughness': {
            'baseColorFactor': [.034, .037, .039, 1],
            'roughnessFactor': .52,
            'metallicFactor': 0,
        },
    })
    for mesh in model['meshes']:
        for primitive in mesh['primitives']:
            if primitive.get('material') == steel_index:
                primitive.setdefault('extensions', {})[extension] = {
                    'mappings': [{'material': coat_index, 'variants': [0]}],
                }
    encoded = json.dumps(model, separators=(',', ':')).encode('utf-8')
    encoded += b' ' * (-len(encoded) % 4)
    header = struct.pack('<4sIII4s', b'glTF', 2, 20 + len(encoded) + len(binary_chunk), len(encoded), b'JSON')
    path.write_bytes(header + encoded + binary_chunk)


def seating(stool):
    wood=finish('Oiled oak',(.4,.24,.12),.37)
    nodes=wood.node_tree.nodes
    tex=nodes.new('ShaderNodeTexImage')
    tex.image=bpy.data.images.load(str(root/'server/scripts/surfaces/oak-color.jpg'))
    wood.node_tree.links.new(tex.outputs['Color'],nodes.get('Principled BSDF').inputs['Base Color'])
    seat=finish('Warm grey saddle' if stool else 'Graphite upholstery',(.29,.25,.21) if stool else (.043,.041,.037),.53)
    foot=finish('Footrest gunmetal',(.085,.077,.069),.3,.78)
    height=.715 if stool else .448
    for x in (-1,1):
        for y in (-1,1):
            rod('Tapered leg',(x*.202,y*.197,.004),(x*.145,y*.135,height-.009),.012,.023,wood)
        if stool:
            rod('Side footrest',(x*.179,-.183,.255),(x*.179,.183,.255),.007,.007,foot)
        else:
            rod('Back post',(x*.145,.135,height-.028),(x*.194,.183,.758),.019,.016,wood)
        rod('Apron',(x*.15,-.144,height-.036),(x*.15,.147,height-.036),.019,.021,wood)
    if stool:
        for y in (-1,1):
            rod('Cross footrest',(-.181,y*.181,.255),(.181,y*.181,.255),.007,.007,foot)
    # Loft five softly rolled perimeter rings into a saddle, rising at its rear.
    points=[];faces=[];n=88
    for radius,z in [(.02,-.023),(.90,-.025),(1,-.015),(1,.0),(.93,.014),(.55,.006),(.02,.006)]:
        for i in range(n):
            a=math.tau*i/n
            x=math.copysign(abs(math.cos(a))**.76, math.cos(a))*radius
            y=math.copysign(abs(math.sin(a))**.76, math.sin(a))*radius
            points.append((x*.208,y*.196,height+z+max(y,0)**3*(.074 if stool else .022)))
            if len(points)>n:
                idx=len(points)-1; nxt=(idx//n)*n+(i+1)%n
                faces.append((idx-n,nxt-n,nxt,idx))
    faces.extend([tuple(reversed(range(n))),tuple(range(len(points)-n,len(points)))])
    mesh=bpy.data.meshes.new('Saddle')
    mesh.from_pydata(points,[],faces)
    obj=bpy.data.objects.new('Upholstered saddle',mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(seat)
    for f in mesh.polygons:f.use_smooth=True
    if not stool:
        angles=[math.radians(-105+210*i/56) for i in range(57)]
        rail=[(.234*math.sin(a),.208*math.cos(a),.708+.081*math.cos(a)) for a in angles]
        tube('Bent oak back rail',rail,[.013+.003*math.cos(a) for a in angles],
             [.019+.028*max(0,math.cos(a)) for a in angles],wood)


def shell_chair():
    polymer=finish('Pearl grey molded polymer',(.55,.53,.53),.34)
    wire=finish('Polished wire base',(.40,.43,.46),.19,.94)
    # Transverse sections from the rolled front lip to the rounded back crest.
    sections=[(-.217,.442,.163),(-.22,.453,.199),(-.168,.453,.223),
              (-.04,.435,.229),(.09,.435,.219),(.145,.46,.213),
              (.17,.52,.200),(.195,.65,.188),(.21,.756,.176),(.216,.81,.147)]
    pts=[];faces=[]
    for j,(y,z,r) in enumerate(sections):
        for i in range(25):
            u=(i-12)/12
            pts.append((u*r,y-(.042 if j>5 else .005)*u*u,z+(.025 if j<7 else -.048)*u**2))
            k=len(pts)-1
            if i and j: faces.append((k-26,k-25,k,k-1))
    mesh=bpy.data.meshes.new('Molded shell')
    mesh.from_pydata(pts,[],faces)
    obj=bpy.data.objects.new('Continuous shell',mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active=obj
    mesh.materials.append(polymer)
    for p in mesh.polygons:p.use_smooth=True
    for kind in ['SUBSURF','SOLIDIFY','BEVEL']:
        mod=obj.modifiers.new(kind,kind)
        if kind=='SUBSURF': mod.levels=2
        if kind=='SOLIDIFY': mod.thickness=.007
        if kind=='BEVEL': mod.width=.002;mod.segments=2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    for x in [-1,1]:
        for y in [-1,1]:
            foot=(x*.195,y*.182,.006)
            mid=(x*.16,y*.15,.127)
            rod('Wire leg',foot,(x*.09,y*.086,.438),.005,.006,wire)
            for anchor in [(-x*.09,y*.086,.438),(x*.09,-y*.086,.438)]:
                rod('Diagonal wire',mid,anchor,.003,.003,wire)


for slug,build in [('studio-wire-shell-chair',shell_chair),('studio-courtyard-balustrade',balustrade),('studio-ivory-oak-dining-table',dining_table),
                   ('studio-arched-mixer',mixer),('studio-bentwood-dining-chair',lambda:seating(False)),
                   ('studio-saddle-counter-stool',lambda:seating(True))]:
    if '--' in sys.argv and slug not in sys.argv[sys.argv.index('--')+1:]: continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build()
    bpy.ops.object.select_all(action='SELECT')
    bpy.context.view_layer.objects.active=bpy.context.selected_objects[0]
    bpy.ops.object.join()
    obj=bpy.context.object
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    output = library / (slug + '.glb')
    bpy.ops.export_scene.gltf(filepath=str(output),export_format='GLB',export_animations=False)
    if build is balustrade:
        add_balustrade_finish(output)
    print(slug,preview(slug,obj),flush=True)

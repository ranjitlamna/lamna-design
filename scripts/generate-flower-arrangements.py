"""Regenerate original Lamna flower GLBs, catalogue previews and measured dimensions.

Run from the repository root with blender -b -t 4 -P scripts/generate-flower-arrangements.py.
All dimensions below are millimetres. Flower, leaf and vessel surfaces are actual meshes.
"""
import json
import math
import struct
import zlib
from pathlib import Path
from random import Random
from tempfile import TemporaryDirectory

import bpy
from mathutils import Matrix, Vector


ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'web/public/furniture'
TAU = math.tau
UP = Vector((0, 0, 1))
RECIPES = [
    # species, display name, vessel, vessel height, arrangement height, radius, stem count, flower radius
    ('rose', 'Garden roses in a fluted vase', 'fluted', 160, 340, 93, 11, 33),
    ('tulip', 'Apricot tulips in a pitcher', 'pitcher', 195, 435, 108, 13, 23),
    ('daisy', 'Chamomile in a bud vase', 'bud', 145, 325, 65, 9, 14),
    ('poppy', 'Iceland poppies in stoneware', 'fluted', 155, 400, 100, 9, 36),
    ('orchid', 'Moth orchid in a porcelain pot', 'pot', 130, 490, 75, 3, 29),
    ('hydrangea', 'Blue hydrangea flower bowl', 'bowl', 105, 280, 74, 6, 53),
    ('calla', 'Calla lilies in a trumpet vase', 'trumpet', 250, 585, 85, 7, 31),
    ('anthurium', 'Anthurium in a ceramic planter', 'pot', 165, 440, 102, 7, 43),
    ('sunflower', 'Sunflowers in a farmhouse jug', 'pitcher', 220, 560, 118, 5, 61),
    ('lavender', 'Hand-tied lavender sheaf', 'tied', 78, 315, 64, 24, 8),
    ('marigold', 'Marigold flowers in a brass urli', 'urli', 70, 178, 102, 13, 32),
    ('lotus', 'Pink lotus in a shallow water bowl', 'water', 63, 260, 81, 5, 48),
]


def rgb(hex_code):
    channels = [int(hex_code[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= .04045 else ((v+.055)/1.055)**2.4 for v in channels) + (1,)


class Arrangement:
    def __init__(self, seed, textures):
        self.random = Random(seed)
        self.textures = textures
        self.verts, self.faces, self.material_indices, self.uv = [], [], [], []
        self.materials = {}

    def vein_map(self, name, color, leaf):
        # A small self-contained sRGB base-colour texture follows each blade's UV.
        # Use embedded image bytes so the same veins survive GLB export into both engines.
        size=96
        tint=[int(color[i:i+2],16) for i in (0,2,4)]
        rows=[]
        for j in range(size):
            t=1-j/(size-1)
            row=bytearray([0])
            for i in range(size):
                u=2*i/(size-1)-1
                if leaf:
                    vein_phase=(t-.22*abs(u)**.82)*8
                    lateral=math.exp(-((vein_phase-round(vein_phase))/.075)**2)
                    central=math.exp(-(u/.040)**2)
                    shade=.90+.06*math.sin(math.pi*t)+.18*central+.10*lateral*(1-.4*abs(u))
                else:
                    # Fine radial veins fan out of a darker throat towards the rim.
                    vein_phase=(u/(.65+.45*t)+.022*math.sin(9*t+4*u))*8
                    veins=math.exp(-((vein_phase-round(vein_phase))/.10)**2)
                    shade=.81+.20*t+.04*abs(u)-.075*veins*(1-.50*t)
                for ch in tint:
                    row.append(max(0,min(255,round(ch*shade))))
            rows.append(row)
        def chunk(kind,data):
            return struct.pack('>I',len(data))+kind+data+struct.pack('>I',zlib.crc32(kind+data)&0xffffffff)
        png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',size,size,8,2,0,0,0))
        png+=chunk(b'IDAT',zlib.compress(b''.join(rows),9))+chunk(b'IEND',b'')
        source=self.textures/(name+'.png')
        source.write_bytes(png)
        image=bpy.data.images.load(str(source))
        image.pack()
        return image

    def material(self, name, color, rough=.56, metal=0):
        if name not in self.materials:
            mat = bpy.data.materials.new(name)
            mat.use_nodes = True
            shader = mat.node_tree.nodes.get('Principled BSDF')
            shader.inputs['Base Color'].default_value = rgb(color)
            shader.inputs['Roughness'].default_value = rough
            shader.inputs['Metallic'].default_value = metal
            mat.diffuse_color = rgb(color)
            mat.use_backface_culling = False
            if name.startswith(('Petal ', 'Leaf ')) or name=='Orchid lip':
                tex=mat.node_tree.nodes.new('ShaderNodeTexImage')
                tex.image=self.vein_map(name,color,name.startswith('Leaf '))
                mat.node_tree.links.new(tex.outputs['Color'],shader.inputs['Base Color'])
            self.materials[name] = (len(self.materials), mat)
        return self.materials[name][0]

    def grid(self, rings, material, closed=False):
        first = len(self.verts)
        count = len(rings[0])
        for j,ring in enumerate(rings):
            self.verts.extend(ring)
            self.uv.extend((i/(count-1),j/(len(rings)-1)) for i in range(count))
        for row in range(len(rings)-1):
            for col in range(count if closed else count-1):
                left = first + row*count + col
                right = first + row*count + (col+1)%count
                self.faces.append((left, right, right+count, left+count))
                self.material_indices.append(material)

    def tube(self, path, radii, material, sides=7):
        rings = []
        for j, (center, rad) in enumerate(zip(path, radii)):
            direction = (path[min(j+1,len(path)-1)] - path[max(0,j-1)]).normalized()
            normal = direction.cross(Vector((1,0,0)) if abs(direction.x)<.8 else Vector((0,1,0))).normalized()
            tangent = direction.cross(normal)
            rings.append([center + rad*(math.cos(i*TAU/sides)*normal + math.sin(i*TAU/sides)*tangent)
                          for i in range(sides)])
        self.grid(rings, material, True)

    def revolve(self, profile, material, flute=0):
        self.grid([[Vector(((r+flute*math.cos(20*i*TAU/80))*math.cos(i*TAU/80),
                            (r+flute*math.cos(20*i*TAU/80))*math.sin(i*TAU/80), z))
                    for i in range(80)] for r,z in profile], material, True)

    def seed_head(self, center, radius, direction, base, warm):
        # A slightly domed disc and a ring of individually modelled pollen florets.
        axis = direction.normalized()
        side = axis.cross(Vector((1,0,0))).normalized()
        across = axis.cross(side)
        rings = []
        for r,h in [(0,-.12),(.76,-.12),(1,0),(.80,.22),(.48,.34),(0,.39)]:
            rings.append([center + radius*(r*(math.cos(i*TAU/18)*side+math.sin(i*TAU/18)*across)+axis*h) for i in range(18)])
        self.grid(rings, base, True)
        for k in range(16):
            a = k*TAU/16
            pos = center + radius*(.77*(math.cos(a)*side+math.sin(a)*across)+.16*axis)
            self.tube([pos,pos+axis*radius*.20], [radius*.085,radius*.045], warm, 4)

    def blade(self, center, direction, angle, length, width, lift, curl, material, ripple=.05, blunt=.72):
        # Cambered petal with a raised midrib, thin waved rim and a tapered attachment.
        side = direction.cross(Vector((1,0,0)) if abs(direction.x)<.8 else Vector((0,1,0))).normalized()
        across = direction.cross(side)
        ray = side*math.cos(angle) + across*math.sin(angle)
        perp = direction.cross(ray)
        phase = self.random.random()*TAU
        rings = []
        for j in range(8):
            t = j/7
            radius = max(.018, math.sin(math.pi*t**1.18)**blunt)
            row = []
            for k in range(7):
                u = (k-3)/3
                advance = length*(t + .035*u*u*math.sin(math.pi*t))
                arch = lift*t + curl*t*t + width*.22*u*u*radius
                arch += length*ripple*abs(u)**2*math.sin(phase+t*9)*radius
                row.append(center + ray*advance + perp*(width*u*radius) + direction*arch)
            rings.append(row)
        self.grid(rings, material)

    def leaf(self, center, angle, length, width, lift, leaf_mat):
        self.blade(center, UP, angle-math.pi/2, length, width, lift, -length*.23, leaf_mat, .025, .92)

    def lotus_pad(self, center, radius, angle, material):
        rings=[]
        for v in (.007,.30,.67,1):
            ring=[]
            for i in range(37):
                a=angle+.04+(TAU-.08)*i/36
                reach=radius*v*(.98+.03*math.cos(a*8))*(.30+.70*math.sin(math.pi*i/36)**.18)
                ring.append(center+Vector((reach*math.cos(a),reach*math.sin(a),
                    radius*(.095*v+.055*v*math.cos(a*9)+.15*v*math.sin(a)))))
            rings.append(ring)
        self.grid(rings,material)

    def flower(self, species, center, axis, radius):
        r = self.random
        palettes = {
            'rose':['b65359','d67779','ec9391'], 'tulip':['ec8e67','ffba89','f7b7a1'],
            'daisy':['fff9e4','f7efcc','fdfaf0'], 'poppy':['e65130','ff936a','f88b53'],
            'orchid':['f5e9f1','dca2ce','fff7f3'], 'hydrangea':['849bc4','acc2df','8b8cbb'],
            'calla':['fff4cf','f5eee0','e5dfbc'], 'anthurium':['b4364b','d65c71','cc5362'],
            'sunflower':['df9423','ffcb35','efaa28'], 'lavender':['816894','a081b4','766091'],
            'marigold':['eb8b14','faa920','ffb53a'], 'lotus':['f2b6bd','e599aa','f6d7d1'],
        }
        colors = [self.material('Petal '+c,c,.48) for c in palettes[species]]
        warm = self.material('Pollen','e8ad43',.69)
        def whorl(n, length, width, lift, curl, offset=0, ripple=.05, blunt=.72):
            for i in range(n):
                self.blade(center,axis,TAU*(i+r.uniform(-.045,.045))/n+offset,
                           radius*length*r.uniform(.94,1.05),radius*width,
                           radius*lift,radius*curl,colors[i%len(colors)],ripple,blunt)
        if species in ('rose','marigold','lotus'):
            if species=='rose': layers=[(8,1,.46,.70,-.40),(7,.72,.49,1,-.24),(6,.48,.35,1.03,.06),(4,.27,.28,1,.04)]
            elif species=='marigold': layers=[(13,1,.30,.35,-.45),(12,.85,.27,.57,-.32),(10,.64,.22,.75,-.21),(8,.42,.18,.85,-.15),(5,.21,.15,.93,-.18)]
            else: layers=[(8,1,.29,.43,-.44),(7,.85,.31,.84,-.25),(6,.57,.26,1.03,-.12)]
            for j,layer in enumerate(layers): whorl(*layer,j*.43,.15 if species=='marigold' else .06)
            if species=='lotus': self.seed_head(center+axis*radius*.36,radius*.22,axis,warm,warm)
        elif species=='tulip':
            whorl(3,.78,.52,1.85,-.53)
            whorl(3,.54,.48,1.82,-.35,1.01)
        elif species in ('daisy','sunflower','poppy'):
            if species=='poppy':
                whorl(4,1,.77,.66,-.34,.35,.13,.45)
            else:
                n = 11 if species=='daisy' else 18
                whorl(n,1,.19,.26,-.35)
                whorl(n,.87,.17,.26,-.20,.18)
            dark = self.material('Disc '+species,{'poppy':'403031','daisy':'d6a526','sunflower':'6e4a2c'}[species],.78)
            self.seed_head(center+axis*radius*.11, radius*(.32 if species=='sunflower' else .21), axis, dark, warm)
        elif species=='orchid':
            whorl(3,.86,.39,.25,-.24)
            for a in (1.15, 4.73):
                self.blade(center,axis,a,radius,radius*.59,radius*.42,-radius*.38,colors[0],.06)
            lip = self.material('Orchid lip','9d3d79')
            self.blade(center,axis,2.96,radius*.48,radius*.26,radius*.44,-radius*.41,lip,.08)
            self.seed_head(center,radius*.14,axis,warm,warm)
        elif species in ('calla','anthurium'):
            # Funnel or heart-shaped spathe wrapping an upright spadix.
            rings = []
            for j in range(10):
                t=j/9
                ring=[]
                for i in range(33):
                    a=TAU*i/32
                    neck = .09 + t**1.15
                    spread = (.78 if species=='calla' else 1)*radius*neck
                    y = math.sin(a)
                    z = (1.40*t + .66*t**2*y) if species=='calla' else (.33*t + t*y + .32*t*t*math.cos(2*a))
                    ring.append(center+Vector((spread*math.cos(a),spread*y*(.64 if species=='calla' else .91),radius*z)))
                rings.append(ring)
            # Rotate each spathe around the stem so the bouquet opens radially.
            spin = Matrix.Rotation(math.atan2(axis.y,axis.x)+math.pi/2,3,'Z')
            self.grid([[center+spin@(p-center) for p in ring] for ring in rings],colors[0])
            self.tube([center,center+spin@Vector((0,-.09*radius,.92*radius)),center+spin@Vector((0,-.16*radius,1.18*radius))],
                      [radius*.083,radius*.085,radius*.03],warm,10)
        elif species=='hydrangea':
            # Blossoms distributed around a hemisphere; each consists of four bracts.
            for i in range(24):
                v=(i+.5)/24
                a=2.399963*i
                out=Vector((math.sqrt(1-v*v)*math.cos(a), math.sqrt(1-v*v)*math.sin(a),v))
                tip=center+radius*.75*out
                for k in range(4):
                    self.blade(tip,out,k*TAU/4+a,radius*.30,radius*.14,0,radius*.12,colors[(i+k)%3],.025,.52)
        else:
            for j in range(9):
                for k in range(3):
                    a=k*TAU/3+j*1.4
                    self.blade(center+axis*(j*radius*.65),axis,a,(1-j*.064)*radius,radius*.46,
                               radius*.75,radius*.08,colors[(j+k)%3],.01,.63)

    def vessel(self, style, height):
        v = height
        styles = {
            'fluted':('e3d5bd',[(.33,0),(.37,.04),(.42,.55),(.37,.87),(.34,1)]),
            'pitcher':('96aba4',[(.32,0),(.42,.07),(.44,.45),(.26,.80),(.23,.95),(.29,1)]),
            'bud':('dbc499',[(.22,0),(.32,.11),(.35,.40),(.15,.73),(.12,.96),(.14,1)]),
            'pot':('e4dfd0',[(.49,0),(.51,.03),(.65,.89),(.64,1)]),
            'trumpet':('7b9396',[(.24,0),(.23,.06),(.17,.56),(.27,1)]),
            'bowl':('8b9fac',[(.44,0),(.50,.09),(.86,.50),(.95,.94),(.92,1)]),
            'urli':('ad7e42',[(.72,0),(.80,.09),(1.48,.46),(1.75,.86),(1.84,.96),(1.80,1)]),
            'water':('718a7c',[(.86,0),(1.03,.09),(1.76,.53),(1.95,.94),(1.93,1)]),
        }
        if style=='tied': return
        color,profile=styles[style]
        edge=profile[-1][0]
        # Smooth turned shoulders between profile stations, retaining the foot and rolled lip.
        body=[]
        for i,((r0,z0),(r1,z1)) in enumerate(zip(profile,profile[1:])):
            previous=profile[max(0,i-1)]
            following=profile[min(len(profile)-1,i+2)]
            m0=(r1-previous[0])/(z1-previous[1])*(z1-z0)
            m1=(following[0]-r0)/(following[1]-z0)*(z1-z0)
            for step in range(6):
                t=step/6
                radius=(2*t**3-3*t*t+1)*r0+(t**3-2*t*t+t)*m0+(-2*t**3+3*t*t)*r1+(t**3-t*t)*m1
                body.append((radius*v,(z0+(z1-z0)*t)*v))
        self.revolve([(1,0)]+body+[(edge*v,v),(edge*v-3,v),(edge*v-4,v-12),(4,v*.16)],
                     self.material('Vessel',color,.32,.69 if style=='urli' else 0),1.9 if style=='fluted' else 0)
        if style=='pitcher':
            arc=[Vector((v*(.27+.29*math.sin(math.pi*i/14)),0,v*(.84-.59*i/14))) for i in range(15)]
            self.tube(arc,[v*.036]*len(arc),self.material('Vessel',color),9)
        if style in ('water','pot'):
            mat=self.material('Pond water' if style=='water' else 'Potting soil',
                              '536c59' if style=='water' else '544236',.22 if style=='water' else .95)
            self.revolve([(edge*v-5,v-10),(.1,v-10)],mat)

    def grow(self, recipe):
        species, _, style, vessel_h, height, spread, count, size=recipe
        self.vessel(style,vessel_h)
        stem=self.material('Stems','627348',.76)
        leaf=[self.material('Leaf '+s,s,.53) for s in ('497047','618455','3b6345')]
        if species=='orchid':
            for j in range(9):
                self.leaf(UP*(vessel_h-4),j*2.399963,spread*(1.03+.18*(j%3)),25+j%3*3,27+j%4*7,leaf[j%3])
        if species=='lotus':
            for j in range(6):
                angle=j*2.399963
                pos=Vector((math.cos(angle),math.sin(angle),0))*spread*(.51+.055*j)
                pos.z=vessel_h+8+(j%3)*15
                self.tube([UP*(vessel_h*.48),pos],[2.3,1.5],stem)
                self.lotus_pad(pos,30+5*(j%4),angle,leaf[j%3])
        for i in range(count):
            angle=i*2.399963+self.random.uniform(-.12,.12)
            dist=spread*math.sqrt((i+.26)/count)
            swing=Vector((math.cos(angle),math.sin(angle),0))
            start=swing*(dist*(.38 if style=='tied' else .16))
            end=swing*dist+UP*(height-(height-vessel_h)*(.12+.22*dist/spread+self.random.uniform(-.05,.05)))
            mid=swing*dist*.40+UP*max(vessel_h*.90,end.z*.53)
            if style=='tied':
                mid=UP*vessel_h+swing*(dist*.11)
            path=[(1-t)**2*start+2*t*(1-t)*mid+t*t*end for t in (0,.15,.32,.52,.72,.88,1)]
            if style=='tied': path[2]=mid
            self.tube(path,[max(1.1,size*.069)*(1-.26*j/6) for j in range(7)],stem)
            if species=='orchid':
                self.leaf(path[2],angle,spread*1.5,31,20,leaf[i%3])
                for j in range(5):
                    progress=j/4
                    tip=end+swing*(progress*76)+UP*(math.sin(progress*math.pi)*14-progress*32)
                    origin=end if j==0 else prev
                    if j: self.tube([origin,tip],[2,1.5],stem)
                    axis=Vector((swing.x*.50,swing.y*.50-.82,.32)).normalized()
                    self.flower(species,tip,axis,size*(1-j*.055))
                    prev=tip
            elif species=='daisy':
                for j in range(3):
                    offset=Vector((math.cos(angle+2*j),math.sin(angle+2*j),.4))*size*j
                    self.tube([path[-2],end+offset],[.95,.68],stem)
                    self.flower(species,end+offset,Vector((swing.x*.30,swing.y*.30-.58,1)).normalized(),size*(1-.08*j))
                self.leaf(path[-3],angle,36,3,8,leaf[i%3])
            else:
                direction=Vector((swing.x*.46,swing.y*.46,1)).normalized()
                if species=='sunflower': direction=Vector((.15+swing.x*.5,-.82+swing.y*.35,.65)).normalized()
                self.flower(species,end,direction,size*self.random.uniform(.88,1.05))
                if species not in ('lavender','marigold','lotus'):
                    for j in (3,4):
                        long_leaf = species in ('tulip','calla')
                        self.leaf(path[j],angle+1.7*(j-3),min(115,spread*(.70 if long_leaf else .9)),
                                  size*(.49 if long_leaf else .42),size*(3.1 if long_leaf else .60),leaf[(i+j)%3])
        if style=='tied':
            for j in range(5):
                self.revolve([(11,vessel_h+j*2),(11.5,vessel_h+.8+j*2),(11,vessel_h+1.6+j*2)],
                             self.material('Jute','ba9b75',.91))

    def build(self):
        mesh = bpy.data.meshes.new('Flower arrangement')
        mesh.from_pydata([tuple(v/1000) for v in self.verts], [], self.faces)
        uv=mesh.uv_layers.new(name='Blade coordinates')
        uv.uv.foreach_set('vector',[v for corner in mesh.loops for v in self.uv[corner.vertex_index]])
        for _,mat in self.materials.values():
            mesh.materials.append(mat)
        for p, material in zip(mesh.polygons,self.material_indices):
            p.use_smooth = True
            p.material_index = material
        mesh.update()
        obj=bpy.data.objects.new('Flower arrangement',mesh)
        bpy.context.collection.objects.link(obj)
        return obj


def preview(slug, obj):
    bounds=[Vector(c) for c in obj.bound_box]
    low=Vector([min(p[k] for p in bounds) for k in range(3)])
    high=Vector([max(p[k] for p in bounds) for k in range(3)])
    center=(low+high)/2
    span=max(high-low)
    scene=bpy.context.scene
    scene.world=bpy.data.worlds.new('Studio daylight')
    scene.world.use_nodes=True
    bg=scene.world.node_tree.nodes.get('Background')
    bg.inputs[0].default_value=(.78,.80,.82,1)
    bg.inputs[1].default_value=.72
    bpy.ops.mesh.primitive_plane_add(size=span*200)
    floor=bpy.data.materials.new('Paper')
    floor.diffuse_color=rgb('ebe8df')
    bpy.context.object.data.materials.append(floor)
    for loc,energy in [((-1.3,-1.8,2.7),82),((1.6,.64,1.7),40)]:
        bpy.ops.object.light_add(type='AREA',location=center+Vector(loc)*span)
        light=bpy.context.object
        light.rotation_euler=(center-light.location).to_track_quat('-Z','Y').to_euler()
        light.data.size=1.35*span
        light.data.energy=energy*span*span
    bpy.ops.object.camera_add(location=center+Vector((.74,-2.6,.85))*span)
    cam=bpy.context.object
    cam.rotation_euler=(center-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.type='ORTHO'
    cam.data.ortho_scale=span*1.25
    scene.camera=cam
    scene.render.engine='CYCLES'
    scene.cycles.samples=12
    scene.cycles.use_denoising=True
    scene.render.resolution_x=240
    scene.render.resolution_y=240
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='WEBP'
    scene.render.image_settings.quality=91
    scene.render.filepath=str(PUBLIC/'previews'/('built-in-decor-'+slug+'.webp'))
    bpy.ops.render.render(write_still=True)
    return [round(mm*1000) for mm in high-low]


def generate(textures):
    rows=[]
    for i,recipe in enumerate(RECIPES):
        if recipe[0]=='orchid':
            # The saved catalogue ID now uses the Smithsonian bloom assembly.
            bpy.ops.wm.read_factory_settings(use_empty=True)
            slug='studio-flowers-orchid'
            bpy.ops.import_scene.gltf(filepath=str(PUBLIC/(slug+'.glb')))
            points=[obj.matrix_world@v.co for obj in bpy.context.scene.objects if obj.type=='MESH' for v in obj.data.vertices]
            dims=[round((max(p[k] for p in points)-min(p[k] for p in points))*1000) for k in range(3)]
            rows.append([slug,recipe[1],*dims])
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        model=Arrangement(1029+i,textures)
        model.grow(recipe)
        obj=model.build()
        bpy.context.view_layer.update()
        slug='studio-flowers-'+recipe[0]
        bpy.ops.export_scene.gltf(filepath=str(PUBLIC/(slug+'.glb')),export_format='GLB',export_animations=False)
        dims=preview(slug,obj)
        rows.append([slug,recipe[1],*dims])
        print('Flower model ready:',recipe[1],dims,flush=True)
    text = '// Measured from the original models by scripts/generate-flower-arrangements.py.\n'
    text += 'export const floralModels: [string, string, number, number, number][] = [\n'
    text += ''.join('  '+json.dumps(row,ensure_ascii=False)+',\n' for row in rows)+'];\n'
    (ROOT/'packages/parametric/src/floralModels.ts').write_text(text,encoding='utf-8')


if __name__ == '__main__':
    with TemporaryDirectory(dir=PUBLIC) as scratch:
        generate(Path(scratch))

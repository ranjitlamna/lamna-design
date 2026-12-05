"""Build the botanical catalogue from the open source meshes listed in furniture/BOTANICAL-SOURCES.md.

blender -b -t 4 -P scripts/build-botanical-arrangements.py -- <download-directory>
The Smithsonian inputs are their public 2K GLBs. Poly Haven inputs are their 2K
glTFs with the supplied alpha mask packed into the diffuse image (plants.gltf).
All operations use metres. The exported GLBs include all required maps.
"""
import bpy
import bmesh
import importlib.util
import json
import math
import sys
from pathlib import Path
from types import SimpleNamespace
from mathutils import Matrix, Quaternion, Vector

ROOT=Path(__file__).resolve().parents[1]
PUBLIC=ROOT/'web/public/furniture'
CACHE=Path(sys.argv[sys.argv.index('--')+1]).resolve()
spec=importlib.util.spec_from_file_location('floral_studio',ROOT/'scripts/generate-flower-arrangements.py')
studio=importlib.util.module_from_spec(spec)
spec.loader.exec_module(studio)


def extent(objects):
    co=[o.matrix_world@v.co for o in objects for v in o.data.vertices]
    return (Vector([min(p[i] for p in co) for i in range(3)]),
            Vector([max(p[i] for p in co) for i in range(3)]))


def load(path):
    old=set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    new=set(bpy.data.objects)-old
    meshes=[o for o in new if o.type=='MESH']
    for o in meshes:
        world=o.matrix_world.copy()
        o.parent=None
        o.data=o.data.copy()
        o.data.transform(world)
        o.matrix_world=Matrix.Identity(4)
    for o in new-set(meshes):
        bpy.data.objects.remove(o,do_unlink=True)
    bpy.context.view_layer.update()
    return meshes


def centre_base(meshes):
    low,high=extent(meshes)
    offset=Vector((-(low.x+high.x)/2,-(low.y+high.y)/2,-low.z))
    for o in meshes: o.data.transform(Matrix.Translation(offset))
    return high-low


def scanned_mesh(filename,height,rotation=None):
    objects=load(CACHE/(filename+'.glb'))
    assert len(objects)==1
    obj=objects[0]
    if rotation is not None:obj.data.transform(rotation)
    size=centre_base(objects)
    obj.data.transform(Matrix.Scale(height/size.z,4))
    # The licence permits making derivatives. Pin UV boundaries for the colour and normal maps.
    simplify=obj.modifiers.new('Interior room LOD','DECIMATE')
    simplify.ratio=min(1,(22000 if filename=='phalaenopsis' else 59000)/len(obj.data.polygons))
    simplify.delimit={'UV','SEAM','MATERIAL'}
    bpy.context.view_layer.objects.active=obj
    bpy.ops.object.modifier_apply(modifier=simplify.name)
    return obj


def voyager_pose(x,y,z,w):
    """Smithsonian Voyager stores an XYZW model pose in its Y-up document frame."""
    yup=Matrix.Rotation(math.pi/2,4,'X')
    return yup@Quaternion((w,x,y,z)).to_matrix().to_4x4()@yup.inverted()


def solid(name,color):
    mat=bpy.data.materials.new(name)
    mat.diffuse_color=studio.rgb(color)
    mat.use_nodes=True
    mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=mat.diffuse_color
    return mat


def branch(name,points,radius,material):
    curve=bpy.data.curves.new(name,'CURVE')
    curve.dimensions='3D'
    curve.bevel_depth=radius
    curve.bevel_resolution=2
    spline=curve.splines.new('BEZIER')
    spline.bezier_points.add(len(points)-1)
    for i,(b,p) in enumerate(zip(spline.bezier_points,points)):
        b.co=p;b.handle_left_type=b.handle_right_type='AUTO'
        b.radius=1-i/(len(points)*1.7)
    o=bpy.data.objects.new(name,curve)
    bpy.context.collection.objects.link(o)
    bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o
    bpy.ops.object.convert(target='MESH')
    o.data.materials.append(material)
    return o


def orchid_foliage():
    # Two separate leaves in the published Lycaste mesh carry photographed colour
    # and venation. Extract just those surfaces; keep their source UVs and normals.
    source=scanned_mesh('lycaste',.37,voyager_pose(-.4433388,-.0033131,.006542,.8963241))
    mesh=bmesh.new();mesh.from_mesh(source.data)
    bmesh.ops.remove_doubles(mesh,verts=list(mesh.verts),dist=.00017)
    bmesh.ops.bisect_plane(mesh,geom=list(mesh.verts)+list(mesh.edges)+list(mesh.faces),
        dist=.000001,plane_co=(0,0,.17),plane_no=(0,0,1),clear_inner=True)
    unseen=set(mesh.verts)
    leaves=[]
    while unseen:
        first=unseen.pop();cluster={first};stack=[first]
        while stack:
            v=stack.pop()
            for edge in v.link_edges:
                other=edge.other_vert(v)
                if other in unseen:
                    unseen.remove(other);cluster.add(other);stack.append(other)
        if len(cluster)>600 and max(v.co.x for v in cluster)<-.02:
            leaves.append(cluster)
    leaves.sort(key=lambda c:max(v.co.x for v in c))
    if len(leaves)!=2:raise ValueError('Source orchid leaves could not be identified')
    mesh.verts.index_update()
    for group,vertices in enumerate(leaves):
        keep={v.index for v in vertices}
        blade=mesh.copy()
        blade.verts.index_update()
        bmesh.ops.delete(blade,geom=[v for v in blade.verts if v.index not in keep],context='VERTS')
        cut=[v.co for v in blade.verts if v.co.z<.1706]
        origin=sum(cut,Vector((0,0,0)))/len(cut)
        for v in blade.verts:
            v.co-=origin;v.co.z*=.73;v.co.y*=1.12
        data=bpy.data.meshes.new('Leaf with original photographic UV')
        for mat in source.data.materials:data.materials.append(mat)
        blade.to_mesh(data);blade.free()
        for i in range(3):
            o=bpy.data.objects.new('Orchid basal leaf',data);bpy.context.collection.objects.link(o)
            o.rotation_euler.z=i*2.13+group*.92
            o.scale=(.80+.08*i,)*3
            o.location=(0,0,.111+group*.005+i*.002)
    mesh.free();bpy.data.objects.remove(source,do_unlink=True)


def orchid():
    # Keep the ceramic vessel style of the saved design and arrange measured
    # bloom and leaf surfaces on two individually shaped flowering spikes.
    obj=scanned_mesh('phalaenopsis',.126,voyager_pose(.0820072,.9367361,.1952547,.2787038))
    bottom=min(v.co.z for v in obj.data.vertices)
    root=[v.co for v in obj.data.vertices if v.co.z<bottom+.0017]
    start=sum(root,Vector((0,0,0)))/len(root)
    obj.data.transform(Matrix.Translation(-start))
    authored=studio.Arrangement(1033,CACHE)
    authored.vessel('pot',123)
    authored.build()
    orchid_foliage()
    stem=solid('Orchid inflorescence','5a6844')
    bud_mat=solid('Unopened orchid bud','a3ac71')
    for arm,(direction,scale) in enumerate([(.12,1),(-2.76,.85)]):
        axis=Vector((math.cos(direction),math.sin(direction),0))
        shift=Vector((-.005+arm*.015,arm*.006,.115))
        def point(t):
            return shift+axis*(.144*t*t*scale)+Vector((0,0,(.338*t+.072*math.sin(math.pi*t)-.065*t**4)*scale))
        branch('Flowering spike',[point(j/6) for j in range(7)],.00265,stem)
        for j,t in enumerate([.60,.71,.82,.94]):
            instance=obj.copy();instance.data=obj.data;bpy.context.collection.objects.link(instance)
            fraction=(.85+.10*(j%3))*scale
            instance.scale=(fraction,)*3
            instance.rotation_euler=(math.radians(-14+6*j),math.radians(-12+9*(j%2)),direction+.57+j*.71)
            instance.location=point(t)
        tip=point(1)
        for j in range(2):
            end=tip+axis*(.007+.011*j)+Vector((0,(-1)**j*.005,-.004*j))
            branch('Terminal bract',[tip,end],.0013,stem)
            bpy.ops.mesh.primitive_uv_sphere_add(segments=14,ring_count=8,location=end)
            bud=bpy.context.object;bud.name='Unopened bud'
            bud.scale=(.0044-.0008*j,.0059-.0009*j,.0073-.0014*j)
            bud.rotation_euler.y=.63*(-1)**arm
            for face in bud.data.polygons:face.use_smooth=True
            bud.data.materials.append(bud_mat)
    bpy.data.objects.remove(obj,do_unlink=True)


def whole_plant(name,height,rotation=None):
    o=scanned_mesh(name,height,rotation)
    o.name=name+' orchid – living specimen'
    if name=='Vanda':
        # In the scanned hanging basket the root tips are 48 mm below the pot foot
        # at our 610 mm display height. Let these tips lie on the support surface.
        floor=.048*height/.61
        for v in o.data.vertices:
            beneath=floor-v.co.z
            if beneath>0:
                radial=v.co.xy.normalized()
                v.co.x+=radial.x*beneath
                v.co.y+=radial.y*beneath
                v.co.z=floor-.0008*(1-math.exp(-beneath/.003))
        o.data.update()
        size=centre_base([o])
        o.data.transform(Matrix.Scale(height/size.z,4))


def wildflowers(name,vessel,width,vessel_height,plants):
    pot=load(PUBLIC/(vessel+'.glb'))
    size=centre_base(pot)
    for o in pot:
        o.data.transform(Matrix.Diagonal(Vector((width/size.x,width/size.y,vessel_height/size.z,1))))
    # Close the pot with real bark-coloured planting medium; its upper face is below the rim.
    bpy.ops.mesh.primitive_uv_sphere_add(segments=40,ring_count=12,
            location=(0,0,vessel_height-.014))
    soil=bpy.context.object;soil.name='Growing medium'
    soil.scale=(width*.405,width*.405,.011)
    soil.data.materials.append(solid('Potting medium','494037'))
    samples=load(CACHE/('flower_'+name)/'plants.gltf')
    for suffix,dx,dy,mult,angle in plants:
        original=next(o for o in samples if o.name.split('.')[0].endswith(suffix))
        # Individual specimens in the source file are laid out in a nursery grid.
        # Place each root near the growing medium rather than centring the canopy.
        instance=original.copy();instance.data=original.data.copy()
        bpy.context.collection.objects.link(instance);centre_base([instance])
        base=[v.co for v in instance.data.vertices if v.co.z<.012]
        if base:
            foot=sum(base,Vector((0,0,0)))/len(base)
            instance.data.transform(Matrix.Translation(Vector((-foot.x,-foot.y,0))))
        instance.scale=(mult,)*3;instance.rotation_euler.z=angle
        instance.location=(dx,dy,vessel_height-.013)
    for o in samples:bpy.data.objects.remove(o,do_unlink=True)


ITEMS=[
    ('orchid','Moth orchid in a porcelain pot',orchid,()),
    ('vanda','Blue Vanda orchid with aerial roots',whole_plant,('Vanda',.61,voyager_pose(-.0497511,.000774,.0048828,.9987494))),
    ('lycaste','Lycaste orchid in a nursery pot',whole_plant,('lycaste',.37,voyager_pose(-.4433388,-.0033131,.006542,.8963241))),
    ('slipper-orchid','Slipper orchid in a nursery pot',whole_plant,('Phragmipedium',.48,voyager_pose(.2137702,-.1003869,.6881015,.6861058))),
    ('gazania','Gazania daisies in a terracotta pot',wildflowers,('gazania','studio-planter-pot-clay',.20,.15,
        [('h_LOD0',-.025,.011,.91,.31),('g_LOD0',.032,-.014,.89,2.26),('e_LOD0',.009,.034,.77,-1.60)])),
    ('ursinia','Ursinia daisies in a turned bowl',wildflowers,('ursinia','studio-wooden-bowl-02',.24,.105,
        [('b_LOD0',-.025,.017,.97,1.10),('c_LOD0',.042,.012,1.12,-.42),('d_LOD0',0,-.028,.93,-2.27)])),
    ('empodium','Yellow star flowers in a terracotta pot',wildflowers,('empodium','studio-planter-pot-clay',.165,.143,
        [('a_LOD0',-.012,.01,1,.38),('c_LOD0',.029,-.009,.92,2.59),('b_LOD0',-.027,-.017,.86,-2.3)])),
]

def main():
    rows=[]
    only=sys.argv[sys.argv.index('--')+2:]
    for key,name,make,args in ITEMS:
        if only and key not in only:continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        make(*args)
        bpy.context.view_layer.update()
        meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
        low,high=extent(meshes)
        shift=Vector((-(low.x+high.x)/2,-(low.y+high.y)/2,-low.z))
        for o in meshes:o.location+=shift
        bpy.context.view_layer.update()
        slug='studio-flowers-'+key
        bpy.ops.export_scene.gltf(filepath=str(PUBLIC/(slug+'.glb')),export_format='GLB',export_animations=False)
        bounds=SimpleNamespace(bound_box=[low+shift,high+shift])
        dims=studio.preview(slug,bounds)
        if key!='orchid':rows.append([slug,name,*dims])
        print('BOTANICAL',key,dims,flush=True)
    if only:return
    dest=ROOT/'packages/parametric/src/botanicalModels.ts'
    dest.write_text('// Dimensions in millimetres, measured from the adapted specimen meshes.\n'
        +'export const botanicalModels: [string, string, number, number, number][] = [\n'
        +''.join('  '+json.dumps(row)+',\n' for row in rows)+'];\n',encoding='utf8')

if __name__=='__main__':
    main()

"""Meter wall luminance even with a bright window in most of the crop."""
import math
from pathlib import Path
import runpy
from array import array

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))

def quad(name, rect, z):
    l, b, r, t = rect
    m = bpy.data.meshes.new(name)
    m.from_pydata([(l,b,z),(r,b,z),(r,t,z),(l,t,z)], [], [(0,1,2,3)])
    obj = bpy.data.objects.new(name,m)
    bpy.context.collection.objects.link(obj)
    return obj

for aspect, shift in (((160,90), .08), ((96,128), -.09)):
    worker['reset_scene']()
    s = bpy.context.scene
    width,height = aspect
    s.render.resolution_x, s.render.resolution_y = aspect
    s.render.resolution_percentage = 100
    camera = bpy.data.cameras.new('shifted perspective')
    eye = bpy.data.objects.new(camera.name, camera)
    bpy.context.collection.objects.link(eye)
    s.camera = eye
    camera.shift_x = shift
    camera.shift_y = .04
    # Track the lower-left corner of a pane that occupies over half of the
    # centre. The opaque foreground screen hides some pane pixels.
    wall = quad('Wall',(-20,-20,20,20),-4)
    glass = quad('Window',(-.75,-4,.7,4),-3)
    glass['lamna_window_glazing'] = True
    quad('Foreground cabinet',(-.12,-4,.06,4),-2)
    bpy.context.view_layer.update()
    window = [world_to_camera_view(s,eye,Vector((x,y,-3))) for x,y in [(-.75,-4),(.7,4)]]
    cupboard = [world_to_camera_view(s,eye,Vector((x,y,-2))) for x,y in [(-.12,-4),(.06,4)]]
    def indoors(x,y):
        return not window[0].x < x < window[1].x or cupboard[0].x < x < cupboard[1].x
    mask = worker['daylight_meter_mask'](s)
    pixels = array('f')
    for y in range(height):
        for x in range(width):
            u,v=(x+.5)/width,(y+.5)/height
            # Avoid comparison at a silhouette to leave floating point freedom.
            if min(abs(u-p.x) for p in window+cupboard)>1e-4:
                assert mask(u,v)==indoors(u,v), (aspect,u,v)
            pixels.extend((.17,.17,.17) if indoors(u,v) else (4.,4.,4.))
    old = worker['meter_exposure'](pixels,width,height,3)
    corrected = worker['meter_exposure'](pixels,width,height,3,include=mask)
    assert old < -2 and math.isclose(corrected,1,abs_tol=.01),(old,corrected)
    assert worker['meter_exposure'](pixels,width,height,3,include=lambda u,v:False)==old
    dim_backdrop = array('f', (.003 if value >= 4 else value for value in pixels))
    assert worker['meter_exposure'](dim_backdrop,width,height,3,include=mask)==corrected
    # The room exposure excludes the whole window. The backdrop exposure
    # samples only rays that continue past the glazing to the world.
    backdrop_mask = worker['daylight_meter_mask'](s, backdrop=True)
    for u in (.2,.4,.6,.8):
        assert not backdrop_mask(u,.5)  # The wall is behind the pane.
    wall.visible_camera = False
    # Block the bottom half of the visible window with exterior paving.
    lower = quad('Exterior paving',(-20,-20,20,0),-3.8)
    bpy.context.view_layer.update()
    edge = world_to_camera_view(s,eye,Vector((0,0,-3.8))).y
    backdrop_mask = worker['daylight_meter_mask'](s, backdrop=True)
    samples = 0
    for u in (.2,.3,.4,.5,.6,.7,.8):
        if not (window[0].x < u < window[1].x and not cupboard[0].x < u < cupboard[1].x):
            continue
        assert backdrop_mask(u,(edge+1)/2)
        assert not backdrop_mask(u,edge/2)
        glass['lamna_window_diffuser'] = True
        bpy.context.view_layer.update()
        assert not worker['daylight_meter_mask'](s, backdrop=True)(u,(edge+1)/2)
        del glass['lamna_window_diffuser']
        bpy.context.view_layer.update()
        samples += 1
    assert samples > 0
    bpy.data.objects.remove(lower, do_unlink=True)
print('Room and backdrop masks passed for shifted landscape and portrait, foreground occlusion, opaque exterior surfaces and frosted glazing.')

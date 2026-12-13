"""Add registered oak maps to the four original catalogue seating GLBs.

Run with Blender in background mode and pass repository, input GLB directory,
and output directory after --. The input files must carry the original oak
albedo without normal or roughness maps.
"""
from array import array
import json
from pathlib import Path
import struct
import sys
import zlib

import bpy

root, inputs, outputs = map(Path, sys.argv[sys.argv.index('--')+1:])
texture_root = root / 'server' / 'scripts' / 'surfaces'
outputs.mkdir(parents=True, exist_ok=True)
texture_transform = 'KHR_texture_transform'

def png_chunk(label, data):
    return struct.pack('>I',len(data)) + label + data + struct.pack('>I',zlib.crc32(label+data))

def cropped_scan(file):
    image=bpy.data.images.load(str(file),check_existing=True)
    image.colorspace_settings.name='Non-Color'
    width,height=image.size
    assert width==height and width%256==0
    # These models share the same registered oak UV strip. The wrap padding
    # preserves filtering at that strip's texture boundary.
    border=width//256
    packed_width=width//8+border
    packed_height=height//2+border
    pixels=array('f',[0])*len(image.pixels)
    image.pixels.foreach_get(pixels)
    scanlines=bytearray()
    for row in range(packed_height):
        source_row=height-1-(height//2+row)%height
        scanlines.append(0)
        for col in range(packed_width):
            source_col=(col-border)%width
            start=(source_row*width+source_col)*4
            scanlines.extend(max(0,min(255,round(pixel*255))) for pixel in pixels[start:start+3])
    header=struct.pack('>IIBBBBB',packed_width,packed_height,8,2,0,0,0)
    png=b'\x89PNG\r\n\x1a\n'+png_chunk(b'IHDR',header)+png_chunk(b'IDAT',zlib.compress(scanlines,9))+png_chunk(b'IEND',b'')
    # Map original UVs to the cropped image without changing mesh UVs.
    affine={'offset':[border/packed_width,-(height/2)/packed_height],
            'scale':[width/packed_width,height/packed_height]}
    return png,affine

normal,transform=cropped_scan(texture_root/'oak-normal.jpg')
roughness,roughness_transform=cropped_scan(texture_root/'oak-roughness.jpg')
assert transform==roughness_transform

def mapped_seating(source,destination):
    data=source.read_bytes()
    magic,version,_,size,tag=struct.unpack_from('<4sIII4s',data)
    assert (magic,version,tag)==(b'glTF',2,b'JSON')
    model=json.loads(data[20:20+size])
    binary=bytearray(data[28+size:])
    woods=[m for m in model['materials'] if m['name'] in ('Oiled oak','Ebonized oak')]
    assert woods
    base_texture=woods[0]['pbrMetallicRoughness']['baseColorTexture']
    sampler=model['textures'][base_texture['index']].get('sampler')
    model.setdefault('extensionsUsed',[])
    if texture_transform not in model['extensionsUsed']:
        model['extensionsUsed'].append(texture_transform)

    def add_map(name,png):
        binary.extend(bytes(-len(binary)%4))
        view=len(model['bufferViews'])
        model['bufferViews'].append({'buffer':0,'byteOffset':len(binary),'byteLength':len(png)})
        binary.extend(png)
        image=len(model['images'])
        model['images'].append({'bufferView':view,'mimeType':'image/png','name':name})
        index=len(model['textures'])
        texture={'source':image}
        if sampler is not None:
            texture['sampler']=sampler
        model['textures'].append(texture)
        return {'index':index,'extensions':{texture_transform:transform}}

    normal_map=add_map('oak-normal',normal)
    roughness_map=add_map('oak-roughness',roughness)
    for material in woods:
        pbr=material['pbrMetallicRoughness']
        assert pbr['baseColorTexture']==base_texture and pbr['metallicFactor']==0
        assert 'normalTexture' not in material and 'metallicRoughnessTexture' not in pbr
        material['normalTexture']={**normal_map,'scale':.45}
        pbr['metallicRoughnessTexture']=roughness_map
        # The scan median is 139/255. Match that texel to the saved oil sheen.
        pbr['roughnessFactor']=pbr.get('roughnessFactor',1)*255/139
        assert pbr['roughnessFactor']<=1
    binary.extend(bytes(-len(binary)%4))
    model['buffers'][0]['byteLength']=len(binary)
    encoded=json.dumps(model,separators=(',',':')).encode('utf-8')
    encoded+=b' '*(-len(encoded)%4)
    header=struct.pack('<4sIII4s',b'glTF',2,28+len(encoded)+len(binary),len(encoded),b'JSON')
    destination.write_bytes(header+encoded+struct.pack('<I4s',len(binary),b'BIN\0')+binary)

for asset in ('studio-saddle-counter-stool','studio-saddle-counter-stool-linen',
              'studio-saddle-counter-stool-ebonized','studio-bentwood-dining-chair'):
    mapped_seating(inputs/(asset+'.glb'),outputs/(asset+'.glb'))

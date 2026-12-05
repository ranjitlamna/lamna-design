"""Prepare the licensed specimen sources for build-botanical-arrangements.py.

Usage: python scripts/fetch-botanical-sources.py <asset-cache-directory>
Pillow is needed for packing the publisher's greyscale leaf opacity into the colour atlas.
Downloads are an offline authoring step; the applications serve only the final bundled GLBs.
"""
import hashlib
import json
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit
from urllib.request import Request, urlopen
from PIL import Image


FLOWERS=('gazania','ursinia','empodium')
ORCHIDS={
    'phalaenopsis':('2249ec68-8cfc-464d-b7d7-60657464164a','Phalaenopsis_amabilis'),
    'Vanda':('5b4f1c68-b5c1-4932-92ca-3119afa8af18','Vanda_coerulea'),
    'lycaste':('5ff6e90a-4ddb-4eea-a69c-40970f85fbcb','Lycaste_virginalis'),
    'Phragmipedium':('6abe23ac-e640-4e9b-9beb-0046b18764e9','Phragmipedium__richteri_Wolf_River'),
}


def get(url):
    request=Request(url,headers={'User-Agent':'Lamna Design offline asset authoring'})
    with urlopen(request,timeout=100) as response:
        return response.read()


def verified(asset):
    data=get(asset['url'])
    if len(data)!=asset['size'] or hashlib.md5(data).hexdigest()!=asset['md5']:
        raise ValueError('Downloaded file differs from the publisher manifest')
    return data


def fetch_wildflower(name,cache):
    key='flower_'+name
    dest=cache/key
    dest.mkdir(exist_ok=True)
    source=json.loads(get('https://api.polyhaven.com/files/'+key))
    entry=source['gltf']['2k']['gltf']
    doc=json.loads(verified(entry))
    for resource in doc['buffers']+doc.get('images',[]):
        uri=resource['uri']
        # Upstream assets sometimes reference a shared texture directory above the model.
        # Store every verified dependency inside this model's cache directory.
        filename=Path(unquote(urlsplit(uri).path)).name
        resource['uri']=filename
        (dest/filename).write_bytes(verified(entry['include'][uri]))
    material=doc['materials'][0]
    index=material['pbrMetallicRoughness']['baseColorTexture']['index']
    albedo=doc['images'][doc['textures'][index]['source']]
    alpha=dest/(key+'_alpha.jpg')
    alpha.write_bytes(verified(source['Alpha']['2k']['jpg']))
    with Image.open(dest/albedo['uri']) as original, Image.open(alpha) as mask:
        rgba=original.convert('RGBA')
        rgba.putalpha(mask.convert('L'))
        albedo['uri']=key+'_leaves.png'
        albedo['mimeType']='image/png'
        rgba.save(dest/albedo['uri'])
    material.update(alphaMode='MASK',alphaCutoff=.38,doubleSided=True)
    (dest/'plants.gltf').write_text(json.dumps(doc),encoding='utf8')


def main():
    cache=Path(sys.argv[1]).resolve()
    cache.mkdir(parents=True,exist_ok=True)
    for name,(record,stem) in ORCHIDS.items():
        address='https://3d-api.si.edu/content/document/3d_package:'+record+'/'+stem+'-150k-2048-medium.glb'
        data=get(address)
        if data[:4]!=b'glTF' or int.from_bytes(data[8:12],'little')!=len(data):
            raise ValueError('Invalid Smithsonian GLB for '+stem)
        (cache/(name+'.glb')).write_bytes(data)
    for name in FLOWERS:
        fetch_wildflower(name,cache)


if __name__=='__main__':
    main()

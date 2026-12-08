#!/usr/bin/env python3
"""Download the CC0 assets the game uses and shrink them for the web.

Sources:
  * Poly Haven (https://polyhaven.com) - textures, skies, props. All CC0.
  * three.js example models (Xbot, a Mixamo mannequin) - temporary character
    until our own Mixamo export is committed under assets/mixamo/.

Run:  python3 scripts/fetch_assets.py      (needs Pillow)
Output goes to public/res/ and is committed, so builds never need network.
Models are stored as self-contained glTF .json files (buffers embedded),
because the artifact host serves no .bin/.glb files.
"""
import io
import json
import os
import sys
import urllib.request

from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'res')
API = 'https://api.polyhaven.com/files/'

# key used in code -> (poly haven id, diffuse size, normal size, rough size)
TEXTURES = {
    'asphalt': ('asphalt_02', 1024, 512, 256),
    'pavers': ('concrete_pavers', 1024, 512, 256),
    'grass': ('sparse_grass', 1024, 512, 256),
    'dirt': ('brown_mud_leaves_01', 1024, 512, 256),
    'concrete': ('concrete_floor_worn_001', 1024, 512, 256),
    'plasterA': ('beige_wall_001', 1024, 512, 256),
    'plasterB': ('worn_plaster_wall', 1024, 512, 256),
    'plasterC': ('painted_plaster_wall', 1024, 512, 256),
    'brick': ('brick_wall_02', 1024, 512, 256),
    'factory': ('factory_brick', 1024, 512, 256),
    'roofClay': ('clay_roof_tiles_02', 1024, 512, 256),
    'roofSlate': ('roof_slates_02', 1024, 512, 256),
    'roofFlat': ('bitumen', 512, 512, 256),
    'metal': ('rusty_corrugated_iron', 1024, 512, 256),
}

SKIES = {
    'day': 'kloofendal_overcast_puresky',
    'night': 'kloppenheim_07_puresky',
}

PROPS = [
    'Barrel_01', 'cardboard_box_01', 'wooden_crate_02', 'concrete_road_barrier',
    'trashbag', 'old_tyre', 'metal_jerrycan', 'street_lamp_01', 'stone_fire_pit',
    'covered_car', 'propane_tank', 'wooden_axe', 'painted_wooden_bench',
    'utility_box_01', 'medical_box', 'tree_stump_01', 'old_military_crate',
]
PROP_TEX = 512

CHARACTER_URL = 'https://raw.githubusercontent.com/mrdoob/three.js/r170/examples/models/gltf/Xbot.glb'


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'asset-fetch/1.0'})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def save_jpg(data, path, size, quality=82, grey=False):
    im = Image.open(io.BytesIO(data))
    im = im.convert('L' if grey else 'RGB')
    if max(im.size) > size:
        w, h = im.size
        s = size / max(w, h)
        im = im.resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, 'JPEG', quality=quality, optimize=True, progressive=True)


def fetch_textures():
    for key, (pid, ds, ns, rs) in TEXTURES.items():
        files = json.loads(get(API + pid))
        maps = {'diff': ('Diffuse', ds, False), 'nor': ('nor_gl', ns, False), 'rough': ('Rough', rs, True)}
        for suffix, (name, size, grey) in maps.items():
            out = os.path.join(ROOT, 'tex', f'{key}_{suffix}.jpg')
            if os.path.exists(out):
                continue
            url = files[name]['1k']['jpg']['url']
            save_jpg(get(url), out, size, 85 if suffix == 'nor' else 80, grey)
            print('tex', out)


def fetch_skies():
    for key, pid in SKIES.items():
        out = os.path.join(ROOT, 'sky', f'{key}.jpg')
        if os.path.exists(out):
            continue
        files = json.loads(get(API + pid))
        save_jpg(get(files['tonemapped']['url']), out, 2048, 82)
        print('sky', out)


def fetch_props():
    for pid in PROPS:
        folder = os.path.join(ROOT, 'props', pid)
        if os.path.exists(os.path.join(folder, pid + '.json')):
            continue
        if os.path.exists(os.path.join(folder, pid + '.gltf')):
            embed_gltf(folder, pid)
            continue
        files = json.loads(get(API + pid))
        g = files['gltf']['1k']['gltf']
        os.makedirs(folder, exist_ok=True)
        with open(os.path.join(folder, pid + '.gltf'), 'wb') as f:
            f.write(get(g['url']))
        for rel, info in g['include'].items():
            out = os.path.join(folder, rel)
            os.makedirs(os.path.dirname(out), exist_ok=True)
            data = get(info['url'])
            if rel.lower().endswith('.jpg'):
                save_jpg(data, out, PROP_TEX, 80)
            else:
                with open(out, 'wb') as f:
                    f.write(data)
        embed_gltf(folder, pid)
        print('prop', pid)


def embed_gltf(folder, pid):
    """gltf + bin -> one self-contained .json glTF (the web host serves no .bin)."""
    import base64
    src = os.path.join(folder, pid + '.gltf')
    if not os.path.exists(src):
        return
    j = json.load(open(src))
    for b in j['buffers']:
        uri = b.get('uri', '')
        if uri and not uri.startswith('data:'):
            data = open(os.path.join(folder, uri), 'rb').read()
            b['uri'] = 'data:application/octet-stream;base64,' + base64.b64encode(data).decode()
            os.remove(os.path.join(folder, uri))
    with open(os.path.join(folder, pid + '.json'), 'w') as f:
        json.dump(j, f, separators=(',', ':'))
    os.remove(src)


def glb_to_json(glb_path, out_path):
    import base64
    import struct
    b = open(glb_path, 'rb').read()
    off = 12
    j = None
    binchunk = b''
    while off < len(b):
        length, ctype = struct.unpack('<II', b[off:off + 8])
        chunk = b[off + 8:off + 8 + length]
        if ctype == 0x4E4F534A:
            j = json.loads(chunk)
        elif ctype == 0x004E4942:
            binchunk = chunk
        off += 8 + length
    j['buffers'][0]['uri'] = 'data:application/octet-stream;base64,' + base64.b64encode(binchunk).decode()
    with open(out_path, 'w') as f:
        json.dump(j, f, separators=(',', ':'))
    os.remove(glb_path)


def fetch_character():
    final = os.path.join(ROOT, 'character', 'xbot.json')
    if os.path.exists(final):
        return
    out = os.path.join(ROOT, 'character', 'xbot.glb')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    if not os.path.exists(out):
        with open(out, 'wb') as f:
            f.write(get(CHARACTER_URL))
    glb_to_json(out, final)
    print('character', final)


if __name__ == '__main__':
    what = sys.argv[1:] or ['textures', 'skies', 'props', 'character']
    if 'textures' in what:
        fetch_textures()
    if 'skies' in what:
        fetch_skies()
    if 'props' in what:
        fetch_props()
    if 'character' in what:
        fetch_character()

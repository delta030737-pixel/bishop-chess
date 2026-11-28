#!/usr/bin/env python3
"""Optional: download the full-size Stockfish 19 NNUE builds (~94 MB each) into ./engine.

The bundled "lite" builds are already far stronger than any human player. The full network
is objectively stronger still, at the cost of a large download and slower first load.

    python3 tools/fetch_full_engine.py

After it finishes, engine/manifest.json is switched to {"full": true} and the game picks the
full engine automatically (multi-threaded when served with serve.py, single-threaded otherwise).
Source: https://github.com/nmrugg/stockfish.js/releases (GPLv3)
"""
import json, os, sys, urllib.request

VERSION = 'v19.0.1'
BASE = f'https://github.com/nmrugg/stockfish.js/releases/download/{VERSION}/'
FILES = ['stockfish-19.js', 'stockfish-19.wasm', 'stockfish-19-single.js', 'stockfish-19-single.wasm']
ENGINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'engine')

def fetch(name):
    dest = os.path.join(ENGINE, name)
    if os.path.exists(dest) and os.path.getsize(dest) > 1000:
        print('  already present:', name); return
    print('  downloading', name, '...', flush=True)
    tmp = dest + '.part'
    with urllib.request.urlopen(BASE + name) as r, open(tmp, 'wb') as f:
        total = int(r.headers.get('content-length') or 0); done = 0
        while True:
            chunk = r.read(1 << 20)
            if not chunk: break
            f.write(chunk); done += len(chunk)
            if total: print(f'\r    {done * 100 // total:3d}%', end='', flush=True)
    print()
    os.replace(tmp, dest)

if __name__ == '__main__':
    try:
        for n in FILES: fetch(n)
    except Exception as e:
        print('Download failed:', e, file=sys.stderr); sys.exit(1)
    with open(os.path.join(ENGINE, 'manifest.json'), 'w') as f:
        json.dump({'full': True}, f)
    print('Done. The game will now use the full Stockfish 19 NNUE engine.')

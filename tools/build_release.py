#!/usr/bin/env python3
"""Create a player-facing release in ./dist: the game without development tools.
Removes js/dev-tools.js (the relationship testing panel), tests/ and tools/.
    python3 tools/build_release.py
"""
import os, shutil
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
DIST = os.path.join(ROOT, 'dist')
KEEP = ['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'vendor', 'engine', 'assets']
if os.path.exists(DIST): shutil.rmtree(DIST)
os.makedirs(DIST)
for item in KEEP:
    src = os.path.join(ROOT, item)
    if os.path.isdir(src):
        shutil.copytree(src, os.path.join(DIST, item), ignore=shutil.ignore_patterns('source', '__pycache__'))
    elif os.path.exists(src):
        shutil.copy2(src, DIST)
dev = os.path.join(DIST, 'js', 'dev-tools.js')
if os.path.exists(dev): os.remove(dev)
assert not os.path.exists(dev)
# GitHub Pages: don't run Jekyll over the files
open(os.path.join(DIST, '.nojekyll'), 'w').close()
# Fill the service worker's precache list + a fresh version so updates reach players
import time, json
files = []
for base, _, names in os.walk(DIST):
    for n in names:
        rel = os.path.relpath(os.path.join(base, n), DIST).replace(os.sep, '/')
        if rel in ('sw.js', '.nojekyll') or rel.endswith('.txt') or rel.startswith('engine/stockfish-19-lite.'): continue
        files.append('./' + rel)
files = sorted(files) + ['./']
sw = open(os.path.join(DIST, 'sw.js')).read()
sw = sw.replace("const VERSION = 'dev';", "const VERSION = '%s';" % time.strftime('%Y%m%d%H%M%S'))
sw = sw.replace("const PRECACHE = [];", 'const PRECACHE = ' + json.dumps(files) + ';')
open(os.path.join(DIST, 'sw.js'), 'w').write(sw)
print('Release written to', DIST, '(dev tools removed,', len(files), 'files precached)')

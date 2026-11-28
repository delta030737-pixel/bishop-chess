#!/usr/bin/env bash
# Publish the current source to GitHub Pages (branch gh-pages).
# Usage (from the repo root, after committing your changes to main):
#   bash tools/deploy_gh_pages.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
python3 "$ROOT/tools/build_release.py"
TMP="$(mktemp -d)"
REMOTE="$(git -C "$ROOT" remote get-url origin)"
git clone --quiet --depth 1 --branch gh-pages "$REMOTE" "$TMP" 2>/dev/null || { git -C "$TMP" init -q -b gh-pages; git -C "$TMP" remote add origin "$REMOTE"; }
find "$TMP" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -r "$ROOT/dist/." "$TMP/"
git -C "$TMP" add -A
git -C "$TMP" commit -qm "Deploy $(date -u +%Y-%m-%dT%H:%MZ)" || { echo "Nothing changed."; exit 0; }
git -C "$TMP" push origin gh-pages
echo "Pushed. GitHub Pages updates in about a minute."

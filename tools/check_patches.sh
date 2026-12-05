#!/bin/sh
# Re-apply patches/ to the pinned upstream files and compare with src/engine/.
set -eu
cd "$(dirname "$0")/.."
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/js"
for f in upstream/wolf3d-browser/js/*.js; do tr -d '\r' < "$f" > "$tmp/js/$(basename "$f")"; done
for p in patches/*.patch; do patch -s -d "$tmp" -p1 < "$p"; done
for f in src/engine/*.js; do
  b=$(basename "$f")
  if [ -f "patches/$b.patch" ]; then cmp "$f" "$tmp/js/$b"; else cmp "$f" "upstream/wolf3d-browser/js/$b"; fi
done
echo "patches reproduce src/engine exactly"

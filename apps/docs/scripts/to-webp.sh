#!/usr/bin/env bash
# Converts the desktop captures (.github/assets/captures/wide/*.png, 2880 px) to the docs' and the
# landing page's WebP copies (1600 px, q80), and fills names older pages still use from the closest
# new capture (tickets and draw results are public receipt pages).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
SRC="$ROOT/.github/assets/captures/wide"
for dest in "$ROOT/apps/docs/public/shots/wide" "$ROOT/apps/site/public/shots/wide"; do
  mkdir -p "$dest"
  for f in "$SRC"/*.png; do
    name="$(basename "$f" .png)"
    out="$dest/$name.webp"
    if [ ! -f "$out" ] || [ "$f" -nt "$out" ]; then magick "$f" -resize 1600x -quality 80 "$out"; fi
  done
  alias() { [ -f "$dest/$2.webp" ] && cp "$dest/$2.webp" "$dest/$1.webp" || true; }
  alias draw-won receipt-vp6y13
  alias draw-claim receipt-czn740
  alias draw-claimed receipt-czn740
  alias draw-lost receipt-09znbd
  alias ticket receipt-52s73a
  alias event-entered receipt-52s73a
  alias event-already-answered respond-already-answered
  alias door-scan door-phone-tickets
  alias door-phone-already door-phone-tickets
  alias editor-preview-phone editor-theme
  alias announcement-posted results-draw
  alias editor-published form-overview
done
# The landing hero: the Overview without the empty page below it.
for s in light dark; do [ -f "$SRC/hero-$s.png" ] && magick "$SRC/hero-$s.png" -crop 2880x1500+0+0 +repage -resize 1600x -quality 82 "$ROOT/apps/site/public/shots/wide/hero-$s.webp"; done
echo "converted $(ls "$SRC"/*.png | wc -l | tr -d ' ') captures"

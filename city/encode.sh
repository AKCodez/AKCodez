#!/usr/bin/env bash
# out/frames/*.png -> the film (AVIF), a lighter fallback (WebP) and a still for people who turn motion off
set -euo pipefail
cd "$(dirname "$0")/../out"
n=$(ls frames/*.png | wc -l); [ "$n" -eq 384 ] || { echo "expected 384 frames, got $n"; exit 1; }
mkdir -p art
ffmpeg -v error -y -framerate 24 -i frames/%04d.png -c:v libsvtav1 -preset 5 -crf "${CRF:-41}" -pix_fmt yuv420p10le -loop 0 art/city.avif &
ffmpeg -v error -y -framerate 24 -i frames/%04d.png -vf "fps=12,scale=960:-2:flags=lanczos" -c:v libwebp_anim -q:v 42 -compression_level 5 -loop 0 art/city.webp &
ffmpeg -v error -y -i frames/0000.png -q:v 2 art/poster.jpg &
wait -n; wait -n; wait -n
ls -l art
max=5000000; for f in art/city.avif art/city.webp; do [ "$(wc -c < $f)" -lt $max ] || { echo "$f is over GitHub's 5 MB proxy limit"; exit 1; }; done

#!/bin/sh
# Makes dist/snow-day-tycoon.zip: just the files the game needs (no tools, tests, store art or Blender files).
# Upload this zip to CrazyGames / GameDistribution / itch.io. Run from the repository folder: sh tools/package.sh
set -e
cd "$(dirname "$0")/.."
mkdir -p dist
rm -f dist/snow-day-tycoon.zip
zip -qr dist/snow-day-tycoon.zip index.html style.css js vendor -x '*.DS_Store'
ls -l dist/snow-day-tycoon.zip

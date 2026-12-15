#!/usr/bin/env bash
# Rebuild the bundled Noto Serif SC subset (SIL OFL 1.1) from the display strings in src/i18n/strings.ts.
# Needs: Node 22, python3 with fontTools + brotli, and NotoSerifSC[wght].ttf from
# https://github.com/google/fonts/tree/main/ofl/notoserifsc downloaded to $SRC (never committed).
set -euo pipefail
PROJ="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="${WORK:-/tmp/hfd-fonts}"
SRC="${SRC:-$WORK/NotoSerifSC-wght.ttf}"
mkdir -p "$WORK"
node "$PROJ/tools/fonts/glyphs.mjs" "$PROJ" "$WORK"
for w in 400 600; do
  python3 -m fontTools.varLib.instancer "$SRC" wght=$w -o "$WORK/inst$w.ttf" -q
  python3 -m fontTools.subset "$WORK/inst$w.ttf" --text-file="$WORK/glyphs$w.txt" \
    --layout-features='kern,liga,locl,palt,vpal,halt,pwid' --flavor=woff2 --no-hinting --desubroutinize \
    --name-IDs='*' --output-file="$PROJ/public/fonts/noto-serif-sc-$w.woff2"
done
ls -la "$PROJ/public/fonts"

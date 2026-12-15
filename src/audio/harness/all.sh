#!/bin/bash
# Full audio harness run: starts its own no-HMR vite on :4304, renders, measures, stops.
#   src/audio/harness/all.sh <outdir> [--montage-only|--no-montage]
# Outputs: foley/*.wav + foley.json + foley_sheet.png, ir/*.wav + rt60.json,
#          route.wav / automation.wav + route_report.json + route_spectrogram.png,
#          montage/{events_shotN.json, shotN_raw.wav, the_way_home_montage.wav (+ report, spectrogram)}
set -euo pipefail
OUT="${1:?outdir}"; MODE="${2:-all}"
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$ROOT"
mkdir -p "$OUT"
npx vite --config src/audio/harness/vite.harness.config.mjs > "$OUT/vite.log" 2>&1 &
VPID=$!
trap 'kill $VPID 2>/dev/null || true' EXIT
for i in $(seq 1 50); do curl -sf http://127.0.0.1:4304/ > /dev/null && break; sleep 0.2; done
H=src/audio/harness
F=tools/montage/foley.py
python3 $F selftest
if [ "$MODE" != "--montage-only" ]; then
  node $H/run.mjs foley "$OUT/foley"
  python3 $F analyze --isolated "$OUT"/foley/*.wav --json "$OUT/foley.json" --sheet "$OUT/foley_sheet.png" | tail -1
  node $H/run.mjs ir "$OUT/ir"
  python3 $F rt60 "$OUT"/ir/*.wav --json "$OUT/rt60.json"
  node $H/route.mjs > "$OUT/route.json"
  node $H/route.mjs --automation > "$OUT/automation.json"
  node $H/run.mjs route "$OUT" "$OUT/route.json"
  node $H/run.mjs route "$OUT" "$OUT/automation.json"
  python3 $F analyze "$OUT/route.wav" "$OUT/automation.wav" --json "$OUT/route_report.json" | cut -c1-400
fi
if [ "$MODE" != "--no-montage" ]; then
  node $H/run.mjs record "$OUT/montage" | cut -c1-300
  node $H/run.mjs montage "$OUT/montage"
  python3 $F montage "$OUT/montage" "$OUT/montage/the_way_home_montage.wav" | head -12
fi

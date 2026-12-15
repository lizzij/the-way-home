#!/bin/bash
# usage: encode.sh <framesdir/all> <audio.wav> <out.mp4> [expected_frames=255]
# Refuses to overwrite an existing file unless FORCE=1.
set -euo pipefail
FR="$1"; WAV="$2"; OUT="$3"; EXPECT="${4:-255}"
n=$(ls "$FR"/*.png | wc -l)
[ "$n" -eq "$EXPECT" ] || { echo "expected $EXPECT frames, got $n"; exit 1; }
[ ! -e "$OUT" ] || [ "${FORCE:-0}" = 1 ] || { echo "$OUT exists; set FORCE=1 to overwrite"; exit 1; }
DUR=$(python3 -c "print(f'{$n/30:.6f}')")
echo "== wav"; ffprobe -v error -show_entries stream=codec_name,sample_rate,channels,duration -of compact "$WAV"
/usr/bin/ffmpeg -y -hide_banner -loglevel error \
  -framerate 30 -start_number 0 -i "$FR/%04d.png" -i "$WAV" \
  -map 0:v:0 -map 1:a:0 \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709" \
  -c:v libx264 -preset slow -crf 16 -pix_fmt yuv420p -r 30 -frames:v "$n" \
  -profile:v high -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:a aac -b:a 192k -ar 48000 -ac 2 -t "$DUR" \
  -movflags +faststart "$OUT"
echo "== ffprobe"
ffprobe -v error -show_entries stream=codec_name,profile,width,height,pix_fmt,r_frame_rate,avg_frame_rate,nb_frames,duration,sample_rate,channels,bit_rate -show_entries format=duration,size -of compact "$OUT"
echo "== counted frames"
ffprobe -v error -count_frames -select_streams v:0 -show_entries stream=nb_read_frames -of csv=p=0 "$OUT"
echo "== scene cuts (scdet)"
ffmpeg -hide_banner -nostats -i "$OUT" -vf "scdet=threshold=8:sc_pass=0" -an -f null - 2>&1 | grep -o "lavfi.scd.time: [0-9.]*" || true
echo "== loudness"
ffmpeg -hide_banner -nostats -i "$OUT" -vn -af ebur128=peak=true -f null - 2>&1 | grep -E "^\s+(I:|Peak:)" || true
echo "== faststart (moov before mdat?)"
python3 - "$OUT" <<'EOF'
import sys, struct
f = open(sys.argv[1], 'rb'); order = []
while True:
    h = f.read(8)
    if len(h) < 8: break
    size, typ = struct.unpack('>I4s', h)
    if size == 1: size = struct.unpack('>Q', f.read(8))[0]; f.seek(size - 16, 1)
    else: f.seek(size - 8, 1)
    order.append(typ.decode())
print(order)
EOF
md5sum "$OUT"

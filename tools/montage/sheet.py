"""Montage contact sheets.

usage:
  sheet.py <all_dir> <out.png> [keyframes=20,56,93,129,159,230]
      6-panel 16:9 sheet (3x2), one representative frame per shot (global frame index).
  sheet.py <all_dir> <out.png> --fml [counts=36,36,42,30,30,81]
      first / middle / last frame of every shot, one row per shot, labelled with the
      shot number, global frame index and time.
"""
import sys

from PIL import Image, ImageDraw

ALL, OUT = sys.argv[1], sys.argv[2]
BG = (14, 14, 18)
FG = (235, 225, 200)

if len(sys.argv) > 3 and sys.argv[3] == '--fml':
    counts = [int(a) for a in (sys.argv[4] if len(sys.argv) > 4 else '36,36,42,30,30,81').split(',')]
    PW, PH, G, LH = 640, 360, 10, 18
    W = 3 * PW + 4 * G
    H = len(counts) * (PH + LH + G) + G
    sheet = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(sheet)
    start = 0
    for r, n in enumerate(counts):
        y = G + r * (PH + LH + G)
        for c, local in enumerate((0, n // 2, n - 1)):
            fi = start + local
            im = Image.open(f'{ALL}/{fi:04d}.png').convert('RGB').resize((PW, PH), Image.LANCZOS)
            x = G + c * (PW + G)
            d.text((x, y + 3), f'shot {r + 1}  {("first", "mid", "last")[c]}  frame {fi}  t={fi / 30:.2f}s', fill=FG)
            sheet.paste(im, (x, y + LH))
        start += n
    sheet.save(OUT)
    print(OUT, sheet.size)
    sys.exit(0)

# representative keyframe per shot (global frame index)
KEY = [int(a) for a in (sys.argv[3].split(',') if len(sys.argv) > 3 else '20,56,93,129,159,230'.split(','))]
PW, PH, G = 960, 540, 12
W = 3 * PW + 4 * G
H = 2 * PH + 3 * G
sheet = Image.new('RGB', (W, H), BG)
for k, fi in enumerate(KEY):
    im = Image.open(f'{ALL}/{fi:04d}.png').convert('RGB').resize((PW, PH), Image.LANCZOS)
    x = G + (k % 3) * (PW + G)
    y = G + (k // 3) * (PH + G)
    sheet.paste(im, (x, y))
sheet.save(OUT)
print(OUT, sheet.size)

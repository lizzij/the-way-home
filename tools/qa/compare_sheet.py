"""Before/after sheets from tools/qa/compare.mjs output.

usage: python3 tools/qa/compare_sheet.py <compareRoot> <sheetDir> [before=baseline] [after=current]

For every viewport x scene it writes, into <sheetDir>:
  ba_<vp>_<n>_<scene>_still.png   before | after stills, full size
  ba_<vp>_<n>_<scene>_seq.png     6-frame walk/stop strip, before row over after row
  ba_<vp>_<n>_<scene>_exit.png    8-frame transition strip, before row over after row
  ba_montage_shots.png            first/mid/last frame of each montage shot, before vs after
"""
import glob
import os
import sys

from PIL import Image, ImageDraw

ROOT, OUT = sys.argv[1], sys.argv[2]
BEFORE = sys.argv[3] if len(sys.argv) > 3 else 'baseline'
AFTER = sys.argv[4] if len(sys.argv) > 4 else 'current'
os.makedirs(OUT, exist_ok=True)
BG = (14, 14, 18)
FG = (235, 225, 200)


def label(im, text):
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, 8 + 7 * len(text), 16], fill=(0, 0, 0))
    d.text((4, 3), text, fill=FG)
    return im


def thumb(p, w):
    im = Image.open(p).convert('RGB')
    h = round(im.height * w / im.width)
    return im.resize((w, h), Image.LANCZOS)


def pick(files, n):
    if len(files) <= n:
        return files
    return [files[round(i * (len(files) - 1) / (n - 1))] for i in range(n)]


def strip_rows(rows, w, gap=6):
    """rows: list of (label, [paths]); one row per build."""
    ims = [[thumb(p, w) for p in ps] for _, ps in rows]
    th = max((im.height for r in ims for im in r), default=10)
    ncol = max((len(r) for r in ims), default=1)
    sheet = Image.new('RGB', (gap + ncol * (w + gap), gap + len(rows) * (th + gap + 18)), BG)
    y = gap
    for (name, _), r in zip(rows, ims):
        ImageDraw.Draw(sheet).text((gap, y), name, fill=FG)
        y += 16
        for i, im in enumerate(r):
            sheet.paste(im, (gap + i * (w + gap), y))
        y += th + gap
    return sheet


builds = [b for b in (BEFORE, AFTER) if os.path.isdir(os.path.join(ROOT, b))]
written = []
stills = sorted(os.path.basename(p) for p in glob.glob(os.path.join(ROOT, builds[0], '*_still.png')))
stills = [s for s in stills] + sorted(os.path.basename(p) for p in glob.glob(os.path.join(ROOT, builds[0], '*_title.png')))
for s in stills:
    tag = s.replace('_still.png', '').replace('.png', '')
    ims = [label(Image.open(os.path.join(ROOT, b, s)).convert('RGB'), b) for b in builds if os.path.exists(os.path.join(ROOT, b, s))]
    W = sum(i.width for i in ims) + 8 * (len(ims) + 1)
    H = max(i.height for i in ims) + 16
    sheet = Image.new('RGB', (W, H), BG)
    x = 8
    for im in ims:
        sheet.paste(im, (x, 8))
        x += im.width + 8
    p = os.path.join(OUT, f'ba_{tag}_still.png')
    sheet.save(p)
    written.append(p)
    for kind, n in (('seq', 6), ('exit', 8)):
        rows = []
        for b in builds:
            fs = sorted(glob.glob(os.path.join(ROOT, b, f'{tag}_{kind}', '*.png')))
            if fs:
                rows.append((f'{b} ({len(fs)} frames)', pick(fs, n)))
        if rows:
            w = 300 if tag.startswith('desk') else 140
            p = os.path.join(OUT, f'ba_{tag}_{kind}.png')
            strip_rows(rows, w).save(p)
            written.append(p)

rows = []
for b in builds:
    for s in range(1, 7):
        fs = sorted(glob.glob(os.path.join(ROOT, b, f'shot{s}', '*.png')))
        if fs:
            rows.append((f'{b} shot {s}', [fs[0], fs[len(fs) // 2], fs[-1]]))
if rows:
    order = sorted(rows, key=lambda r: (r[0].split()[-1], r[0]))  # shot-major: before then after
    p = os.path.join(OUT, 'ba_montage_shots.png')
    strip_rows(order, 384).save(p)
    written.append(p)
print('\n'.join(written))

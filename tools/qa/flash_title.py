"""Mean relative luminance (and max channel) of each page screenshot in a dir, sorted by name.

usage: python3 tools/qa/flash_title.py <dir>   -> JSON [[meanL, maxChannel], ...]
"""
import glob
import json
import os
import sys

import numpy as np
from PIL import Image

out = []
for p in sorted(glob.glob(os.path.join(sys.argv[1], '*.jpg')) + glob.glob(os.path.join(sys.argv[1], '*.png'))):
    a = np.asarray(Image.open(p).convert('RGB').resize((320, 200)), dtype=np.float64) / 255.0
    lin = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    L = 0.2126 * lin[..., 0] + 0.7152 * lin[..., 1] + 0.0722 * lin[..., 2]
    out.append([round(float(L.mean()), 5), int(a.max() * 255)])
print(json.dumps(out))

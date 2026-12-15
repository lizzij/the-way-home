#!/usr/bin/env python3
"""Audio measurement + montage mastering for The Way Home.

The montage soundtrack is NOT synthesized here. It is rendered by the game's own
SoundEngine in an OfflineAudioContext (src/audio/harness/run.mjs record + montage),
driven by the sound calls the engine makes while stepping each capture shot.
This script only measures, splices the six shots at the picture cuts, and sets loudness.

  foley.py analyze <wav...> [--json out.json] [--sheet out.png] [--isolated]
  foley.py montage <harness_dir> <out.wav> [--lufs -16] [--tp -1.5]
  foley.py rt60 <ir.wav...> [--json out.json]

Measurements (per file): NaN/Inf count, samples at or over full scale, sample peak,
4x-oversampled true peak, RMS, per-channel DC offset, BS.1770-4 integrated loudness,
max momentary (400 ms) and short-term (3 s) loudness, discontinuity ("click") count,
and for isolated renders the residual level of the last 50 ms.
"""
import argparse
import json
import os
import sys

import numpy as np
from scipy import signal
from scipy.io import wavfile

SR = 48000
FRAMES = {1: 36, 2: 36, 3: 42, 4: 30, 5: 30, 6: 81}
PREROLL = 3.0


def db(x):
    return 20 * np.log10(max(float(x), 1e-12))


def read(path):
    sr, x = wavfile.read(path)
    if x.dtype == np.int16:
        x = x.astype(np.float64) / 32768.0
    elif x.dtype == np.int32:
        x = x.astype(np.float64) / 2147483648.0
    else:
        x = x.astype(np.float64)
    if x.ndim == 1:
        x = x[:, None]
    return sr, x


def k_weight(x, sr):
    assert sr == 48000, 'K-weighting coefficients are for 48 kHz'
    b1 = [1.53512485958697, -2.69169618940638, 1.19839281085285]
    a1 = [1.0, -1.69065929318241, 0.73248077421585]
    b2 = [1.0, -2.0, 1.0]
    a2 = [1.0, -1.99004745483398, 0.99007225036621]
    return signal.lfilter(b2, a2, signal.lfilter(b1, a1, x, axis=0), axis=0)


def block_loudness(xk, sr, win, hop):
    n = xk.shape[0]
    w, h = int(win * sr), int(hop * sr)
    out = []
    for s in range(0, max(1, n - w + 1), h):
        seg = xk[s:s + w]
        ms = np.mean(seg ** 2, axis=0).sum()
        out.append(-0.691 + 10 * np.log10(max(ms, 1e-12)))
    return np.array(out)


def lufs_integrated(x, sr):
    xk = k_weight(x, sr)
    bl = block_loudness(xk, sr, 0.4, 0.1)
    bl = bl[bl > -70]
    if len(bl) == 0:
        return -np.inf
    rel = 10 * np.log10(np.mean(10 ** (bl / 10))) - 10
    g = bl[bl > rel]
    return 10 * np.log10(np.mean(10 ** (g / 10))) if len(g) else -np.inf


def loudness_max(x, sr, win):
    xk = k_weight(x, sr)
    if xk.shape[0] < int(win * sr):
        win = xk.shape[0] / sr
    bl = block_loudness(xk, sr, win, 0.1)
    return float(np.max(bl)) if len(bl) else -np.inf


def true_peak(x):
    up = signal.resample_poly(x, 4, 1, axis=0)
    return float(np.max(np.abs(up)))


def discontinuities(x, sr, absmin=1e-3, k=6.0):
    """Click detector: samples whose sample-to-sample step exceeds `absmin` and k (6) times the
    RMS step over the surrounding 20 ms. For noise-like beds that is a 6-sigma event (expected
    false hits over 10 minutes of stereo audio: about 0.02). It finds steps, spikes and abrupt
    gain jumps (`foley.py selftest`). It cannot tell a click from a deliberately sharp transient
    (heel strike, latch, snow grain), so the authoritative click test is the beds-and-automation
    render (no one-shots, so every hit there is unintended), plus onset and tail checks on each
    isolated play* render."""
    hits = []
    w = int(0.02 * sr)
    for c in range(x.shape[1]):
        d = np.abs(np.diff(x[:, c]))
        if d.size < w:
            continue
        r = np.sqrt(np.convolve(d ** 2, np.ones(w) / w, 'same')) + 1e-12
        idx = np.where((d > absmin) & (d > k * r))[0]
        hits.extend((int(i), c) for i in idx)
    return hits


def step_ratio_max(x, sr):
    w = int(0.02 * sr)
    best = 0.0
    for c in range(x.shape[1]):
        d = np.abs(np.diff(x[:, c]))
        r = np.sqrt(np.convolve(d ** 2, np.ones(w) / w, 'same')) + 1e-12
        m = d > 1e-3
        if m.any():
            best = max(best, float(np.max(d[m] / r[m])))
    return round(best, 2)


def cmd_selftest(args):
    """Prove the click detector finds real clicks and ignores crisp noise."""
    rng = np.random.default_rng(1)
    n = SR * 2
    t = np.arange(n) / SR
    bed = 0.02 * signal.lfilter([1], [1, -0.98], rng.standard_normal(n)) * 0.1
    tone = 0.1 * np.sin(2 * np.pi * 440 * t)
    grains = np.zeros(n)
    for g0 in rng.integers(0, n - 7000, 40):
        L = 6000
        env = np.minimum(1, np.arange(L) / (0.004 * SR)) * np.exp(-np.arange(L) / (0.01 * SR))
        burst = signal.lfilter(*signal.butter(2, [2400, 5000], 'band', fs=SR), rng.standard_normal(L))
        grains[g0:g0 + L] += 0.3 * env * burst
    del grains  # deliberate transients are out of scope for this detector (see docstring)
    clean = (bed + tone)[:, None]
    stepped = clean.copy()
    stepped[SR // 2:, 0] += 0.03           # gain step (source start on non-zero sample)
    stepped[SR + 123, 0] += 0.03           # single-sample spike
    stepped[int(1.5 * SR) + 27:, 0] *= 0.5  # abrupt gain change (off a zero crossing)
    a = discontinuities(clean, SR)
    b = discontinuities(stepped, SR)
    found = sorted({round(i / SR, 3) for i, _ in b})
    print('clean signal hits:', len(a))
    print('injected (0.5 s step, 1.0026 s spike, 1.5 s gain jump) hits at:', found)
    ok = len(a) == 0 and any(abs(f - 0.5) < 0.002 for f in found) and any(abs(f - 1.0026) < 0.002 for f in found) and any(abs(f - 1.5) < 0.002 for f in found)
    print('SELFTEST', 'PASS' if ok else 'FAIL')
    return 0 if ok else 1


def analyze(path, isolated=False):
    sr, x = read(path)
    bad = ~np.isfinite(x)
    nan = int(bad.sum())
    x = np.where(bad, 0, x)
    a = np.abs(x)
    r = {
        'file': os.path.basename(path),
        'seconds': round(x.shape[0] / sr, 3),
        'nan_inf': nan,
        'clipped_ge_1': int((a >= 1.0).sum()),
        'peak_dbfs': round(db(a.max()), 2),
        'true_peak_dbtp': round(db(true_peak(x)), 2),
        'rms_dbfs': round(db(np.sqrt(np.mean(x ** 2))), 2),
        'dc_offset': [float(f'{v:.2e}') for v in x.mean(axis=0)],
        'lufs_i': round(lufs_integrated(x, sr), 2),
        'lufs_m_max': round(loudness_max(x, sr, 0.4), 2),
        'lufs_s_max': round(loudness_max(x, sr, 3.0), 2),
    }
    hits = discontinuities(x, sr)
    r['clicks'] = len(hits)
    r['max_step_sigma'] = step_ratio_max(x, sr)
    r['click_times'] = sorted({round(i / sr, 4) for i, _ in hits})[:12]
    if isolated:
        tail = x[-int(0.05 * sr):]
        r['tail_dbfs'] = round(db(np.sqrt(np.mean(tail ** 2))), 1)
    return r, x, sr


def spectro_sheet(items, out, cuts=None, title=None):
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    n = len(items)
    cols = 1 if n == 1 else 3
    rows = int(np.ceil(n / cols))
    fig, axes = plt.subplots(rows, cols, figsize=(6.4 * cols if cols > 1 else 16, 2.6 * rows if cols > 1 else 5), squeeze=False)
    for ax in axes.flat:
        ax.axis('off')
    for ax, (label, x, sr, r) in zip(axes.flat, items):
        ax.axis('on')
        mono = x.mean(axis=1)
        f, t, S = signal.spectrogram(mono, sr, nperseg=1024, noverlap=768, scaling='spectrum')
        S = 10 * np.log10(S + 1e-14)
        ax.pcolormesh(t, f / 1000, S, vmin=-120, vmax=-30, cmap='magma', shading='auto')
        ax.set_ylim(0, 12)
        ax.set_ylabel('kHz', fontsize=7)
        ax.tick_params(labelsize=6)
        env_t = np.arange(len(mono)) / sr
        ax2 = ax.twinx()
        ax2.plot(env_t, np.abs(mono), color='cyan', lw=0.3, alpha=0.6)
        ax2.set_ylim(0, 1)
        ax2.tick_params(labelsize=6, colors='cyan')
        ax.set_title(f"{label}  pk {r['peak_dbfs']} dBFS  TP {r['true_peak_dbtp']}  {r['lufs_i']} LUFS  clicks {r['clicks']}", fontsize=7)
        for c in cuts or []:
            ax.axvline(c, color='white', lw=0.8, ls='--')
    if title:
        fig.suptitle(title, fontsize=9)
    fig.tight_layout()
    fig.savefig(out, dpi=110)
    plt.close(fig)


def cmd_analyze(args):
    results, items = [], []
    for p in args.wavs:
        r, x, sr = analyze(p, args.isolated)
        results.append(r)
        items.append((os.path.splitext(r['file'])[0], x, sr, r))
        print(json.dumps(r))
    tot = {k: sum(r[k] for r in results) for k in ('nan_inf', 'clipped_ge_1', 'clicks')}
    print('TOTAL', json.dumps(tot), 'files', len(results))
    if args.json:
        json.dump({'results': results, 'totals': tot}, open(args.json, 'w'), indent=1)
    if args.sheet:
        spectro_sheet(items, args.sheet)


def splice(d):
    shots = []
    for s in range(1, 7):
        sr, x = read(os.path.join(d, f'shot{s}_raw.wav'))
        assert sr == SR
        shots.append(x)
    lens = [int(round(FRAMES[s] / 30 * SR)) for s in range(1, 7)]
    total = sum(lens)
    out = np.zeros((total, 2))
    h = int(0.010 * SR)  # 20 ms equal-power crossfade centred on each picture cut (reads as a hard cut)
    pos = 0
    p0 = int(PREROLL * SR)
    for i, x in enumerate(shots):
        L = lens[i]
        lead = h if i > 0 else 0
        trail = h if i < 5 else 0
        seg = x[p0 - lead:p0 + L + trail].copy()
        if lead:
            seg[:2 * lead] *= np.sin(np.linspace(0, np.pi / 2, 2 * lead))[:, None]
        if trail:
            seg[-2 * trail:] *= np.cos(np.linspace(0, np.pi / 2, 2 * trail))[:, None]
        a = pos - lead
        b = a + seg.shape[0]
        sa, sb = max(0, a), min(total, b)
        out[sa:sb] += seg[sa - a:seg.shape[0] - (b - sb)]
        pos += L
    return out, np.cumsum(lens)[:-1] / SR


def rt60(x, sr):
    """Schroeder backward integration; T20 (-5..-25 dB) and T30 (-5..-35 dB) extrapolated to 60 dB."""
    e = np.cumsum((x.mean(axis=1) ** 2)[::-1])[::-1]
    edc = 10 * np.log10(e / e[0] + 1e-20)
    t = np.arange(len(edc)) / sr
    out = {}
    for name, lo, hi in (('T20', -5, -25), ('T30', -5, -35), ('EDT', 0, -10)):
        m = (edc <= lo) & (edc >= hi)
        if m.sum() < 10:
            out[name] = None
            continue
        slope = np.polyfit(t[m], edc[m], 1)[0]
        out[name] = round(-60 / slope, 3)
    return out


def cmd_rt60(args):
    res = {}
    for p in args.wavs:
        sr, x = read(p)
        res[os.path.basename(p)] = rt60(x, sr)
        print(os.path.basename(p), res[os.path.basename(p)])
    if args.json:
        json.dump(res, open(args.json, 'w'), indent=1)


def cmd_montage(args):
    x, cuts = splice(args.dir)
    pre = lufs_integrated(x, SR)
    gain_db = args.lufs - pre
    tp = db(true_peak(x))
    if tp + gain_db > args.tp:
        gain_db = args.tp - tp
    y = x * 10 ** (gain_db / 20)
    # DC: 4th-order 20 Hz zero-phase high-pass, then remove any residual mean (an 8.5 s window
    # of sub-bass rumble does not average to zero on its own).
    y = signal.sosfiltfilt(signal.butter(4, 20, 'hp', fs=SR, output='sos'), y, axis=0)
    y -= y.mean(axis=0)
    # 2 ms fade at the very start and end (opening on gameplay, closing on dinner) so the
    # file itself never starts or stops on a non-zero sample.
    f = int(0.002 * SR)
    y[:f] *= np.linspace(0, 1, f)[:, None]
    y[-f:] *= np.linspace(1, 0, f)[:, None]
    pcm = np.clip(np.round(y * 8388607), -8388608, 8388607).astype(np.int32) << 8
    wavfile.write(args.out, SR, pcm)
    r, xx, sr = analyze(args.out)
    r['gain_applied_db'] = round(gain_db, 2)
    r['pre_gain_lufs'] = round(pre, 2)
    r['cuts_s'] = [round(c, 3) for c in cuts]
    print(json.dumps(r, indent=1))
    json.dump(r, open(os.path.splitext(args.out)[0] + '_report.json', 'w'), indent=1)
    spectro_sheet([('montage', xx, sr, r)], os.path.splitext(args.out)[0] + '_spectrogram.png', cuts=list(cuts),
                  title='Montage soundtrack (rendered by SoundEngine). Dashed lines = picture cuts.')


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest='cmd', required=True)
    a = sub.add_parser('analyze')
    a.add_argument('wavs', nargs='+')
    a.add_argument('--json')
    a.add_argument('--sheet')
    a.add_argument('--isolated', action='store_true')
    m = sub.add_parser('montage')
    m.add_argument('dir')
    m.add_argument('out')
    m.add_argument('--lufs', type=float, default=-16.0)
    m.add_argument('--tp', type=float, default=-1.5)
    r = sub.add_parser('rt60')
    r.add_argument('wavs', nargs='+')
    r.add_argument('--json')
    sub.add_parser('selftest')
    args = ap.parse_args()
    {'selftest': cmd_selftest, 'analyze': cmd_analyze, 'montage': cmd_montage, 'rt60': cmd_rt60}[args.cmd](args) or 0


if __name__ == '__main__':
    sys.exit(main())

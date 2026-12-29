#!/usr/bin/env python3
"""Cuts the recordings into one sprite: first-person/assets/tennis.wav and first-person/src/soundmap.js.
Usage: tools/make_sounds.py FOLDER   (FOLDER holds the Freesound recordings as <id>.mp3; sources and licence in first-person/assets/SOUNDS.md). Needs ffmpeg and numpy."""
import json, os, subprocess, sys, wave
import numpy as np
SR = 44100
CUTS = {   # set: [(recording, second of the contact, length s)]. Hits are cut out and NOT changed: no filter, no mixing, only the peak level is made equal; each ends before the next event of the recording
    # full: the hardest and fullest hits of the recordings (loudest, long answer of the court); normal: the medium ones; poor: dull and dry, half of the sound below 350 Hz, no answer
    'full': [('439340', t, n) for t, n in ((0.18, 0.24), (21.44, 0.21), (41.26, 0.29), (61.18, 0.27))],
    'close': [('338122', 4.05, 0.45), ('338122', 11.74, 0.45)],
    'normal': [('439340', t, n) for t, n in ((2.45, 0.31), (9.18, 0.34), (27.09, 0.36), (35.10, 0.22), (53.17, 0.36))],
    'volley': [('338122', 7.85, 0.30), ('338122', 11.74, 0.30), ('662269', 2.69, 0.25)],
    'poor': [('662269', t, 0.25) for t in (4.02, 5.54, 6.33)] + [('439340', 64.29, 0.20)],
    'slice': [('662269', t, 0.30) for t in (0.22, 1.56, 2.69)],
    'bounce': [('338122', 3.70, 0.16), ('338122', 7.54, 0.16), ('338122', 11.38, 0.16), ('439340', 0.44, 0.18), ('439340', 21.67, 0.18), ('439340', 53.57, 0.15)],
    'swing': [('235727', t, 0.30) for t in (0.28, 3.24, 5.15, 7.22, 8.85)],
}
RAW = ('full', 'close', 'normal', 'volley', 'poor', 'slice')
HP = {'bounce': 70, 'swing': 260}
cache = {}
def load(folder, f, hp):
    if (f, hp) not in cache:
        r = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(folder, f + '.mp3'), '-ac', '1', '-ar', str(SR), *(['-af', f'highpass=f={hp},highpass=f={hp}'] if hp else []), '-f', 'f32le', '-'], capture_output=True, check=True)
        cache[f, hp] = np.frombuffer(r.stdout, np.float32)
    return cache[f, hp]
def cut(folder, kind, f, t, n):
    x = load(folder, f, HP.get(kind, 0)); a = max(0, int((t - 0.03) * SR)); w = x[a:a + int(0.09 * SR)]
    if kind == 'swing':        # the whole movement around its loudest moment
        w = x[max(0, int((t - 0.2) * SR)):int((t + 0.2) * SR)]; e = np.convolve(w ** 2, np.ones(2205) / 2205, 'same'); c = max(0, int((t - 0.2) * SR)) + int(e.argmax()); s = max(0, c - int(0.12 * SR)); y = x[s:s + int(n * SR)].copy(); k = np.arange(len(y)) / SR; return y * np.minimum(1, k / 0.05) * np.minimum(1, (len(y) / SR - k) / 0.12)      # loudest 0.12 s after the start
    if kind in RAW:
        s = a + int(np.argmax(np.abs(w) > 0.22 * np.abs(w).max())) - int(0.004 * SR); y = x[s:s + int(n * SR)].copy(); k = np.arange(len(y)) / SR; return y / np.abs(y).max() * 0.92 * np.minimum(1, k / 0.001) * np.minimum(1, (len(y) / SR - k) / 0.05)
    s = a + int(np.argmax(np.abs(w) > 0.22 * np.abs(w).max())) - int(0.0015 * SR); y = x[s:s + int(n * SR)].copy()
    k = np.arange(len(y)) / SR; y *= np.minimum(1, k / 0.0008) * np.where(k < 0.07, 1, np.exp(-(k - 0.07) / 0.035)) * np.minimum(1, (len(y) / SR - k) / 0.02); return y
def main(folder):
    here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'first-person'); out, sets, pos = [], {}, 0
    for kind, cuts in CUTS.items():
        for f, t, n in cuts:
            y = cut(folder, kind, f, t, n); m = int(0.03 * SR)
            if kind not in RAW: y = y / np.sqrt(np.mean((y if kind == 'swing' else y[:m]) ** 2)) * (0.16 if kind != 'swing' else 0.10); y = np.tanh(y / 0.95) * 0.95      # same loudness, tips of the peaks rounded
            if kind == 'close': continue      # only heard together with the court, below
            for z in ([cut(folder, 'close', *c) for c in CUTS['close']] if kind == 'full' else [None]):
              if z is not None: v = np.zeros(max(len(y), len(z))); v[:len(y)] += y; d = np.dot(y[:900], z[:900]); v[:len(z)] += z * (0.45 if d >= 0 else -0.45); o = v / np.abs(v).max() * 0.95      # the same moment from the court and from close by
              else: o = y
              sets.setdefault(kind, []).append([round(pos / SR, 5), round(len(o) / SR, 4)]); gap = np.zeros(int(0.03 * SR)); out += [o, gap]; pos += len(o) + len(gap)
    x = np.concatenate(out); w = wave.open(os.path.join(here, 'assets', 'tennis.wav'), 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x * 32767).astype('<i2').tobytes()); w.close()
    with open(os.path.join(here, 'src', 'soundmap.js'), 'w') as q: q.write('// Written by tools/make_sounds.py: [start, length] (s) of every take in assets/tennis.wav\nexport const TAKES = ' + json.dumps(sets) + ';\n')
    print(f'{len(x) / SR:.2f} s', {k: len(v) for k, v in sets.items()})
main(sys.argv[1])

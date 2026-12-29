#!/usr/bin/env python3
"""Cuts the recordings into one sprite: first-person/assets/tennis.wav and first-person/src/soundmap.js.
Usage: tools/make_sounds.py FOLDER   (FOLDER holds the Freesound recordings as <id>.mp3; sources and licence in first-person/assets/SOUNDS.md). Needs ffmpeg and numpy."""
import json, os, subprocess, sys, wave
import numpy as np
SR = 44100
CUTS = {   # set: [(recording, second of the contact, length s)]
    'serve': [('439340', t, 0.20) for t in (0.18, 9.18, 21.44, 27.09, 41.26, 53.17)] + [('439340', 35.10, 0.20)],
    'drive': [('338122', 4.05, 0.26), ('338122', 7.85, 0.26), ('338122', 11.74, 0.26)],
    'slice': [('662269', t, 0.20) for t in (0.22, 1.56, 2.69, 4.02, 6.33)],
    'bounce': [('338122', 3.70, 0.16), ('338122', 7.54, 0.16), ('338122', 11.38, 0.16), ('439340', 0.44, 0.18), ('439340', 21.67, 0.18), ('439340', 53.57, 0.15)],
    'swing': [('235727', t, 0.30) for t in (0.28, 3.24, 5.15, 7.22, 8.85)],
}
# a real hit is two things: the short contact and the racket that answers it (404 and 920 Hz, dies away in 0.1 s). Field recordings hold mostly the first, a ball bounced on the strings mostly the second.
RING = [('219297', t, 0.24) for t in (1.43, 13.48, 19.26, 20.05, 21.54, 23.27, 25.48)]
WOOD = [('585749', 0.30, 0.26), ('710041', 0.48, 0.24)]
MIX = {   # set: (resonance takes, its level, contact takes, their level)
    'full': (RING, 1.0, CUTS['drive'] + CUTS['serve'], 0.62),
    'wood': (WOOD, 1.0, CUTS['drive'], 0.40),
    'court': (CUTS['serve'], 1.0, CUTS['drive'], 0.75),
}
HP = {'ring': 170, 'serve': 110, 'drive': 90, 'slice': 90, 'bounce': 70, 'swing': 260}
cache = {}
def load(folder, f, hp):
    if (f, hp) not in cache:
        r = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(folder, f + '.mp3'), '-ac', '1', '-ar', str(SR), '-af', f'highpass=f={hp},highpass=f={hp}', '-f', 'f32le', '-'], capture_output=True, check=True)
        cache[f, hp] = np.frombuffer(r.stdout, np.float32)
    return cache[f, hp]
def cut(folder, kind, f, t, n):
    x = load(folder, f, HP[kind]); a = max(0, int((t - 0.03) * SR)); w = x[a:a + int(0.09 * SR)]
    if kind == 'swing':        # the whole movement around its loudest moment
        w = x[max(0, int((t - 0.2) * SR)):int((t + 0.2) * SR)]; e = np.convolve(w ** 2, np.ones(2205) / 2205, 'same'); c = max(0, int((t - 0.2) * SR)) + int(e.argmax()); s = max(0, c - int(0.12 * SR)); y = x[s:s + int(n * SR)].copy(); k = np.arange(len(y)) / SR; return y * np.minimum(1, k / 0.05) * np.minimum(1, (len(y) / SR - k) / 0.12)      # loudest 0.12 s after the start
    s = a + int(np.argmax(np.abs(w) > 0.22 * np.abs(w).max())) - int(0.0015 * SR); y = x[s:s + int(n * SR)].copy()
    k = np.arange(len(y)) / SR; y *= np.minimum(1, k / 0.0008) * np.where(k < (0.12 if kind == 'ring' else 0.07), 1, np.exp(-(k - (0.12 if kind == 'ring' else 0.07)) / 0.035)) * np.minimum(1, (len(y) / SR - k) / 0.02); return y
def main(folder):
    here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'first-person'); out, sets, pos = [], {}, 0
    for kind, cuts in CUTS.items():
        if kind in ('serve', 'drive'): continue      # only ingredients of the mixes below
        for f, t, n in cuts:
            y = cut(folder, kind, f, t, n); m = int(0.03 * SR); y = y / np.sqrt(np.mean((y if kind == 'swing' else y[:m]) ** 2)) * (0.16 if kind != 'swing' else 0.10); y = np.tanh(y / 0.95) * 0.95      # same loudness, tips of the peaks rounded
            sets.setdefault(kind, []).append([round(pos / SR, 5), round(len(y) / SR, 4)]); gap = np.zeros(int(0.03 * SR)); out += [y, gap]; pos += len(y) + len(gap)
    unit = lambda y: y / np.sqrt(np.mean(y[:int(0.05 * SR)] ** 2))
    for kind, (ring, a, hit, b) in MIX.items():
        for i in range(max(len(ring), 6)):
            y, z = (unit(cut(folder, k, *c)) for k, c in (('ring', ring[i % len(ring)]), ('drive', hit[(i * 2 + 1) % len(hit)]))); y = y * a; y[:len(z)] += z[:len(y)] * b; y = unit(y) * 0.17; y = np.tanh(y / 0.95) * 0.95
            sets.setdefault(kind, []).append([round(pos / SR, 5), round(len(y) / SR, 4)]); gap = np.zeros(int(0.03 * SR)); out += [y, gap]; pos += len(y) + len(gap)
    x = np.concatenate(out); w = wave.open(os.path.join(here, 'assets', 'tennis.wav'), 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x * 32767).astype('<i2').tobytes()); w.close()
    with open(os.path.join(here, 'src', 'soundmap.js'), 'w') as q: q.write('// Written by tools/make_sounds.py: [start, length] (s) of every take in assets/tennis.wav\nexport const TAKES = ' + json.dumps(sets) + ';\n')
    print(f'{len(x) / SR:.2f} s', {k: len(v) for k, v in sets.items()})
main(sys.argv[1])

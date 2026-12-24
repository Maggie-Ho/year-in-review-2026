#!/usr/bin/env python3
"""
Pure-Python zero-dependency nostalgic analog soundtrack + frame-accurate
camera/darkroom mechanical SFX synthesizer for year-in-review-2026.
"""
import argparse
import json
import math
import random
import struct
import wave


SR = 44100


def note_freq(midi: int) -> float:
    return 440.0 * (2.0 ** ((midi - 69) / 12.0))


def add_rhodes_note(buf_l, buf_r, start_s, dur_s, midi, amp=0.14, pan=0.0):
    freq = note_freq(midi)
    i0 = max(0, int(start_s * SR))
    i1 = min(len(buf_l), int((start_s + dur_s) * SR))
    lg = amp * math.cos((pan + 1.0) * math.pi * 0.25)
    rg = amp * math.sin((pan + 1.0) * math.pi * 0.25)
    for i in range(i0, i1):
        t = (i - i0) / SR
        att = min(1.0, t / 0.025)
        dec = math.exp(-t * (1.25 / max(0.5, dur_s * 0.45)))
        rel = min(1.0, (i1 - i) / (SR * 0.18))
        env = att * dec * rel
        # Warm Rhodes bell + fundamental + gentle 2nd/3rd harmonics
        tine = math.sin(2 * math.pi * freq * 3.0 * t) * math.exp(-t * 9.0) * 0.16
        s = (
            math.sin(2 * math.pi * freq * t) * 0.78
            + math.sin(2 * math.pi * freq * 2.0 * t) * 0.18 * math.exp(-t * 2.4)
            + tine
        )
        # Subtle warm chorus shimmer
        s *= 1.0 + 0.04 * math.sin(2 * math.pi * 3.4 * t)
        val = s * env
        buf_l[i] += val * lg
        buf_r[i] += val * rg


def add_warm_pad(buf_l, buf_r, start_s, dur_s, midis, amp=0.045):
    i0 = max(0, int(start_s * SR))
    i1 = min(len(buf_l), int((start_s + dur_s) * SR))
    freqs = [note_freq(m) for m in midis]
    for i in range(i0, i1):
        t = (i - i0) / SR
        att = min(1.0, t / 0.8)
        rel = min(1.0, (i1 - i) / (SR * 0.9))
        env = att * rel * amp
        vl = 0.0
        vr = 0.0
        for idx, f in enumerate(freqs):
            p = 2 * math.pi * f * t
            vl += math.sin(p) + 0.2 * math.sin(p * 1.003 + idx)
            vr += math.sin(p * 0.997 + idx) + 0.2 * math.sin(p)
        buf_l[i] += (vl / len(freqs)) * env
        buf_r[i] += (vr / len(freqs)) * env


def add_shutter_click(buf_l, buf_r, start_s, amp=0.42):
    """Crisp two-stage mechanical SLR shutter snap."""
    rng = random.Random(int(start_s * 1000) + 17)
    for offset, gain, decay in [(0.0, amp, 110.0), (0.042, amp * 0.65, 130.0)]:
        i0 = max(0, int((start_s + offset) * SR))
        i1 = min(len(buf_l), i0 + int(0.08 * SR))
        for i in range(i0, i1):
            t = (i - i0) / SR
            env = math.exp(-t * decay)
            body = math.sin(2 * math.pi * (420 - 180 * min(1.0, t * 25)) * t) * 0.45
            snap = (rng.random() * 2.0 - 1.0) * 0.65
            v = (body + snap) * env * gain
            buf_l[i] += v
            buf_r[i] += v


def add_film_pull_ratchet(buf_l, buf_r, start_s, end_s):
    """Accelerating 35mm sprocket pull ticks during Act 1."""
    t = start_s
    step = 0.14
    rng = random.Random(2026)
    while t < end_s:
        i0 = max(0, int(t * SR))
        i1 = min(len(buf_l), i0 + int(0.025 * SR))
        for i in range(i0, i1):
            dt = (i - i0) / SR
            env = math.exp(-dt * 190.0) * 0.16
            v = (math.sin(2 * math.pi * 920 * dt) * 0.5 + (rng.random() * 2 - 1) * 0.5) * env
            buf_l[i] += v * 0.9
            buf_r[i] += v * 1.1
        prog = (t - start_s) / max(0.1, end_s - start_s)
        step = max(0.048, 0.14 * (1.0 - prog * 0.62))
        t += step


def add_polaroid_motor(buf_l, buf_r, start_s, dur_s=0.78, amp=0.19):
    """Stepped mechanical Polaroid ejection motor whirr."""
    rng = random.Random(int(start_s * 100))
    i0 = max(0, int(start_s * SR))
    i1 = min(len(buf_l), int((start_s + dur_s) * SR))
    for i in range(i0, i1):
        t = (i - i0) / SR
        env = min(1.0, t / 0.04) * min(1.0, (i1 - i) / (SR * 0.07))
        gear = 0.5 + 0.5 * math.sin(2 * math.pi * 24.0 * t)
        hum = (
            math.sin(2 * math.pi * 165.0 * t) * 0.45
            + math.sin(2 * math.pi * 330.0 * t) * 0.28
            + (rng.random() * 2.0 - 1.0) * 0.25
        )
        v = hum * (0.55 + 0.45 * gear) * env * amp
        buf_l[i] += v
        buf_r[i] += v


def add_whoosh(buf_l, buf_r, start_s, dur_s=0.35, amp=0.11):
    """Soft analog light-burn / paper flip swoosh."""
    rng = random.Random(int(start_s * 500) + 3)
    i0 = max(0, int(start_s * SR))
    i1 = min(len(buf_l), int((start_s + dur_s) * SR))
    prev = 0.0
    for i in range(i0, i1):
        p = (i - i0) / max(1, i1 - i0)
        env = math.sin(p * math.pi) ** 1.6
        raw = rng.random() * 2.0 - 1.0
        # Simple 1-pole low-pass for warm papery whoosh
        prev = prev * 0.84 + raw * 0.16
        v = prev * env * amp
        buf_l[i] += v
        buf_r[i] += v


def add_electric_rewind(buf_l, buf_r, start_s, dur_s=1.9, amp=0.22):
    """High-speed 35mm electric film rewind rising pitch + crisp latch click."""
    rng = random.Random(8848)
    i0 = max(0, int(start_s * SR))
    i1 = min(len(buf_l), int((start_s + dur_s) * SR))
    phase = 0.0
    for i in range(i0, i1):
        p = (i - i0) / max(1, i1 - i0)
        freq = 210.0 + p * 185.0
        phase += 2 * math.pi * freq / SR
        env = min(1.0, p / 0.08) * min(1.0, (1.0 - p) / 0.06)
        motor = math.sin(phase) * 0.42 + math.sin(phase * 2.01) * 0.24 + (rng.random() * 2 - 1) * 0.22
        v = motor * env * amp
        buf_l[i] += v * 0.85
        buf_r[i] += v * 1.15
    # Crisp canister latch click at end of rewind
    add_shutter_click(buf_l, buf_r, start_s + dur_s + 0.01, amp=0.36)


def synthesize_soundtrack(out_wav: str, duration: float = 28.0, sfx_only: bool = False, timings=None, mode: str = 'standard'):
    n = int(duration * SR)
    buf_l = [0.0] * n
    buf_r = [0.0] * n
    tmap = timings or {
        'act1End': 4.2, 'act2End': 11.4, 'act3End': 17.6, 'act4End': 22.8, 'duration': duration, 'act2Frames': 5
    }

    if not sfx_only:
        # Dynamic nostalgic Rhodes chord loop adapting smoothly to any duration (24s..42s)
        prog = [
            ([53, 60, 64, 69], 0.11),  # Fmaj7
            ([52, 59, 62, 67], 0.11),  # Em7
            ([50, 57, 60, 64], 0.12),  # Dm7
            ([48, 55, 59, 64], 0.12),  # Cmaj7
        ]
        bar = 3.2
        cur = 0.0
        idx = 0
        while cur < duration - 4.8:
            notes, amp = prog[idx % len(prog)]
            lift = 1.25 if cur >= tmap['act3End'] - 0.5 else 1.0
            for k, m in enumerate(notes):
                add_rhodes_note(buf_l, buf_r, cur + k * 0.055, bar + 0.7, m, amp=amp * lift, pan=-0.35 + k * 0.18)
            add_warm_pad(buf_l, buf_r, cur, bar + 0.4, [notes[0] - 12, notes[1], notes[2]], amp=0.042 * lift)
            cur += bar
            idx += 1
        # Warm final sustained Fmaj9 resolve
        rem = max(3.5, duration - cur)
        for k, m in enumerate([53, 60, 64, 69, 72]):
            add_rhodes_note(buf_l, buf_r, cur + k * 0.06, rem + 0.5, m, amp=0.13, pan=-0.35 + k * 0.16)
        add_warm_pad(buf_l, buf_r, cur, rem + 0.3, [41, 60, 64], amp=0.052)

        # Gentle nostalgic top melody synced across Acts 2..5
        mel_notes = [76, 74, 72, 69, 72, 76, 79, 76, 79, 81, 84, 79, 76, 72]
        mt = tmap['act1End']
        step_m = (duration - tmap['act1End'] - 1.5) / len(mel_notes)
        for m in mel_notes:
            add_rhodes_note(buf_l, buf_r, mt, step_m + 0.65, m, amp=0.092, pan=0.18)
            mt += step_m

        rng = random.Random(400)
        for i in range(n):
            v = (rng.random() * 2.0 - 1.0) * 0.0035
            if rng.random() < 0.00055:
                v += (rng.random() * 2.0 - 1.0) * 0.045
            buf_l[i] += v
            buf_r[i] += v

    if mode == 'jianying12':
        # Frame-accurate SFX for 12-month Jianying V2 5-Act alpha overlay (28.0s)
        add_film_pull_ratchet(buf_l, buf_r, 0.08, 3.45)
        for st in [1.20, 2.40, 3.60]:
            add_shutter_click(buf_l, buf_r, st, amp=0.38)
        for k in range(6):
            add_whoosh(buf_l, buf_r, 3.60 + k * 1.40 - 0.08, dur_s=0.30, amp=0.11)
        for et in [12.00, 14.20, 16.40]:
            add_shutter_click(buf_l, buf_r, et, amp=0.44)
            add_polaroid_motor(buf_l, buf_r, et + 0.06, dur_s=0.76, amp=0.21)
        # Act 4: 6-photo 2026 memory wall reveal
        add_whoosh(buf_l, buf_r, 18.60, dur_s=0.42, amp=0.15)
        add_whoosh(buf_l, buf_r, 20.15, dur_s=0.45, amp=0.12)
        # Act 5: Polaroid backside flip + brisk electric rewind + latch click
        add_whoosh(buf_l, buf_r, 22.85, dur_s=0.36, amp=0.15)
        add_electric_rewind(buf_l, buf_r, 24.80, dur_s=2.00, amp=0.23)
    elif mode == 'jianying12v2c':
        # Crisp 25.6s 5-Act SFX: Acts 1-3 identical (0..18.6s), Act 4 wall 2.4s (18.6..21.0s), Act 5 4.6s (21.0..25.6s)
        add_film_pull_ratchet(buf_l, buf_r, 0.08, 3.45)
        for st in [1.20, 2.40, 3.60]:
            add_shutter_click(buf_l, buf_r, st, amp=0.38)
        for k in range(6):
            add_whoosh(buf_l, buf_r, 3.60 + k * 1.40 - 0.08, dur_s=0.30, amp=0.11)
        for et in [12.00, 14.20, 16.40]:
            add_shutter_click(buf_l, buf_r, et, amp=0.44)
            add_polaroid_motor(buf_l, buf_r, et + 0.06, dur_s=0.76, amp=0.21)
        add_whoosh(buf_l, buf_r, 18.60, dur_s=0.38, amp=0.14)
        add_whoosh(buf_l, buf_r, 21.02, dur_s=0.34, amp=0.15)
        add_electric_rewind(buf_l, buf_r, 22.75, dur_s=1.80, amp=0.22)
    elif mode == 'jianying12v3':
        # Frame-accurate subtle SFX for 16.0s clean minimalist 12-month V3 template
        for st in [1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0]:
            add_shutter_click(buf_l, buf_r, st, amp=0.22)
        for pt in [9.0, 10.5, 12.0]:
            add_shutter_click(buf_l, buf_r, pt, amp=0.34)
        add_whoosh(buf_l, buf_r, 13.50, dur_s=0.30, amp=0.14)
        add_electric_rewind(buf_l, buf_r, 14.45, dur_s=0.98, amp=0.20)
    else:
        # Dynamic multi-photo mechanical SFX synced to exact Act timings
        add_film_pull_ratchet(buf_l, buf_r, 0.20, tmap['act1End'] - 0.70)
        add_shutter_click(buf_l, buf_r, tmap['act1End'] - 0.65, amp=0.45)

        act2_cnt = int(tmap.get('act2Frames', 5))
        act2_seg = (tmap['act2End'] - tmap['act1End']) / max(1, act2_cnt)
        for k in range(act2_cnt):
            add_whoosh(buf_l, buf_r, tmap['act1End'] + k * act2_seg - 0.08, dur_s=0.30, amp=0.09)

        for off in [0.25, 2.15, 4.05]:
            et = tmap['act2End'] + off
            add_shutter_click(buf_l, buf_r, et, amp=0.42)
            add_polaroid_motor(buf_l, buf_r, et + 0.08, dur_s=0.76, amp=0.20)

        add_whoosh(buf_l, buf_r, tmap['act3End'] - 0.1, dur_s=0.45, amp=0.14)
        add_whoosh(buf_l, buf_r, tmap['act3End'] + 1.55, dur_s=0.55, amp=0.15)

        add_whoosh(buf_l, buf_r, tmap['act4End'] + 0.25, dur_s=0.36, amp=0.15)
        add_electric_rewind(buf_l, buf_r, tmap['act4End'] + 2.20, dur_s=1.92, amp=0.22)

    fade_n = int(0.45 * SR)
    peak = max(0.001, max(max(abs(x) for x in buf_l), max(abs(x) for x in buf_r)))
    norm = min(1.0, 0.90 / peak)
    frames = bytearray(n * 4)
    for i in range(n):
        fade = 1.0 if i < n - fade_n else max(0.0, (n - i) / fade_n)
        l = max(-0.98, min(0.98, math.tanh(buf_l[i] * norm * 1.15) * fade))
        r = max(-0.98, min(0.98, math.tanh(buf_r[i] * norm * 1.15) * fade))
        struct.pack_into('<hh', frames, i * 4, int(l * 32767), int(r * 32767))

    with wave.open(out_wav, 'wb') as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(frames)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', required=True)
    ap.add_argument('--duration', type=float, default=28.0)
    ap.add_argument('--sfx-only', action='store_true')
    ap.add_argument('--timings', type=str, default=None)
    ap.add_argument('--mode', type=str, default='standard')
    args = ap.parse_args()
    tmap = json.loads(args.timings) if args.timings else None
    synthesize_soundtrack(args.out, args.duration, args.sfx_only, tmap, args.mode)
    print(f'Synthesized soundtrack: {args.out} ({args.duration}s, mode={args.mode}, sfx_only={args.sfx_only})')

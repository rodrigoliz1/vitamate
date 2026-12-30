#!/usr/bin/env python3
"""Sonido insignia de VITAMATE, sintetizado desde cero.

Dice "¡vi-ta-MATE!": dos notas cortas y una larga que dibujan la V del logo
(mi baja a do y brinca a sol, en mayor). Cada nota nace de una burbuja, como
fruta que truena, y la última llega con un resbalón y una mordida.
Uso: python3 scripts/generate-notification-sound.py [vita|vita-suave] SALIDA.wav
"""
import math
import random
import struct
import sys
import wave

RATE = 44100
DO, MI, SOL = 1046.50, 1318.51, 1567.98


def juicy(freq, amp, tau, slide_from=None, slide=0.045, bubble=0.35):
    """Kalimba con burbuja: el tono entra desde abajo muy rápido y luego canta."""
    start = slide_from or freq * 0.62
    state = {'phase': 0.0, 'last': 0.0}

    def voice(t):
        k = 1 - math.exp(-t / (slide / 3.2))
        f = start * (freq / start) ** k
        state['phase'] += 2 * math.pi * f * (t - state['last'])
        state['last'] = t
        p = state['phase']
        attack = min(1, t / 0.0018)
        body = math.exp(-t / tau)
        # Segunda voz casi igual: da calidez, no vibrato.
        warm = math.sin(p) + 0.35 * math.sin(p * 1.0035 + 0.4)
        wood = 0.30 * math.sin(2 * p) * math.exp(-t / (tau * 0.45)) + 0.10 * math.sin(5.4 * p) * math.exp(-t / 0.018)
        low = bubble * math.sin(p * 0.5) * math.exp(-t / 0.05)
        return amp * attack * (body * warm + wood + low)
    return voice


def bite(amp, seed=7):
    """Mordida: tres granos de ruido brillantes en 40 ms."""
    rng = random.Random(seed)
    memory = [0.0, 0.0]

    def voice(t):
        noise = rng.uniform(-1, 1)
        high = noise - memory[0]
        memory[0] = noise
        memory[1] += 0.55 * (high - memory[1])
        grains = sum(math.exp(-(t - at) / 0.0045) for at in (0.0, 0.013, 0.027) if t >= at)
        return amp * memory[1] * grains
    return voice


def score(name):
    if name == 'vita':
        return 0.95, [
            (0.000, 0.30, juicy(MI, 0.62, 0.060)),
            (0.095, 0.30, juicy(DO, 0.66, 0.065)),
            (0.215, 0.05, bite(0.30)),
            (0.215, 0.70, juicy(SOL, 0.92, 0.190, slide_from=DO, slide=0.060)),
            (0.345, 0.55, juicy(MI * 2, 0.20, 0.150, slide_from=SOL, bubble=0)),
        ]
    if name == 'vita-suave':
        return 1.05, [
            (0.000, 0.35, juicy(MI / 2, 0.70, 0.090)),
            (0.110, 0.35, juicy(DO / 2, 0.75, 0.095)),
            (0.250, 0.75, juicy(SOL / 2, 0.95, 0.240, slide_from=DO / 2, slide=0.075)),
            (0.250, 0.60, juicy(SOL, 0.30, 0.160, slide_from=DO, bubble=0)),
        ]
    sys.exit(__doc__)


def render(name):
    seconds, notes = score(name)
    track = [0.0] * int(seconds * RATE)
    for start, length, voice in notes:
        first = int(start * RATE)
        for i in range(min(int(length * RATE), len(track) - first)):
            track[first + i] += voice(i / RATE)
    for delay, gain in ((0.019, 0.12), (0.037, 0.08)):  # Aire corto: cerca, no en una cueva.
        n = int(delay * RATE)
        for i in range(len(track) - 1, n - 1, -1):
            track[i] += gain * track[i - n]
    fade = int(0.10 * RATE)
    for i in range(fade):
        track[-1 - i] *= i / fade
    peak = max(map(abs, track))
    # Saturación suave: más presencia en la bocina del teléfono sin recortar.
    return [0.89 * math.tanh(1.6 * x / peak) / math.tanh(1.6) for x in track]


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    samples = render(sys.argv[1])
    with wave.open(sys.argv[2], 'wb') as out:
        out.setparams((1, 2, RATE, 0, 'NONE', ''))
        out.writeframes(b''.join(struct.pack('<h', round(x * 32767)) for x in samples))

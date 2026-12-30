#!/usr/bin/env python3
"""Sonido propio de las notificaciones de VITAMATE, sintetizado desde cero.

La melodía dibuja la V del logo: baja y sube en tres notas ("vi-ta-mate").
Uso: python3 scripts/generate-notification-sound.py [brinco|madera|gota] SALIDA.wav
"""
import math
import struct
import sys
import wave

RATE = 44100


def add(track, start, seconds, voice):
    first = int(start * RATE)
    for i in range(min(int(seconds * RATE), len(track) - first)):
        track[first + i] += voice(i / RATE)


def mallet(freq, amp=1.0, tau=0.16):
    """Barra de madera: fundamental y el armónico 4 de una marimba, con golpe corto."""
    def voice(t):
        attack = min(1, t / 0.0025)
        w = 2 * math.pi * freq * t
        return amp * attack * (math.sin(w) * math.exp(-t / tau) + 0.16 * math.sin(2 * w) * math.exp(-t / (tau * 0.6))
                               + 0.22 * math.sin(3.93 * w) * math.exp(-t / (tau * 0.22)))
    return voice


def hop(low, high, glide=0.11, amp=1.0, tau=0.2):
    """Brinco de burbuja: el tono sube y se queda en la nota final."""
    phase, last = [0.0], [0.0]

    def voice(t):
        k = min(1, t / glide)
        freq = low * (high / low) ** (k * k * (3 - 2 * k))
        phase[0] += 2 * math.pi * freq * (t - last[0])
        last[0] = t
        attack = min(1, t / 0.006)
        body = 1 if t < glide else math.exp(-(t - glide) / tau)
        return amp * attack * body * (math.sin(phase[0]) + 0.2 * math.sin(2 * phase[0]) + 0.07 * math.sin(3 * phase[0]))
    return voice


def score(name, track):
    mi, si, sol, mi_alto, si_alto = 1318.51, 987.77, 783.99, 2637.02, 1975.53
    if name == 'brinco':    # dos golpes que bajan y un salto que sube
        add(track, 0.00, 0.5, mallet(mi, 0.75, 0.10))
        add(track, 0.12, 0.5, mallet(sol, 0.85, 0.12))
        add(track, 0.25, 0.8, hop(sol, si_alto, amp=0.8))
        add(track, 0.36, 0.7, mallet(si_alto, 0.35, 0.22))
    elif name == 'madera':  # sólo marimba, más sobrio
        add(track, 0.00, 0.6, mallet(si_alto, 0.7, 0.14))
        add(track, 0.13, 0.6, mallet(mi, 0.85, 0.16))
        add(track, 0.28, 0.8, mallet(mi_alto, 0.65, 0.24))
        add(track, 0.28, 0.8, mallet(si_alto, 0.45, 0.26))
    elif name == 'gota':    # dos burbujas, el más juguetón
        add(track, 0.00, 0.4, hop(mi, sol, 0.09, 0.8, 0.05))
        add(track, 0.17, 0.8, hop(si * 0.75, mi_alto, 0.13, 0.75, 0.17))
    else:
        sys.exit(__doc__)


def render(name):
    track = [0.0] * int(1.15 * RATE)
    score(name, track)
    # Cuarto pequeño: tres reflejos cortos para que no suene seco.
    for delay, gain in ((0.031, 0.16), (0.047, 0.11), (0.083, 0.07)):
        n = int(delay * RATE)
        for i in range(len(track) - 1, n - 1, -1):
            track[i] += gain * track[i - n]
    fade = int(0.12 * RATE)
    for i in range(fade):
        track[-1 - i] *= i / fade
    peak = max(map(abs, track))
    # Saturación suave: más presencia en la bocina del teléfono sin recortar.
    return [0.89 * math.tanh(1.5 * x / peak) / math.tanh(1.5) for x in track]


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    samples = render(sys.argv[1])
    with wave.open(sys.argv[2], 'wb') as out:
        out.setparams((1, 2, RATE, 0, 'NONE', ''))
        out.writeframes(b''.join(struct.pack('<h', round(x * 32767)) for x in samples))

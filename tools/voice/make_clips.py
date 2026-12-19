#!/usr/bin/env python3
"""Generate Oche's darts-announcer clips with Kokoro (free, Apache-2.0 TTS).

Runs on GitHub Actions (see .github/workflows/voice.yml) or on your own computer:

    pip install "kokoro>=0.9.4"      # plus ffmpeg for small MP3 files (optional)
    python tools/voice/make_clips.py --voice bm_george --out audio

Writes audio/<id>.mp3 (or .wav if ffmpeg isn't installed) and audio/clips.json,
which the app reads to know which clips exist.
"""
import argparse
import json
import shutil
import subprocess
import sys
import wave
from pathlib import Path

PLAYERS = {  # file id -> how to say it (spelt for pronunciation)
    'mike': 'Mike', 'claire': 'Claire', 'sophia': 'Sophia', 'iris': 'Iris',
    'kev': 'Kev', 'jamie': 'Jamie',
}

ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
        'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']


def words(n):
    """British number words: 140 -> 'one hundred and forty'."""
    if n < 20:
        return ONES[n]
    if n < 100:
        return TENS[n // 10] + ('' if n % 10 == 0 else ' ' + ONES[n % 10])
    rest = n % 100
    return ONES[n // 100] + ' hundred' + ('' if rest == 0 else ' and ' + words(rest))


# ---- Excitement --------------------------------------------------------------
# Kokoro has no "excitement" dial, so each score gets its own delivery:
#   under 60  : flat full stop, a little quieter
#   60 -> 179 : builds smoothly - slower, slightly higher, louder, and from ~120 a hint of arena echo
#   180       : the big one - slowest, highest, loudest, biggest echo
# fx keys: pitch (semitones up), gain (dB after loudness matching), echo (0 = none .. 1 = big arena)
CALM = {'pitch': 0.0, 'gain': -4.0, 'echo': 0.0}


def excitement(n):
    """0.0 for scores under 60, rising to 1.0 at 179."""
    return 0.0 if n < 60 else min(1.0, (n - 60) / 119)


def score_clip(n):
    if n == 180:
        return ('s180', 'One hundred... and eighty!', 0.74, {'pitch': 2.2, 'gain': 3.0, 'echo': 1.0})
    text = words(n).capitalize()
    if n < 60:
        return (f's{n}', text + '.', 1.0, CALM)
    e = excitement(n)
    return (f's{n}', text + '!', round(0.97 - 0.13 * e, 3),
            {'pitch': round(1.4 * e, 2), 'gain': round(-1.5 + 3.0 * e, 2), 'echo': round(max(0.0, (e - 0.5) * 1.2), 2)})


def clip_list():
    """(id, text, speed, fx) for every clip the app can use."""
    clips = [('s0', 'No score.', 1.0, CALM)]
    clips += [score_clip(n) for n in range(1, 221)]
    plain = {'pitch': 0.0, 'gain': 0.0, 'echo': 0.0}
    clips += [
        ('bust', 'Bust!', 0.95, {'pitch': 0.0, 'gain': -1.0, 'echo': 0.0}),
        ('gameshot', 'Game shot!', 0.9, {'pitch': 0.6, 'gain': 1.0, 'echo': 0.3}),
        ('gameshot_leg', 'Game shot, and the leg!', 0.86, {'pitch': 0.8, 'gain': 1.5, 'echo': 0.4}),
        ('gameshot_match', 'Game shot, and the match!', 0.8, {'pitch': 1.6, 'gain': 3.0, 'echo': 0.9}),
        ('gameon', 'Game on!', 0.9, {'pitch': 0.8, 'gain': 1.5, 'echo': 0.4}),
        ('left', 'left.', 1.0, plain),
        ('shanghai', 'Shanghai!', 0.85, {'pitch': 1.4, 'gain': 2.5, 'echo': 0.7}),
        ('pb', 'Personal best!', 0.9, {'pitch': 1.0, 'gain': 2.0, 'echo': 0.5}),
    ]
    for pid, name in PLAYERS.items():
        clips += [
            (f'req_{pid}', f'{name}, you require', 0.95, plain),
            (f'first_{pid}', f'{name} to throw first.', 0.95, plain),
            (f'wins_{pid}', f'{name} wins!', 0.85, {'pitch': 1.6, 'gain': 3.0, 'echo': 0.9}),
        ]
    return clips


def fx_filter(fx, rate):
    """ffmpeg audio filter chain for one clip's delivery."""
    parts = []
    if fx['pitch']:
        r = 2 ** (fx['pitch'] / 12)  # raise pitch, keep the same speed
        parts += [f'asetrate={rate * r:.0f}', f'aresample={rate}', f'atempo={1 / r:.5f}']
    if fx['echo'] > 0:
        e = fx['echo']
        parts += ['apad=pad_dur=0.45',
                  f'aecho=0.85:0.75:{55 + 45 * e:.0f}|{110 + 90 * e:.0f}:{0.12 + 0.2 * e:.2f}|{0.06 + 0.14 * e:.2f}']
    parts += ['loudnorm=I=-15:TP=-1.5:LRA=11', f'volume={fx["gain"]}dB', 'alimiter=limit=0.95:level=false',
              # cut the silent tail left by the echo, then a short breath before the next call
              'areverse', 'silenceremove=start_periods=1:start_threshold=-50dB', 'areverse',
              'apad=pad_dur=0.12', f'aresample={rate}']
    return ','.join(parts)


def trim(samples, rate, thresh=0.01, pad_ms=40):
    """Cut silence off both ends so clips chain together snappily."""
    idx = [i for i, v in enumerate(samples) if abs(v) > thresh]
    if not idx:
        return samples
    pad = int(rate * pad_ms / 1000)
    return samples[max(0, idx[0] - pad): min(len(samples), idx[-1] + pad)]


def write_wav(path, samples, rate):
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(b''.join(int(max(-1.0, min(1.0, s)) * 32767).to_bytes(2, 'little', signed=True) for s in samples))


def kokoro_synth(voice):
    from kokoro import KPipeline  # imported here so --help works without it
    lang = voice[0]  # 'b' = British English, 'a' = American
    pipe = KPipeline(lang_code=lang)

    def synth(text, speed):
        out = []
        for _, _, audio in pipe(text, voice=voice, speed=speed):
            if audio is None:
                continue
            arr = audio.numpy() if hasattr(audio, 'numpy') else audio
            out.extend(float(x) for x in arr)
        return out
    return synth, 24000


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--voice', default='bm_george', help='Kokoro voice, e.g. bm_george, bm_lewis, bf_emma, bf_isabella')
    ap.add_argument('--out', default='audio', help='output folder (default: audio)')
    ap.add_argument('--only', help='comma-separated clip ids to (re)make, e.g. s180,gameshot_match')
    args = ap.parse_args()

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    synth, rate = kokoro_synth(args.voice)
    ffmpeg = shutil.which('ffmpeg')
    ext = 'mp3' if ffmpeg else 'wav'
    only = set(args.only.split(',')) if args.only else None

    made = []
    for cid, text, speed, fx in clip_list():
        if only and cid not in only:
            made.append(cid)
            continue
        samples = trim(synth(text, speed), rate)
        wav = out / f'{cid}.wav'
        write_wav(wav, samples, rate)
        if ffmpeg:
            subprocess.run([ffmpeg, '-y', '-loglevel', 'error', '-i', str(wav), '-af', fx_filter(fx, rate),
                           '-ac', '1', '-b:a', '64k', str(out / f'{cid}.mp3')], check=True)
            wav.unlink()
        made.append(cid)
        print(f'{cid:16} {text}', flush=True)

    (out / 'clips.json').write_text(json.dumps({'voice': args.voice, 'ext': ext, 'clips': made}, indent=0))
    print(f'\n{len(made)} clips in {out}/ ({ext}, voice {args.voice})')


if __name__ == '__main__':
    sys.exit(main())

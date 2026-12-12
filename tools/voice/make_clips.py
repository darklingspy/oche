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


def clip_list():
    """(id, text, speed) for every clip the app can use."""
    clips = [('s0', 'No score.', 1.0)]
    for n in range(1, 221):
        text = words(n).capitalize()
        if n == 180:
            clips.append(('s180', 'One hundred... and eighty!', 0.78))
        elif n >= 100:
            clips.append((f's{n}', text + '!', 0.9))
        else:
            clips.append((f's{n}', text + '.', 0.95))
    clips += [
        ('bust', 'Bust!', 0.95),
        ('gameshot', 'Game shot!', 0.9),
        ('gameshot_leg', 'Game shot, and the leg!', 0.88),
        ('gameshot_match', 'Game shot, and the match!', 0.85),
        ('gameon', 'Game on!', 0.9),
        ('left', 'left.', 1.0),
        ('shanghai', 'Shanghai!', 0.9),
        ('pb', 'Personal best!', 0.95),
    ]
    for pid, name in PLAYERS.items():
        clips += [
            (f'req_{pid}', f'{name}, you require', 0.95),
            (f'first_{pid}', f'{name} to throw first.', 0.95),
            (f'wins_{pid}', f'{name} wins!', 0.9),
        ]
    return clips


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
    for cid, text, speed in clip_list():
        if only and cid not in only:
            made.append(cid)
            continue
        samples = trim(synth(text, speed), rate)
        wav = out / f'{cid}.wav'
        write_wav(wav, samples, rate)
        if ffmpeg:
            # Loud and clear for a noisy room, with a short breath after each call
            subprocess.run([ffmpeg, '-y', '-loglevel', 'error', '-i', str(wav),
                            '-af', 'loudnorm=I=-14:TP=-1.0:LRA=11,apad=pad_dur=0.12', '-ar', '24000',
                            '-ac', '1', '-b:a', '64k', str(out / f'{cid}.mp3')], check=True)
            wav.unlink()
        made.append(cid)
        print(f'{cid:16} {text}', flush=True)

    (out / 'clips.json').write_text(json.dumps({'voice': args.voice, 'ext': ext, 'clips': made}, indent=0))
    print(f'\n{len(made)} clips in {out}/ ({ext}, voice {args.voice})')


if __name__ == '__main__':
    sys.exit(main())

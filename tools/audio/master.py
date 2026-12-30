"""Rebuild the local CC0 effects bank or meter its shipped encodes (--check).
Requires FFmpeg and Python with numpy, scipy, soundfile, requests, beautifulsoup4.
"""
import argparse
import json
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'artifacts/audio'
BANK = ROOT / 'public/audio'
AUTHORS = {
    202098: 'spookymodem', 212197: 'blaukreuz', 221528: 'unfa',
    222884: 'peridactyloptrix', 270300: 'AugustSandberg', 336425: '221Beimesche',
    389303: 'AlanCat', 390730: 'FunWithSound', 390732: 'FunWithSound',
    496836: 'hinchinbrook', 509560: 'decembered', 565140: 'SamsterBirdies',
    591998: 'SamsterBirdies', 592000: 'SamsterBirdies', 659001: 'Tom_Kaszuba',
    717560: 'TRP', 717907: 'TRP', 717909: 'TRP',
}
# Name, Freesound id, in/out seconds, high-pass, low-pass, desired dB RMS
# (loudest 200 ms for impacts, average for sustained sounds).
CUTS = [
    ('traffic', 212197, .06, 19.90, 64, 12000, -23),
    ('gust', 565140, 13, 36.2, 90, 11500, -23),
    ('howl', 509560, 22, 34.7, 85, 6500, -22),
    ('surf', 659001, 35.2, 50.8, 55, 13500, -22),
    ('roll', 717907, 2.82, 12.5, 35, 3700, -21),
    ('clap', 717907, .630, 6.3, 32, 12500, -18),
    ('crack', 717909, 3.788, 6.4, 65, 15500, -18),
    ('blast', 592000, 0, 4.55, 32, 13500, -18),
    ('boom', 591998, 0, 5.32, 31, 11500, -18),
    ('distant', 270300, 15.166, 17.61, 34, 7400, -21),
    ('slab1', 222884, 3.617, 4.74, 42, 12000, -18),
    ('slab2', 222884, 7.414, 8.70, 39, 12000, -18),
    ('slab3', 222884, 14.275, 15.54, 43, 12000, -18),
    ('slab4', 222884, 16.4, 17.53, 45, 12000, -18),
    ('stones1', 389303, .240, 1.76, 74, 14500, -21),
    ('stones2', 389303, 1.947, 3.93, 74, 14500, -21),
    ('stones3', 389303, 5.05, 6.56, 74, 14500, -21),
    ('stones4', 389303, 7.07, 9.55, 74, 14500, -21),
    ('wall', 202098, 1.277, 4.65, 72, 11500, -19),
    ('steel1', 496836, .36, 1.48, 85, 6600, -20),
    ('steel2', 496836, 1.55, 3.6, 85, 6600, -20),
    ('steel3', 496836, 3.61, 7.88, 85, 6600, -20),
    ('plate', 221528, .331, 1.25, 105, 12800, -23),
    ('glass', 336425, 0, 2.33, 170, 11500, -23),
    ('tinkle1', 390730, .045, 1.03, 450, 11800, -24),
    ('tinkle2', 390732, .141, .86, 480, 10900, -24),
    ('siren', 717560, 0, 6.16, 240, 4200, -21),
]
LOOPS = {'traffic', 'gust', 'howl', 'surf', 'roll'}


def source(key):
    """Accept only the original creator's public HQ preview with a CC0 deed."""
    desc, asset = (CACHE / f'{key}.{ext}' for ext in ('json', 'mp3'))
    url = f'https://freesound.org/people/{AUTHORS[key]}/sounds/{key}/'
    if not desc.exists():
        import requests
        from bs4 import BeautifulSoup
        response = requests.get(url, timeout=35)
        response.raise_for_status()
        page = BeautifulSoup(response.content, 'html.parser')
        data = dict(source=url,
                    license=page.select_one('[title="Go to the full license text"]')['href'],
                    preview=page.select_one('#share-link')['data-static-file-url'])
        desc.write_text(json.dumps(data, indent=2))
    data = json.loads(desc.read_text())
    preview = data['preview']
    if (data['source'].lower() != url.lower()
            or data['license'].split('://')[-1] != 'creativecommons.org/publicdomain/zero/1.0/'
            or not preview.startswith(f'https://cdn.freesound.org/previews/{key // 1000}/{key}_')
            or not preview.endswith('-hq.mp3')):
        raise ValueError(f'Unverified recording {key}')
    if not asset.exists():
        import requests
        response = requests.get(preview, timeout=90)
        response.raise_for_status()
        asset.write_bytes(response.content)
    return asset


def level(x, rate, loop):
    energy = np.mean(x*x, axis=1)
    if loop:
        return np.sqrt(energy.mean())
    c = np.cumsum(np.r_[0, energy])
    size = min(round(.2*rate), len(x))
    return np.sqrt((c[size:] - c[:-size]).max()/size)


def master(name, key, start, end, hp, lp, target):
    with sf.SoundFile(source(key)) as f:
        rate = f.samplerate
        f.seek(round(start * rate))
        x = f.read(round((end-start)*rate), always_2d=True)
    if name not in ('traffic', 'gust', 'surf'):
        x = x.mean(axis=1, keepdims=True)
    x = signal.sosfilt(signal.butter(3, (hp, lp), 'bandpass', fs=rate, output='sos'), x, axis=0)
    loop = name in LOOPS
    if not loop:
        a = int(rate * (.44 if name == 'siren' else .002))
        b = min(len(x)//3, int(rate * (.65 if end-start > 2 else .16)))
        x[:a] *= np.linspace(0, 1, a)[:, None]
        x[-b:] *= np.linspace(1, 0, b)[:, None] ** 2
    x *= (10**(target/20)) / level(x, rate, loop)
    # Reduce only the isolated extreme peaks. Leave room for MP3 reconstruction.
    x *= min(1, .775 / abs(x).max())
    peak = .405
    x = np.where(abs(x) <= .32, x, np.sign(x)*(.32 + (peak-.32)*np.tanh((abs(x)-.32)/(peak-.32))))
    kbps = '160k' if x.shape[1] == 2 else '112k'
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', str(rate),
                    '-ac', str(x.shape[1]), '-i', '-', '-ar', '44100', '-codec:a', 'libmp3lame',
                    '-b:a', kbps, '-map_metadata', '-1', str(BANK / f'{name}.mp3')],
                   input=x.astype('<f4').tobytes(), check=True)


def meter(path):
    x, rate = sf.read(path, always_2d=True)
    peak = 20*np.log10(abs(signal.resample_poly(x, 4, 1, axis=0)).max())
    freq, power = signal.welch(x.mean(axis=1), rate, nperseg=4096)
    mid = power[(freq>=2000) & (freq<6000)].sum()/power.sum()
    high = power[freq>=8000].sum()/power.sum()
    return dict(seconds=round(len(x)/rate, 3), channels=x.shape[1], bytes=path.stat().st_size,
                peak4x_dBTP=round(float(peak), 2), rms_dB=round(float(10*np.log10(np.mean(x*x))), 2),
                max200ms_dB=round(float(20*np.log10(level(x, rate, False))), 2),
                presencePercent=round(float(100*mid), 1), airPercent=round(float(100*high), 1))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true', help='only meter the shipped bank')
    CACHE.mkdir(exist_ok=True, parents=True)
    BANK.mkdir(exist_ok=True, parents=True)
    if not parser.parse_args().check:
        for cut in CUTS:
            master(*cut)
    files = sorted(BANK.glob('*.mp3'))
    assert {p.stem for p in files} == {cut[0] for cut in CUTS}
    report = {p.stem: meter(p) for p in files}
    for name, stats in report.items():
        print(name.ljust(10), *stats.values())
    print(len(report), 'files,', sum(p.stat().st_size for p in files), 'bytes')
    (CACHE / 'bank.json').write_text(json.dumps(report, indent=2))
    assert all(-55 < stats['rms_dB'] < -10 and stats['peak4x_dBTP'] <= -6 for stats in report.values())

"""Measure rendered scenarios, and export audition WAVs. Requires pyloudnorm."""
import json
from pathlib import Path

import numpy as np
import pyloudnorm
import soundfile as sf
from scipy import signal

DIR = Path(__file__).resolve().parents[2] / 'artifacts/audio'
RATE = 24000
METER = pyloudnorm.Meter(RATE)


def metrics(data):
    # A short crack can be followed by several seconds of plain street sound.
    # Measure its active interval as well as the entire post-strike window.
    start = METER.integrated_loudness(data[:2*RATE])
    peak = 20*np.log10(abs(signal.resample_poly(data, 4, 1, axis=0)).max())
    freq, spectrum = signal.welch(data, RATE, nperseg=4096, axis=0)
    presence = spectrum[(freq >= 2000) & (freq < 6000)].sum()/spectrum.sum()
    return dict(peak4x_dBTP=round(float(peak), 2),
                firstTwoSecondsLUFS=round(float(start), 2),
                LUFS_I=round(float(METER.integrated_loudness(data)), 2),
                presencePercent=round(float(100*presence), 2))


if __name__ == '__main__':
    report = {}
    for name in ('controls', 'meteor', 'quake', 'tornado', 'wave', 'singularity', 'lightning',
                 'shatter', 'ignite', 'geyser', 'wrecking', 'boulder', 'laser', 'hail', 'sinkhole',
                 'atomic', 'volcano', 'plunge', 'distant', 'stress', 'phone', 'second', 'second-phone'):
        x = np.fromfile(DIR / (name+'.f32'), dtype='<f4').reshape(-1, 2)
        assert np.isfinite(x).all()
        sf.write(DIR / (name+'.wav'), x, RATE)
        if name == 'controls':
            assert np.max(abs(x[3*RATE:4*RATE])) < 1e-5  # mute
            assert np.max(abs(x[7*RATE:8*RATE])) < 1e-5  # pause
            assert .15 < x[5*RATE:6*RATE].std()/x[RATE:2*RATE].std() < .38
            assert x[9*RATE:].std() > .004  # restored
            window = x[:2*RATE]
        else:
            window = x[RATE:]  # skip the one-second lead-in
        report[name] = metrics(window)
        print(name.ljust(13), report[name])
    (DIR / 'levels.json').write_text(json.dumps(report, indent=2))
    assert all(item['peak4x_dBTP'] <= -2 and item['presencePercent'] < 20 for item in report.values())
    assert report['distant']['LUFS_I'] < report['meteor']['LUFS_I'] - 2
    floor = report['controls']['LUFS_I']
    # Shatter is a single short event. It must stand out during the initial
    # break, have a distinct peak, and still raise the full-window level.
    glass = report['shatter']
    assert glass['firstTwoSecondsLUFS'] > floor + 5
    assert glass['peak4x_dBTP'] > report['controls']['peak4x_dBTP'] + 10
    assert glass['LUFS_I'] > floor + 3
    for name, item in report.items():
        if name not in ('controls', 'shatter'):
            assert item['LUFS_I'] > floor + 5, (name, item)

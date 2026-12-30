"""Offline diffuse sky visibility for the sectioned architecture.

Install numpy and embreex in the local build environment, generate geometry
with tools/landmarks/collect.ts and run this script. No Python or Embree
component is shipped to a player.
"""
from __future__ import annotations
import argparse
import json
import struct
import time
from pathlib import Path

import numpy as np
from embreex.mesh_construction import TriangleMesh
from embreex.rtcore_scene import EmbreeScene

ROOT = Path(__file__).resolve().parents[2]
INPUT = ROOT / 'artifacts' / 'cavity'
BATCH = 12288


def receivers(xyz, normals, tris):
    # Vertices on a sharp joint are shared only within the same planar face.
    # Move the origin partway into that face to avoid double-darkening seams,
    # and a few millimetres into air to keep a ray off its own triangle.
    centres = np.zeros_like(xyz)
    counts = np.zeros((len(xyz), 1), np.float32)
    # A point at the base of a 40m curtain panel cannot shade its entire
    # height. Bound contact shadow influence by the triangle footprint.
    a, b, c = xyz[tris[:, 0]], xyz[tris[:, 1]], xyz[tris[:, 2]]
    span2 = np.maximum.reduce([np.sum(edge * edge, axis=1)
                               for edge in (a - b, b - c, c - a)])
    footprint = np.zeros(len(xyz), np.float32)
    for i in range(3):
        a = tris[:, i]
        np.maximum.at(footprint, a, span2)
        np.add.at(centres, a, xyz[tris[:, (i + 1) % 3]] + xyz[tris[:, (i + 2) % 3]])
        np.add.at(counts, a, np.float32(2))
    delta = centres / np.maximum(counts, 1) - xyz
    size = np.maximum(.001, np.linalg.norm(delta, axis=1, keepdims=True))
    origin = xyz + delta * np.minimum(.25, .89 / size) + normals * .018
    return origin, 1. / (1. + footprint / 156.)


def bake(file, count, indices, samples):
    src = file.read_bytes()
    assert len(src) == 24 * count + 4 * indices
    p, n = np.frombuffer(src, '<f4', 6 * count).reshape(2, count, 3)
    triangles = np.frombuffer(src, '<i4', indices, 24 * count).reshape(-1, 3)
    assert np.isfinite(p).all() and np.isfinite(n).all()
    s = EmbreeScene()
    mesh = TriangleMesh(s, p.copy(), triangles.copy())
    origin, resolution = receivers(p, n, triangles)
    # Fibonacci-disc quadrature, cosine-weighted about the surface normal.
    # Reuse the same domain to avoid speckling along coplanar segments.
    i = np.arange(samples, dtype=np.float32)
    a = (i + .5) * (np.pi * (3 - np.sqrt(5)))
    r2 = (i + .5) / samples
    dx, dy, dz = [v.astype(np.float32).reshape(1, -1, 1) for v in
                  (np.cos(a) * np.sqrt(r2), np.sin(a) * np.sqrt(r2), np.sqrt(1 - r2))]
    output = np.empty(count, np.uint8)
    for start in range(0, count, BATCH):
        sl = slice(start, min(count, start + BATCH))
        z = n[sl]
        ref = np.zeros_like(z)
        ref[:, 1] = np.abs(z[:, 1]) < .91
        ref[:, 0] = 1 - ref[:, 1]
        x = np.cross(z, ref)
        x /= np.maximum(1.e-8, np.linalg.norm(x, axis=1, keepdims=True))
        y = np.cross(z, x)
        dirs = x[:, None, :] * dx + y[:, None, :] * dy + z[:, None, :] * dz
        pts = np.repeat(origin[sl], samples, axis=0)
        lim = np.full(len(pts), 38, np.float32)
        hits = s.run(pts, dirs.reshape(-1, 3), dists=lim, query='DISTANCE').reshape(-1, samples)
        # Diffuse light at small contacts and the sky intercepted by deeper
        # balconies are kept separate from the real-time district skyline.
        weights = 1 + dirs[:, :, 1] * .56
        lost = weights * (.59 * np.exp(-hits * .57) + .41 * np.exp(-hits * .116))
        visibility = np.clip(1. - resolution[sl] * np.sum(lost, axis=1) / np.sum(weights, axis=1), 0, 1)
        output[sl] = np.rint(np.rint(visibility * 31.) * (255. / 31.)).astype(np.uint8)
    return output.tobytes()


def process(scene, dest, samples):
    begin = time.monotonic()
    models = json.loads((scene / 'scene.json').read_text('utf8'))
    packed = bytearray(struct.pack('<4sI', b'SKY1', len(models)))
    for item in models:
        file = scene / (item['key'] + '.mesh')
        values = bake(file, item['count'], item['indices'], samples)
        packed.extend(struct.pack('<III', item['hash'], item['signature'], len(values)))
        packed.extend(values)
    assert 8 < len(packed) <= 8_000_000
    (dest / (scene.name + '.bin')).write_bytes(packed)
    print(scene.name, len(models), len(packed), 'bytes',
          round(time.monotonic() - begin, 1), 's', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('ids', nargs='*')
    parser.add_argument('--samples', type=int, default=48)
    parser.add_argument('--ship', action='store_true')
    args = parser.parse_args()
    assert 8 <= args.samples <= 128
    target = ROOT / 'public' / 'landmarks' if args.ship else INPUT / 'output'
    target.mkdir(parents=True, exist_ok=True)
    for entry in sorted(INPUT.glob('*/scene.json')):
        name = entry.parent.name
        if not args.ids or name.split('-')[0] in args.ids or name in args.ids:
            process(entry.parent, target, args.samples)

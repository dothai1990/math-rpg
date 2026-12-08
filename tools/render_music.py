#!/usr/bin/env python
"""Render the game's music ONCE and ship it as OGG Vorbis (build-time tool, not part of the APK).

    python tools/render_music.py            # all 25 loops + 4 jingles -> assets/music/*.ogg (+ manifest.json / manifest.js)
    python tools/render_music.py --quality 0.4 --only battle,boss

What it does:
  1. serves the project root on a free local port (127.0.0.1, port chosen by the OS) and opens tools/render_music.html in a
     headless Edge started with a fresh temporary profile;
  2. the page runs the EXISTING composer + OfflineAudioContext renderer of js/music.js (Music._render) for every asset and
     POSTs the raw mono Float32 PCM (22050 Hz) back here;
  3. soundfile encodes mono OGG Vorbis. Loops are stored as [last PAD frames][loop][first PAD frames] (PAD = Music.PAD):
     the codec's edge artifacts fall into the pads, and js/music.js cuts the exact loop out after decoding, so the loop
     is seamless whatever delay the decoder has. Jingles are stored as they are.
  4. every file is decoded again here and checked (frame count, error vs the source), and the manifest is written.

Needs: Python with numpy + soundfile (libsndfile with Vorbis), Microsoft Edge. Re-run it whenever the composition in
js/music.js changes, then rebuild the APK (android/build.sh copies assets/ into the APK).
"""
import argparse
import http.server
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import urllib.parse

import numpy as np
import soundfile as sf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'music')
SR = 22050
EDGES = [r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
         r'C:\Program Files\Microsoft\Edge\Application\msedge.exe']


class State:
    quality = 0.35
    items = {}      # file -> dict(loop, frames, bytes, snr)
    done = threading.Event()
    error = None
    pad = None


def encode(name, raw, loop, frames):
    x = np.frombuffer(raw, dtype='<f4').astype(np.float32)
    if len(x) != frames:
        raise ValueError('%s: got %d frames, expected %d' % (name, len(x), frames))
    if not np.isfinite(x).all() or np.abs(x).max() > 1.0001:
        raise ValueError('%s: PCM not finite / out of range (peak %.3f)' % (name, float(np.abs(x).max())))
    path = os.path.join(OUT, name)
    sf.write(path, x, SR, format='OGG', subtype='VORBIS', compression_level=1.0 - State.quality)   # libsndfile: level = 1 - Vorbis quality
    y, sr = sf.read(path, dtype='float32')
    if sr != SR or y.ndim != 1:
        raise ValueError('%s: decoded as %s Hz, %s' % (name, sr, y.shape))
    if len(y) != len(x):
        raise ValueError('%s: decoded %d frames, expected %d' % (name, len(y), len(x)))
    sig = float(np.sqrt(np.mean(x * x)))
    err = float(np.sqrt(np.mean((y - x) ** 2)))
    snr = 20 * np.log10(sig / err) if err > 0 else 99.0
    State.items[name] = dict(file=name, loop=int(loop), frames=int(frames), bytes=os.path.getsize(path), snr=round(snr, 1))
    print('  %-18s %7d bytes  %6d frames  SNR %.1f dB' % (name, State.items[name]['bytes'], frames, snr), flush=True)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(self, *a):
        pass

    def reply(self, code=200, text='ok'):
        b = text.encode()
        self.send_response(code)
        self.send_header('Content-Length', str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_POST(self):
        u = urllib.parse.urlparse(self.path)
        n = int(self.headers.get('Content-Length') or 0)
        body = self.rfile.read(n)
        try:
            if u.path.startswith('/put/'):
                q = urllib.parse.parse_qs(u.query)
                encode(os.path.basename(u.path), body, int(q['loop'][0]), int(q['frames'][0]))
            elif u.path == '/done':
                State.done.set()
            elif u.path == '/error':
                State.error = body.decode(errors='replace')
                State.done.set()
            self.reply()
        except Exception as e:  # report to the page and to the console
            State.error = str(e)
            State.done.set()
            self.reply(500, str(e))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--quality', type=float, default=0.35, help='Vorbis quality 0..1 (default 0.35)')
    ap.add_argument('--only', default='', help='comma list of track / jingle names (default all)')
    ap.add_argument('--timeout', type=int, default=600)
    a = ap.parse_args()
    State.quality = a.quality
    threading.stack_size(128 * 1024 * 1024)   # libvorbis encoding in the default 1 MB thread stack overflows on Windows
    if 'VORBIS' not in sf.available_subtypes('OGG'):
        sys.exit('this soundfile/libsndfile has no OGG Vorbis encoder')
    edge = next((p for p in EDGES if os.path.exists(p)), None) or shutil.which('msedge')
    if not edge:
        sys.exit('msedge.exe not found')
    os.makedirs(OUT, exist_ok=True)

    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    prof = tempfile.mkdtemp(prefix='render_music_edge_')
    url = 'http://127.0.0.1:%d/tools/render_music.html%s' % (port, ('?only=' + a.only) if a.only else '')
    print('serving %s on port %d, Vorbis quality %.2f' % (ROOT, port, a.quality), flush=True)
    proc = subprocess.Popen([edge, '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
                             '--user-data-dir=' + prof, '--autoplay-policy=no-user-gesture-required', url],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        if not State.done.wait(a.timeout):
            State.error = 'timeout after %d s' % a.timeout
    finally:
        # stop only the browser tree this script started (its own pid), never other msedge instances
        subprocess.run(['taskkill', '/T', '/F', '/PID', str(proc.pid)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        srv.shutdown()
        shutil.rmtree(prof, ignore_errors=True)
    if State.error:
        sys.exit('FAILED: ' + State.error)

    # manifest: merge with what is already there so --only keeps the other entries
    mpath = os.path.join(OUT, 'manifest.json')
    old = {}
    if os.path.exists(mpath):
        old = {f['file']: f for f in json.load(open(mpath))['files']}
    old.update(State.items)
    files = [old[k] for k in sorted(old)]
    man = dict(sampleRate=SR, format='ogg/vorbis mono', quality=a.quality, files=files)
    json.dump(man, open(mpath, 'w'), indent=1)
    with open(os.path.join(OUT, 'manifest.js'), 'w') as f:   # for tests.html (script tag works on file://)
        f.write('/* generated by tools/render_music.py */\nwindow.MUSIC_FILES = ' + json.dumps(man, indent=1) + ';\n')
    total = sum(x['bytes'] for x in files)
    print('%d files, total %.2f MB (%d bytes)' % (len(files), total / 1048576, total))


if __name__ == '__main__':
    main()

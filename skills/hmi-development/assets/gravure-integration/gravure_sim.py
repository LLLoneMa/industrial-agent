"""Serve the isolated HMI and the actual compiled simulation module on loopback."""
import argparse
from collections import deque
import ctypes
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
from pathlib import Path
import re
import secrets
import subprocess
import tempfile
import threading
import time
from urllib.parse import urlsplit

ACTIONS = ('start', 'stop', 'recipe', 'fault', 'clear', 'trim')
PROFILE = Path(__file__).with_name('gravure.json')


def compile_module(folder, output):
    subprocess.run(['cc', '-std=c11', '-Wall', '-Wextra', '-Werror', '-Wconversion', '-pedantic',
                    '-DRT_APPLICATION_USE_SIM', '-shared', '-fPIC', str(folder / 'gravure.c'),
                    '-o', str(output)], check=True)


class Line:
    def __init__(self, library, profile):
        self.rt = ctypes.CDLL(str(library))
        self.rt.gravure_profile.restype = ctypes.c_char_p
        self.rt.gravure_cycle.restype = self.rt.gravure_init.restype = None
        fields = {k:v for k,v in profile.items() if k != 'contract'}
        digest = hashlib.sha256(json.dumps(fields, sort_keys=True).encode()).hexdigest()
        if self.rt.gravure_profile().decode() != digest or profile['contract'] != digest:
            raise ValueError('RT 与网关机型不一致，请重新构建')
        self.profile = profile
        self.rt.gravure_init()
        if self.rt.gravure_recipe() != sum(1 << (int(id_[2:])-1) for id_ in profile['recipeUnits']):
            raise ValueError('首单参与组不一致')
        self.lock = threading.Lock()
        self.history = deque(maxlen=90)
        self.events = deque(maxlen=32)
        self.session = secrets.token_hex(12)
        self.seq = 0
        self.tick()

    def tick(self):
        with self.lock:
            self.rt.gravure_cycle()
            self.seq += 1
            if self.seq % 5 == 1:
                self.history.append({'time': int(time.time() * 1000), 'speed': self.rt.gravure_speed(),
                                     'values': {u['id']: u['deviation'] for u in self.units()}})

    def units(self):
        mask = self.rt.gravure_recipe()
        for n in range(1, self.profile['units'] + 1):
            bit = 1 << (n - 1)
            enabled = bool(mask & bit)
            ref = enabled and not mask & (bit - 1)
            yield {'id': f'PU{n}', 'participating': enabled, 'reference': ref,
                   'alarm': n == self.rt.gravure_fault(),
                   'horizontalDeviation': self.rt.gravure_deviation(n) / -2000 if enabled and not ref else None,
                   'deviation': self.rt.gravure_deviation(n) / 1000 if enabled and not ref else None}

    def read(self):
        with self.lock:
            return {'source': 'simulation', 'profile': self.profile, 'session': self.session,
                    'sequence': self.seq, 'revision': self.rt.gravure_revision(),
                    'speed': self.rt.gravure_speed(), 'units': list(self.units()),
                    'history': list(self.history), 'events': list(self.events)}

    def request(self, body):
        with self.lock:
            if not isinstance(body, dict) or body.get('session') != self.session or (
                    type(body.get('revision')) is not int or body['revision'] != self.rt.gravure_revision()):
                return False
            action, value = body.get('action'), body.get('value', 0)
            if action not in ACTIONS or type(value) is not int or not 0 <= value < 16384:
                return False
            if not self.rt.gravure_request(ACTIONS.index(action) + 1, value):
                return False
            # Acceptance is separate from feedback. The cyclic module owns the revision.
            self.events.append({'time': int(time.time() * 1000), 'action': action, 'value': value})
            return True


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, data, mime='application/json'):
        if not isinstance(data, bytes):
            data = json.dumps(data, allow_nan=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.headers.get('Host') != self.server.host:
            return self.reply(403, {})
        path = urlsplit(self.path).path
        if path == '/api/gravure':
            return self.reply(200, self.server.line.read())
        if path == '/gravure':
            html = (self.server.dist / 'index.html').read_text(encoding='utf-8')
            html = re.sub(r'<link\b[^>]*(?:https?://|rel="icon")[^>]*>', '', html)
            return self.reply(200, html.encode(), 'text/html; charset=utf-8')
        elif not path.startswith('/assets/') and path != '/version.json':
            return self.reply(404, {})
        file = (self.server.dist / path[1:]).resolve()
        if not file.is_relative_to(self.server.dist) or not file.is_file():
            return self.reply(404, {})
        return self.reply(200, file.read_bytes(), mimetypes.guess_type(file)[0] or 'application/octet-stream')

    def do_POST(self):
        if (self.path != '/api/gravure' or self.headers.get('Host') != self.server.host
                or self.headers.get('Origin') != 'http://' + self.server.host
                or self.headers.get('Content-Type') != 'application/json'):
            return self.reply(403, {})
        try:
            size = int(self.headers.get('Content-Length', 0))
            if not 0 < size <= 1024:
                return self.reply(400, {})
            body = json.loads(self.rfile.read(size))
        except ValueError:
            return self.reply(400, {})
        accepted = self.server.line.request(body)
        self.reply(202 if accepted else 409, {'accepted': accepted})

    def log_message(self, *args):
        pass


def serve(line, dist, port):
    if not (dist / 'index.html').is_file():
        raise ValueError('先构建 HMI')
    with ThreadingHTTPServer(('127.0.0.1', port), Handler) as server:
        server.host = '127.0.0.1:' + str(server.server_port)
        server.line, server.dist = line, dist.resolve()
        stop = threading.Event()

        def cycle():
            while not stop.wait(0.1):
                line.tick()

        worker = threading.Thread(target=cycle, daemon=True)
        worker.start()
        print('http://' + server.host + '/gravure', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            stop.set()
            worker.join()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--rt', type=Path, required=True, help='RT application/sim directory')
    parser.add_argument('--dist', type=Path, required=True)
    parser.add_argument('--port', type=int, default=0)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        module = Path(tmp) / 'press.so'
        compile_module(args.rt, module)
        serve(Line(module, json.loads(PROFILE.read_text(encoding='utf-8'))), args.dist, args.port)

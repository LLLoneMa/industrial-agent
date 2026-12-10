import contextlib
import io
import json
from pathlib import Path
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from host_installation import WorkBuddyRuntime


class RuntimeTests(unittest.TestCase):
    def test_url_restrictions(self):
        for url in ('http://remote.example', 'http://user:secret@localhost', 'http://localhost/path'):
            with self.subTest(url=url), self.assertRaises(ValueError):
                WorkBuddyRuntime(url)

    def test_install_queries_host_and_check_never_installs(self):
        state = {'plugins': [], 'writes': []}

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_GET(self):
                self.send_response(200); self.end_headers()
                self.wfile.write(json.dumps({'plugins': state['plugins']}).encode())

            def do_POST(self):
                self.assert_header = self.headers.get('X-CodeBuddy-Request')
                body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                state['writes'].append((self.path, body, self.assert_header))
                if self.path == '/api/v1/plugins':
                    state['plugins'] = [{'id': body['plugin'], 'enabled': True, 'version': '0.9.0'}]
                self.send_response(200); self.end_headers(); self.wfile.write(b'{}')

        server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True); thread.start()
        try:
            runtime = WorkBuddyRuntime('http://127.0.0.1:' + str(server.server_port))
            with tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); index = root / '.codebuddy-plugin/marketplace.json'
                index.parent.mkdir(); index.write_text('{"name":"industrial-agent-local"}')
                with self.assertRaises(ValueError):
                    runtime.install_and_verify(root, check=True)
                self.assertEqual([], state['writes'])
                with contextlib.redirect_stdout(io.StringIO()):
                    report = runtime.install_and_verify(root, expected_version='0.9.0')
                self.assertTrue(report['host_installed'])
                self.assertFalse(report['invocation_verified'])
                self.assertEqual(2, len(state['writes']))
                self.assertTrue(all(item[2] == '1' for item in state['writes']))
                runtime.install_and_verify(root, check=True, expected_version='0.9.0')
                with self.assertRaises(ValueError):
                    runtime.install_and_verify(root, expected_version='other')
                state['plugins'][0]['enabled'] = False
                with self.assertRaises(ValueError):
                    runtime.install_and_verify(root)
                self.assertEqual(2, len(state['writes']))
        finally:
            server.shutdown(); server.server_close(); thread.join()

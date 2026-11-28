#!/usr/bin/env python3
"""Tiny static file server for The Maid's Challenge (no backend logic).

It only serves the game's files from this folder. It also sends the two headers that make
the page "cross-origin isolated", which lets the browser run the multi-threaded Stockfish build.

    python3 serve.py            # then open http://localhost:8000
    python3 serve.py 9000       # custom port
"""
import http.server, socketserver, sys, os, webbrowser

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
os.chdir(os.path.dirname(os.path.abspath(__file__)))

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.wasm': 'application/wasm', '.js': 'text/javascript', '.mjs': 'text/javascript',
                      '.woff2': 'font/woff2', '.json': 'application/json'}
    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()
    def log_message(self, *a):
        pass

class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True

if __name__ == '__main__':
    with Server(('127.0.0.1', PORT), Handler) as httpd:
        url = f'http://localhost:{PORT}/'
        print(f"The Maid's Challenge is being served at {url}  (Ctrl+C to stop)")
        if '--no-browser' not in sys.argv:
            try: webbrowser.open(url)
            except Exception: pass
        try: httpd.serve_forever()
        except KeyboardInterrupt: print('\nGoodbye.')

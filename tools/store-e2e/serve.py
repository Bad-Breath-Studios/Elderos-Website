"""Serve Elderos-Website/Store locally the way Apache does on store.elderos.io.

usage: python serve.py <website-repo-root> [port]

- /shared/* comes from <root>/shared
- /checkout/success and /checkout/cancel map to the checkout-*.html pages
- sends Store/.htaccess's Content-Security-Policy, plus http://localhost:8084 in connect-src
  and img-src so pages can reach a local Hub (production CSP never contains localhost)
"""
import http.server
import os
import re
import sys

ROOT = os.path.abspath(sys.argv[1])
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8721
SITE = os.path.join(ROOT, "Store")

_htaccess = open(os.path.join(SITE, ".htaccess"), encoding="utf-8").read()
CSP = re.search(r'Content-Security-Policy "([^"]+)"', _htaccess).group(1)
CSP = CSP.replace("connect-src 'self'", "connect-src 'self' http://localhost:8084", 1)
CSP = CSP.replace("img-src 'self'", "img-src 'self' http://localhost:8084", 1)
ROUTES = {"/checkout/success": "checkout-success.html", "/checkout/cancel": "checkout-cancel.html"}


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=SITE, **kw)

    def translate_path(self, path):
        clean = path.split("?", 1)[0].split("#", 1)[0]
        if clean.startswith("/shared/"):
            return os.path.join(ROOT, "shared", *clean[len("/shared/"):].split("/"))
        route = ROUTES.get(clean.rstrip("/"))
        if route:
            return os.path.join(SITE, route)
        return super().translate_path(path)

    def end_headers(self):
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    print(f"Store site on http://127.0.0.1:{PORT}", flush=True)
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()

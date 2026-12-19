"""Serve Elderos-Website/Account locally the way Apache does on account.elderos.io.

usage: python serve.py <website-repo-root> [port]

- /shared/* comes from <root>/shared
- clean URLs: /register and /register/ -> register.html
- sends Account/.htaccess's Content-Security-Policy, plus http://localhost:8084 in
  connect-src so pages can reach a local Hub (production CSP never contains localhost)
"""
import http.server
import os
import re
import sys

ROOT = os.path.abspath(sys.argv[1])
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8711
SITE = os.path.join(ROOT, "Account")

_htaccess = open(os.path.join(SITE, ".htaccess"), encoding="utf-8").read()
CSP = re.search(r'Content-Security-Policy "([^"]+)"', _htaccess).group(1)
CSP = CSP.replace("connect-src 'self'", "connect-src 'self' http://localhost:8084", 1)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=SITE, **kw)

    def do_GET(self):
        # Account/.htaccess: the old Security page redirects to the account page's Security section.
        if re.fullmatch(r"/security(\.html)?/?", self.path.split("?", 1)[0]):
            self.send_response(301)
            self.send_header("Location", "/#security")
            self.end_headers()
            return
        super().do_GET()

    def translate_path(self, path):
        clean = path.split("?", 1)[0].split("#", 1)[0]
        if clean.startswith("/shared/"):
            return os.path.join(ROOT, "shared", *clean[len("/shared/"):].split("/"))
        m = re.fullmatch(r"/([a-z-]+)/?", clean)
        if m and os.path.isfile(os.path.join(SITE, m.group(1) + ".html")):
            return os.path.join(SITE, m.group(1) + ".html")
        return super().translate_path(path)

    def end_headers(self):
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    print(f"Account site on http://127.0.0.1:{PORT}", flush=True)
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()

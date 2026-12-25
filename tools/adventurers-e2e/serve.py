"""Serve Elderos-Website/Adventurers locally the way Apache does on adventurers.elderos.io.

usage: python serve.py <website-repo-root> [port] [--fixture <file.json>]

- /shared/* comes from <root>/shared; any other unknown path gets index.html, so /<name> works
- sends Adventurers/.htaccess's Content-Security-Policy, plus http://localhost:8084 in connect-src
  so pages can reach a local Hub (production CSP never contains localhost)
- --fixture also answers the profile API from a JSON file. Open the page with
  ?api=http://127.0.0.1:<port> to use it, e.g. /Tester?api=http://127.0.0.1:8731#combat
  The file is one profile response; its optional "_parts" object holds the /market and /casino answers.
  fixtures/presets.json answers /presets. A name in fixtures/variants.json (/Ascendant, /Freebie, ...) gets the
  profile with that entry's top-level fields put over it.
"""
import argparse
import http.server
import json
import os
import re
import time

parser = argparse.ArgumentParser()
parser.add_argument("root")
parser.add_argument("port", nargs="?", type=int, default=8731)
parser.add_argument("--fixture")
args = parser.parse_args()

ROOT = os.path.abspath(args.root)
SITE = os.path.join(ROOT, "Adventurers")
API = "/api/v1/profile"

_htaccess = open(os.path.join(SITE, ".htaccess"), encoding="utf-8").read()
CSP = re.search(r'Content-Security-Policy "([^"]+)"', _htaccess).group(1)
CSP = CSP.replace("connect-src 'self'", "connect-src 'self' http://localhost:8084", 1)
FIXTURES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures")
LANDING = {"mostLiked": [], "recentlyActive": [], "newest": []}


def read_json(path):  # read each time, so edits show on reload
    with open(path, encoding="utf-8") as f:
        return json.load(f)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=SITE, **kw)

    def do_GET(self):
        path = self.path.split("?", 1)[0].rstrip("/")
        if args.fixture and (path == API or path.startswith(API + "/")):
            return self.send_api(path[len(API) + 1:].split("/"))
        return super().do_GET()

    def send_api(self, parts):
        profile = read_json(args.fixture)
        profile.update(read_json(os.path.join(FIXTURES, "variants.json")).get(parts[0].lower(), {}))
        answers = profile.pop("_parts", {})
        eco = (profile.get("worlds") or {}).get("eco") or {}
        if eco.get("summaryUpdatedAt"):  # always "5 minutes ago", whatever the file says
            eco["summaryUpdatedAt"] = int((time.time() - 300) * 1000)
        if parts == [""]:
            status, body = 200, LANDING
        elif parts == ["presets"]:
            status, body = 200, read_json(os.path.join(FIXTURES, "presets.json"))
        elif len(parts) == 1 and parts[0].lower() != "nobody":
            status, body = 200, profile
        elif len(parts) == 2 and parts[1] in answers:
            status, body = 200, answers[parts[1]]
        else:
            status, body = 404, {"success": False, "error": "not_found"}
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def translate_path(self, path):
        clean = path.split("?", 1)[0].split("#", 1)[0]
        if clean.startswith("/shared/"):
            return os.path.join(ROOT, "shared", *clean[len("/shared/"):].split("/"))
        file = super().translate_path(path)
        return file if os.path.isfile(file) else os.path.join(SITE, "index.html")

    def end_headers(self):
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    print(f"Adventurers site on http://127.0.0.1:{args.port}", flush=True)
    http.server.ThreadingHTTPServer(("127.0.0.1", args.port), Handler).serve_forever()

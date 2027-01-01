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

Testing as a logged-in player (only with --fixture; the server listens on 127.0.0.1 only):
- /__login?name=Ascendant gives the browser an unsigned token for that name and opens their profile as its owner.
  /__logout takes it away again. No real Hub accepts such a token.
- PUT /api/v1/profile/style checks the body the way the Hub does, simplified, and keeps the style in memory until the
  server stops.
- /__fail?code=<code> makes the next PUT fail: any error code of the endpoint, "server_error" (500, not JSON) or "drop"
  (the connection closes).
- /__catalogue?kinds=theme,frame leaves only those kinds in /presets ("none": no presets, "all": everything again).
- /__puts lists the bodies of all PUTs so far.
"""
import argparse
import base64
import http.server
import json
import os
import re
import time
import urllib.parse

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
LANDING = {  # names as the Hub sends them: a staff rank only for staff, the rest always
    "mostLiked": [
        {"username": "Ashenvale", "staffRole": "OWNER", "donatorRank": "SAPPHIRE", "gameMode": "IRONMAN",
         "xpRate": "CHALLENGER", "likes": 29, "totalLevel": 1699},
        {"username": "Oskren", "donatorRank": "NONE", "gameMode": "NORMAL", "xpRate": "STANDARD", "likes": 3,
         "totalLevel": 2213},
    ],
    "recentlyActive": [
        {"username": "Saelith", "lastSeen": int((time.time() - 3 * 3600) * 1000), "staffRole": "ADMINISTRATOR", "donatorRank": "ONYX", "gameMode": "NORMAL",
         "xpRate": "ADVENTURER", "totalLevel": 2277, "combatLevel": 126},
    ],
    "newest": [
        {"username": "Littlefen", "donatorRank": "NONE", "gameMode": "HARDCORE_IRONMAN", "xpRate": "STANDARD",
         "createdAt": 1},
    ],
}
SUGGESTIONS = [
    {"username": "Ashenvale", "staffRole": "OWNER", "donatorRank": "SAPPHIRE", "gameMode": "IRONMAN", "xpRate": "CHALLENGER"},
    {"username": "Ashfall", "donatorRank": "NONE", "gameMode": "NORMAL", "xpRate": "STANDARD"},
    {"username": "Oskren", "donatorRank": "NONE", "gameMode": "NORMAL", "xpRate": "STANDARD"},
]
KINDS = ["banner", "frame", "theme", "pattern", "nameStyle", "effect"]
ERRORS = {  # code: (status, the Hub's text)
    "unauthorized": (401, "Authentication required"),
    "rate_limited": (429, "Too many requests. Please try again later."),
    "invalid_body": (400, "That profile style could not be read."),
    "unknown_preset": (400, "That style does not exist."),
    "wrong_kind": (400, "That style does not fit there."),
    "rank_too_low": (403, "Your donator rank has not unlocked that style."),
    "too_many_slots": (400, "Your donator rank does not have that many showcase slots."),
    "bad_showcase_key": (400, "That showcase stat cannot be used."),
}
saved_styles = {}  # lower-case name: style
puts = []
fail_next = []
catalogue_kinds = []  # empty: all


def read_json(path):  # read each time, so edits show on reload
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def load_profile(name):
    profile = read_json(args.fixture)
    profile.update(read_json(os.path.join(FIXTURES, "variants.json")).get(name.lower(), {}))
    if name.lower() in saved_styles:
        profile["style"] = saved_styles[name.lower()]
        profile.pop("styleHidden", None)
    return profile


def make_token(name):
    part = lambda value: base64.b64encode(json.dumps(value).encode()).decode()
    return f"{part({'alg': 'none'})}.{part({'username': load_profile(name)['username'], 'variant': name, 'exp': int(time.time()) + 86400})}.test"


def token_name(header):
    try:
        return json.loads(base64.b64decode(header.removeprefix("Bearer ").split(".")[1]))["variant"]
    except (AttributeError, IndexError, KeyError, ValueError):
        return None


def check_style(raw, rank, staff=None):
    """(style, None) or (None, error code)"""
    try:
        body = json.loads(raw) if len(raw) <= 4096 else None
    except ValueError:
        body = None
    if not isinstance(body, dict):
        return None, "invalid_body"
    catalogue = read_json(os.path.join(FIXTURES, "presets.json"))
    ranks = catalogue["ranks"]
    rank = (rank or "").upper()  # stored in either case, like on the real Hub
    level = ranks.index(rank) if rank in ranks else 0
    presets = {p["id"]: p for p in catalogue["presets"]}
    style = {}
    for kind in KINDS:
        choice = body.get(kind)
        if choice is not None:
            if choice not in presets:
                return None, "unknown_preset"
            if presets[choice]["kind"] != kind:
                return None, "wrong_kind"
            needed = presets[choice].get("staff")
            if needed:  # staff-only: the role opens it, no donator rank does
                roles = catalogue["staffRanks"]
                if (staff or "").upper() not in roles or roles.index(staff.upper()) < roles.index(needed):
                    return None, "rank_too_low"
            elif ranks.index(presets[choice]["rank"]) > level:
                return None, "rank_too_low"
        style[kind] = choice
    keys = body.get("showcase") or []
    slots = [n for r, n in catalogue["showcaseSlots"].items() if ranks.index(r) <= level][-1]
    if len(keys) > slots:
        return None, "too_many_slots"
    if len(set(keys)) < len(keys) or not all(k in catalogue["showcaseKeys"] or re.match(r"(skill|boss):\w+$", k) for k in keys):
        return None, "bad_showcase_key"
    style["showcase"] = keys
    return {"style": style, "showcaseSlots": slots}, None


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=SITE, **kw)

    def do_GET(self):
        path = self.path.split("?", 1)[0].rstrip("/")
        if args.fixture and path == API and "?search=" in self.path:  # name suggestions
            typed = urllib.parse.unquote(self.path.split("?search=", 1)[1]).lower()
            return self.send_json(200, {"players": [p for p in SUGGESTIONS if p["username"].lower().startswith(typed)]})
        if args.fixture and (path == API or path.startswith(API + "/")):
            return self.send_api(path[len(API) + 1:].split("/"))
        if args.fixture and path.startswith("/__"):
            return self.test_switch(path, dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(self.path).query)))
        return super().do_GET()

    def test_switch(self, path, query):
        if path in ("/__login", "/__logout"):
            name = query.get("name", "")
            cookie = urllib.parse.quote(make_token(name)) if path == "/__login" else "; Max-Age=0"
            here = f"http://127.0.0.1:{args.port}"
            self.send_response(302)
            self.send_header("Set-Cookie", f"elderos_token={cookie}; Path=/; SameSite=Lax")
            self.send_header("Location", f"/{urllib.parse.quote(name)}?api={here}")
            self.send_header("Content-Length", "0")
            return self.end_headers()
        if path == "/__fail":
            fail_next[:] = [query["code"]]
        if path == "/__catalogue":
            catalogue_kinds[:] = [] if query["kinds"] == "all" else query["kinds"].split(",")
        self.send_json(200, puts)

    def do_PUT(self):
        raw = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        if not args.fixture or self.path != API + "/style":
            return self.send_json(404, {"success": False, "error": "not_found"})
        puts.append(raw.decode("utf-8", "replace"))
        forced = fail_next.pop() if fail_next else None
        if forced == "drop":
            self.close_connection = True
            return
        if forced == "server_error":
            return self.send_error(500)
        name = token_name(self.headers.get("Authorization"))
        saved, code = check_style(raw, load_profile(name).get("donatorRank"), load_profile(name).get("staffRole")) if name else (None, "unauthorized")
        if forced or code:
            status, message = ERRORS[forced or code]
            return self.send_json(status, {"success": False, "error": forced or code, "message": message})
        saved_styles[name.lower()] = saved["style"]
        self.send_json(200, {"success": True, **saved})

    def send_api(self, parts):
        profile = load_profile(parts[0])
        answers = profile.pop("_parts", {})
        if (token_name(self.headers.get("Authorization")) or "").lower() != parts[0].lower():
            profile.pop("styleHidden", None)  # for the owner only
        eco = (profile.get("worlds") or {}).get("eco") or {}
        if eco.get("summaryUpdatedAt"):  # always "5 minutes ago", whatever the file says
            eco["summaryUpdatedAt"] = int((time.time() - 300) * 1000)
        if parts == [""]:
            status, body = 200, LANDING
        elif parts == ["presets"]:
            status, body = 200, read_json(os.path.join(FIXTURES, "presets.json"))
            body["presets"] = [p for p in body["presets"] if not catalogue_kinds or p["kind"] in catalogue_kinds]
        elif len(parts) == 1 and parts[0].lower() != "nobody":
            status, body = 200, profile
        elif len(parts) == 2 and parts[1] in answers:
            status, body = 200, answers[parts[1]]
        else:
            status, body = 404, {"success": False, "error": "not_found"}
        self.send_json(status, body)

    def send_json(self, status, body):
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

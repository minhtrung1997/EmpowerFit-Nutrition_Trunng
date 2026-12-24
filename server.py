#!/usr/bin/env python3
"""Static app server and Vietnamese food API proxy, with optional MCP support."""

import http.server
import json
import os
from pathlib import Path
import urllib.parse
import urllib.request
from urllib.parse import parse_qs, urlparse, urlsplit

from empowerfit_mcp import student_api

ROOT = Path(__file__).resolve().parent


def fetch_vn_food(name, page):
    query = urllib.parse.urlencode({"page": page, "pageSize": 8, "name": name})
    url = f"https://viendinhduong.vn/api/fe/tool/getPageFoodData?{query}"
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(request, timeout=5) as response:
        return response.read()


class Handler(http.server.SimpleHTTPRequestHandler):
    backend = None

    def parse_request(self):
        if not super().parse_request():
            return False
        if self.server.server_address[0] == "127.0.0.1":
            host = self.headers.get("Host", "").lower()
            if host not in {f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}"}:
                self.send_error(403)
                return False
        return True

    def end_headers(self):
        if getattr(self, "path", "").startswith(("/profile.html", "/js/student-", "/css/student.")):
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Frame-Options", "DENY")
        super().end_headers()

    def api(self):
        parts = urlsplit(self.path)
        if not parts.path.startswith("/api/v1/"):
            return self.send_error(404)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if size < 0 or self.headers.get("Transfer-Encoding"):
                raise ValueError
        except ValueError:
            return self.send_error(400)
        if size > student_api.MAX_BODY:
            status, data = 413, {"error": "body_too_large"}
        else:
            status, data = student_api.dispatch(
                self.command, parts.path[len("/api/v1/"):], parts.query, self.headers, self.rfile.read(size),
                backend=self.backend,
            )
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        for key, value in student_api.PRIVATE.items():
            self.send_header(key, value)
        if status == 401:
            self.send_header("WWW-Authenticate", "Bearer")
        self.end_headers()
        self.wfile.write(body)

    do_POST = do_PUT = api

    def send_head(self):
        if urlsplit(self.path).path == "/":
            self.path = "/index.html"
        file = Path(self.translate_path(self.path)).resolve()
        allowed = file in (ROOT / "index.html", ROOT / "profile.html") or any(
            file.is_relative_to(ROOT / folder) for folder in ("js", "css", "docs/images")
        )
        if not allowed or not file.is_file():
            return self.send_error(404)
        return super().send_head()

    def do_GET(self):
        if self.path.startswith("/api/v1/"):
            return self.api()
        if self.path.startswith('/api/vn-food?'):
            query = parse_qs(urlparse(self.path).query)
            name = query.get('name', [''])[0]
            page = query.get('page', ['1'])[0]
            try:
                data = fetch_vn_food(name, page)
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(data)
            except OSError as error:
                self.send_response(502)
                self.end_headers()
                self.wfile.write(json.dumps({'error': str(error)}).encode())
        else:
            super().do_GET()


def local_server(port, handler=Handler, host="127.0.0.1"):
    from functools import partial
    from http.server import ThreadingHTTPServer
    return ThreadingHTTPServer((host, port), partial(handler, directory=str(ROOT)))


def launch_local(mode, handler):
    """Keep each local planner on a stable browser origin."""
    import errno
    import webbrowser

    ports = {}
    for name, default in (("demo", "8011"), ("live", "8012")):
        key = f"EMPOWERFIT_{name.upper()}_PORT"
        value = os.environ.get(key, default)
        if not (value.isascii() and value.isdecimal() and len(value) <= 5 and 1 <= int(value) <= 65535):
            raise SystemExit(f"{key} must be an integer from 1 to 65535.")
        ports[name] = int(value)
    if ports["demo"] == ports["live"]:
        raise SystemExit("EMPOWERFIT_DEMO_PORT and EMPOWERFIT_LIVE_PORT must be different.")

    port = ports[mode]
    origin = f"http://127.0.0.1:{port}"
    try:
        server = local_server(port, handler)
    except OSError as error:
        reason = "port already in use" if error.errno == errno.EADDRINUSE else str(error)
        raise SystemExit(
            f"EmpowerFit {mode.upper()} | {origin} | {reason}. "
            f"Stop the other server or set EMPOWERFIT_{mode.upper()}_PORT. "
            "Changing ports changes which local drafts are visible."
        ) from None

    with server:
        url = origin + "/profile.html"
        label = "LIVE | Supabase writes are real" if mode == "live" else "DEMO"
        print(f"EmpowerFit {label} | {url} | Planner: {origin}/ | Ctrl+C to stop", flush=True)
        webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 8000))
    if os.environ.get("EMPOWERFIT_MCP_TOKEN") or any(k.startswith("EMPOWERFIT_OAUTH_") for k in os.environ):
        import uvicorn

        from empowerfit_mcp.web import create_app

        host = "0.0.0.0" if os.environ.get("DYNO") else "127.0.0.1"
        uvicorn.run(create_app(fetch_vn_food, port), host=host, port=port, access_log=False)
    else:
        local_server(port, host="0.0.0.0" if os.environ.get("DYNO") else "127.0.0.1").serve_forever()

"""Isolated, loopback-only preview. No demo routes are registered in the deployed app."""
import json
import secrets
import threading
import webbrowser
from uuid import uuid4

from empowerfit_mcp.student_api import Problem
from server import Handler, ROOT, local_server


class DemoData:
    def __init__(self):
        self.lock = threading.Lock()
        self.users = {name: str(uuid4()) for name in ("A", "B")}
        self.sessions = {}
        self.profiles, self.plans, self.entries = {}, {}, {}

    def login(self, name):
        with self.lock:
            token = "demo." + secrets.token_urlsafe(24) + ".local"
            self.sessions[token] = self.users[name]
            return token

    def __call__(self, token, path, data=None, **params):
        with self.lock:
            uid = self.sessions.get(token)
            if uid is None:
                raise Problem(401, "invalid_session")
            if path == "/auth/v1/user":
                name = next(n for n, u in self.users.items() if u == uid)
                return {"id": uid, "email": "Bản thử · Học viên " + name}
            if path == "/rest/v1/student_profiles":
                return [self.profiles[uid]] if uid in self.profiles else []
            if path == "/rest/v1/rpc/student_put_profile":
                self.profiles[uid] = data["payload"]
                return
            if path in ("/rest/v1/rpc/student_create_plan", "/rest/v1/student_meal_plans"):
                store, key = self.plans, "plan_id"
                if data:
                    data = data["payload"]
            elif path == "/rest/v1/student_diary_entries":
                store, key = self.entries, "entry_id"
            else:
                raise AssertionError(path)
            if data:
                if uid not in self.profiles:
                    raise Problem(409, "profile_required")
                pair = (uid, data[key])
                if pair in store:
                    raise Problem(409, "duplicate")
                store[pair] = data
                return
            rows = [row for (owner, ident), row in store.items() if owner == uid
                    and (key not in params or "eq." + ident == params[key])
                    and ("day" not in params or "eq." + row["day"] == params["day"])]
            start = params.get("offset", 0)
            return rows[start:start + params.get("limit", 100)]


class DemoHandler(Handler):
    backend = DemoData()

    def send_data(self, data, media="application/json", status=200):
        body = (json.dumps(data) if media == "application/json" else data).encode()
        self.send_response(status)
        self.send_header("Content-Type", media)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.startswith("/js/student-config.json"):
            return self.send_data({"url": "", "key": "demo"})
        if self.path.startswith("/profile.html"):
            page = (ROOT / "profile.html").read_text(encoding="utf-8")
            start, end = page.index("<h2>Đăng nhập"), page.index("<button>Vào tài khoản")
            page = page[:start] + """<h2>Thử API trên máy</h2>
            <p>Dùng hai tài khoản mô phỏng để kiểm tra dữ liệu riêng. Dữ liệu biến mất khi tắt máy chủ thử.</p>
            <label>Chọn tài khoản<select id="email"><option value="A">Học viên A</option>
            <option value="B">Học viên B</option></select></label><input id="password" type="hidden">
            """ + page[end:]
            return self.send_data(page, "text/html; charset=utf-8")
        return super().do_GET()

    def do_POST(self):
        if self.path == "/auth/v1/token?grant_type=password":
            if self.headers.get("apikey") != "demo":
                return self.send_error(403)
            try:
                size = int(self.headers["Content-Length"])
                if not 0 < size <= 128:
                    raise ValueError
                token = self.backend.login(json.loads(self.rfile.read(size))["email"])
            except (ValueError, KeyError, TypeError):
                return self.send_error(400)
            return self.send_data({"access_token": token})
        if self.path == "/auth/v1/logout?scope=local":
            with self.backend.lock:
                self.backend.sessions.pop(self.headers.get("authorization", "")[7:], None)
            return self.send_data({})
        return super().do_POST()


if __name__ == "__main__":
    with local_server(0, DemoHandler) as server:
        url = f"http://127.0.0.1:{server.server_port}/profile.html"
        print("EmpowerFit DEMO | " + url + " | Ctrl+C to stop", flush=True)
        webbrowser.open(url)
        server.serve_forever()

import json
import os
import tempfile
import unittest
from unittest.mock import patch
from uuid import uuid4

from starlette.testclient import TestClient

from demo import DemoData
from empowerfit_mcp.web import create_app


class StudentAPI(unittest.TestCase):
    def setUp(self):
        self.db = DemoData()
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.enterContext(patch.dict(os.environ, {"EMPOWERFIT_MCP_TOKEN": "x" * 32,
                                                "EMPOWERFIT_SQLITE_PATH": temp.name + "/db"}, clear=True))
        self.enterContext(patch("empowerfit_mcp.student_api.upstream", self.db))
        self.http = self.enterContext(TestClient(create_app(None, 8000)))
        self.a = self.db.login("A")
        self.b = self.db.login("B")
        self.profile = dict(name="Học viên A", age=29, sex="male", height=183, weight=68,
                            activity="Vừa", goal="Tăng cơ", notes="Thử nghiệm")
        self.plan = dict(plan_id=str(uuid4()), title="Test", items=[
            dict(item_id=str(uuid4()), meal="dinner", food="Rice", quantity=100, unit="g"),
            dict(item_id=str(uuid4()), meal="snack1", food="F1", quantity=1, unit="serving")])
        self.entry = dict(entry_id=str(uuid4()), day="2026-12-23", meal="lunch", food="Cơm")

    def call(self, token, path, data=None, expected=200):
        method = "GET" if data is None else "PUT" if path == "profile" else "POST"
        headers = {"authorization": "Bearer " + token} if token else {}
        r = self.http.request(method, "/api/v1/" + path, headers=headers, json=data)
        self.assertEqual(r.status_code, expected, r.text)
        self.assertEqual(r.headers["cache-control"], "no-store")
        return r.json()

    def test_auth_and_validation(self):
        for t in ("", "expired.fake.token", "x"*32):
            self.call(t, "me", expected=401)
        self.assertEqual(self.call(self.a, "me")["id"], self.db.users["A"])
        self.call(self.a, "profile?user_id=other", expected=400)
        self.call(self.a, "profile", self.profile | {"user_id": self.db.users["B"]}, 422)
        self.call(self.a, "profile", self.profile | {"age": True}, 422)
        self.call(self.a, "diary", self.entry | {"day": "2026-02-30"}, 422)
        self.call(self.a, "diary?day=20261223", expected=400)
        self.call(self.a, "diary", expected=400)
        self.call(self.a, "profile", {"name": "a"*140000}, 413)
        self.call(self.a, "diary", self.entry, 409)
        self.call(self.a, "meal-plans", self.plan, 409)

    def test_profile(self):
        self.assertIsNone(self.call(self.a, "profile")["profile"])
        self.call(self.a, "profile", self.profile)
        updated = self.profile | {"weight": 69}
        self.call(self.a, "profile", updated)
        self.assertEqual(self.call(self.db.login("A"), "profile")["profile"], updated)
        self.assertIsNone(self.call(self.b, "profile")["profile"])
        self.assertEqual(len(self.db.profiles), 1)

    def test_meals_and_diary(self):
        self.call(self.a, "profile", self.profile)
        self.call(self.b, "profile", {"name": "B"})
        for change in ({"quantity": -1}, {"user_id": self.db.users["B"]}, {"unit": "box"}):
            bad = json.loads(json.dumps(self.plan))
            bad["items"][1].update(change)
            self.call(self.a, "meal-plans", bad, 422)
        self.assertEqual(self.call(self.a, "meal-plans")["plans"], [])
        self.call(self.a, "meal-plans", self.plan, 201)
        self.assertFalse(self.call(self.a, "meal-plans", self.plan)["created"])
        self.call(self.a, "meal-plans", self.plan | {"title":"Other"}, 409)
        self.call(self.b, "meal-plans?plan_id=" + self.plan["plan_id"], expected=400)
        self.assertEqual(self.call(self.b, "meal-plans")["plans"], [])
        self.call(self.b, "meal-plans", self.plan | {"title":"B"}, 201)
        plans = self.call(self.a, "meal-plans")["plans"]
        self.assertEqual(len(plans), 1)
        self.assertEqual(plans[0]["title"], "Test")
        self.assertEqual([it["meal"] for it in plans[0]["items"]], ["snack1", "dinner"])
        today = "diary?day=2026-12-23"
        self.assertEqual(self.call(self.a, today)["entries"], [])
        self.call(self.a, "diary", self.entry, 201)
        self.assertFalse(self.call(self.a, "diary", self.entry)["created"])
        self.call(self.a, "diary", self.entry | {"calories": 0}, 409)
        rows = self.call(self.a, today)["entries"]
        self.assertEqual(len(rows), 1)
        self.assertIsNone(rows[0]["calories"])
        self.assertIsNone(rows[0]["protein_g"])
        self.assertEqual(self.call(self.a, "diary?day=2026-12-24")["entries"], [])
        self.assertEqual(self.call(self.b, today)["entries"], [])


class StudentTransport(unittest.TestCase):
    def test_postgrest_adapter(self):
        """Exercise real HTTP serialization against a loopback Supabase stand-in."""
        import threading
        import urllib.error
        import urllib.request
        from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
        from urllib.parse import parse_qs, urlsplit

        from server import local_server
        from empowerfit_mcp import student_api

        uid = str(uuid4())
        seen = []

        class FakeSupabase(BaseHTTPRequestHandler):
            def respond(self, status, result):
                self.send_response(status)
                self.end_headers()
                if result is not None:
                    self.wfile.write(json.dumps(result).encode())

            def do_GET(self):
                url = urlsplit(self.path)
                seen.append((url.path, self.headers["Authorization"], self.headers["apikey"]))
                if self.headers["Authorization"] != "Bearer ok.test.token":
                    return self.respond(401, {"code": "bad_jwt"})
                if url.path == "/auth/v1/user":
                    return self.respond(200, {"id": uid, "email": "test@example.invalid"})
                if parse_qs(url.query)["user_id"] != ["eq." + uid]:
                    return self.respond(403, {})
                if url.path == "/rest/v1/student_profiles":
                    return self.respond(200, [{"name": "A"}])
                return self.respond(200, [self.server.row])

            def do_POST(self):
                seen.append((self.path, self.headers["Authorization"], self.headers["apikey"]))
                doc = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                if self.path == "/rest/v1/rpc/student_put_profile" and doc["payload"]["name"] == "A":
                    return self.respond(204, None)
                if self.path == "/rest/v1/student_diary_entries":
                    if hasattr(self.server, "row"):
                        return self.respond(409, {"code":"23505"})
                    self.server.row = doc
                    return self.respond(201, None)
                return self.respond(400, {"code":"22023"})

        with ThreadingHTTPServer(("127.0.0.1", 0), FakeSupabase) as upstream, local_server(0) as app:
            for s in [upstream, app]:
                threading.Thread(target=s.serve_forever, daemon=True).start()
            try:
                def send(resource, method="GET", payload=None, token="ok.test.token"):
                    r = urllib.request.Request(
                        f"http://127.0.0.1:{app.server_port}/api/v1/{resource}",
                        json.dumps(payload).encode() if payload else None,
                        {"Authorization": "Bearer " + token, "Content-Type":"application/json"}, method=method)
                    try:
                        with urllib.request.urlopen(r, timeout=5) as response:
                            return response.status, json.load(response)
                    except urllib.error.HTTPError as error:
                        with error:
                            return error.code, json.load(error)

                with patch.dict(student_api.CONFIG, url=f"http://127.0.0.1:{upstream.server_port}", key="test"):
                    self.assertEqual(send("me", token="expired.test.token")[0], 401)
                    self.assertEqual(send("profile", "PUT", {"name":"A"})[0], 200)
                    self.assertEqual(send("profile")[1]["profile"]["name"], "A")
                    entry = dict(entry_id=str(uuid4()), day="2026-12-23", meal="snack2", food="F1")
                    self.assertEqual(send("diary", "POST", entry)[0], 201)
                    self.assertEqual(send("diary", "POST", entry)[0], 200)
                    self.assertEqual(send("diary", "POST", entry | {"amount":"1"})[0], 409)
                    self.assertTrue(all(t[1:] == ("Bearer ok.test.token", "test") for t in seen[1:]))
            finally:
                app.shutdown()
                upstream.shutdown()

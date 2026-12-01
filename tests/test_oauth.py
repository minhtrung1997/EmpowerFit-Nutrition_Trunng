import os
import tempfile
import time
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from starlette.testclient import TestClient

from empowerfit_mcp.web import create_app


class CoachOAuthTest(unittest.TestCase):
    def test_access(self):
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        issuer = "https://issuer.example"
        resource = "http://127.0.0.1:8000/mcp"
        claims = dict(iss=issuer, aud=resource, sub="coach", scope="empowerfit.coach",
                      exp=int(time.time()) + 300)
        request = {"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}}
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {
            "EMPOWERFIT_SQLITE_PATH": tmp + "/diary.db", "EMPOWERFIT_MCP_TOKEN": "a" * 32,
            "EMPOWERFIT_OAUTH_ISSUER": issuer, "EMPOWERFIT_OAUTH_JWKS_URL": issuer + "/keys",
            "EMPOWERFIT_OAUTH_COACH_SUB": "coach",
        }, clear=True), patch("jwt.PyJWKClient.get_signing_key",
                              return_value=SimpleNamespace(key=key.public_key())), TestClient(
            create_app(None, 8000), base_url=resource.removesuffix("/mcp")
        ) as client:
            self.assertEqual(client.get("/.well-known/oauth-protected-resource/mcp").json()["resource"], resource)
            response = client.post("/mcp", json=request)
            self.assertEqual(response.status_code, 401)
            self.assertIn("resource_metadata", response.headers["www-authenticate"])
            for changed in [{"sub": "other"}, {"aud": "other"}, {"iss": "other"},
                            {"scope": "other"}, {"exp": 1}, {}]:
                token = jwt.encode(claims | changed, key, algorithm="RS256", headers={"kid": "test"})
                headers = {"Authorization": "Bearer " + token, "Accept": "application/json, text/event-stream"}
                response = client.post("/mcp", json=request, headers=headers)
                self.assertEqual(response.status_code, 401 if changed else 200)
                if not changed:
                    tools = response.json()["result"]["tools"]
                    self.assertEqual(len(tools), 6)
                    self.assertTrue(all(t["_meta"]["securitySchemes"][0]["type"] == "oauth2" for t in tools))
            headers["Authorization"] = "Bearer " + "a" * 32
            self.assertEqual(client.post("/mcp", json=request, headers=headers).status_code, 200)

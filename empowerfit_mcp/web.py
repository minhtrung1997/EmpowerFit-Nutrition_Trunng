"""Authenticated Streamable HTTP and PDF downloads for the Heroku app."""

import hashlib
import hmac
import os
import time
from contextlib import asynccontextmanager
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit
from uuid import UUID

from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse, Response
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles

from .oauth import CoachOAuth, SCOPE
from .report import render_pdf
from .store import Store
from . import student_api
from .tools import register_tools

ROOT = Path(__file__).resolve().parent.parent
PRIVATE = {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"}
REPORT_TTL = 600


def create_app(fetch_vn_food, port: int):
    token = os.environ["EMPOWERFIT_MCP_TOKEN"]
    default_url = f"http://127.0.0.1:{port}"
    public_url = os.environ.get("EMPOWERFIT_PUBLIC_URL", default_url).rstrip("/")
    origin = urlsplit(public_url)
    heroku = bool(os.environ.get("DYNO"))
    if len(token) < 32 or not token.isascii() or any(char.isspace() for char in token):
        raise RuntimeError("Set EMPOWERFIT_MCP_TOKEN to a random ASCII token of at least 32 characters.")
    if (
        origin.scheme not in {"http", "https"} or not origin.hostname
        or origin.username or origin.password or origin.path or origin.query or origin.fragment
        or (origin.scheme == "http" and origin.hostname not in {"localhost", "127.0.0.1"})
        or (heroku and origin.scheme != "https")
    ):
        raise RuntimeError("Set EMPOWERFIT_PUBLIC_URL to the app's origin. Heroku requires HTTPS.")
    database_url = os.environ.get("DATABASE_URL", "")
    sqlite_path = os.environ.get("EMPOWERFIT_SQLITE_PATH", "")
    if not database_url and (heroku or not sqlite_path):
        raise RuntimeError("Set DATABASE_URL on Heroku, or EMPOWERFIT_SQLITE_PATH for local development.")
    store = Store(database_url, sqlite_path)
    auth_header = f"Bearer {token}".encode("ascii")

    oauth = CoachOAuth.from_env(f"{public_url}/mcp")
    metadata_path = "/.well-known/oauth-protected-resource/mcp"
    challenge = "Bearer"
    if oauth:
        challenge += f' resource_metadata="{public_url}{metadata_path}", scope="{SCOPE}"'

    async def authorized(scope):
        headers = [value for key, value in scope["headers"] if key == b"authorization"]
        if len(headers) != 1:
            return False
        if hmac.compare_digest(headers[0], auth_header):
            return True
        scheme, _, value = headers[0].partition(b" ")
        if not oauth or scheme.lower() != b"bearer" or not value.isascii() or len(value) > 16384:
            return False
        return await run_in_threadpool(oauth.accepts, value.decode("ascii"))

    async def metadata(_):
        return JSONResponse(oauth.metadata())

    def unauthorized():
        return JSONResponse({"error": "Valid Bearer token required."}, status_code=401,
                            headers={**PRIVATE, "WWW-Authenticate": challenge})

    def sign(payload):
        return hmac.new(token.encode("ascii"), b"diary-pdf:" + payload.encode("ascii"), hashlib.sha256).hexdigest()

    def report_url(profile_id, day):
        payload = f"{profile_id}.{day.isoformat()}.{int(time.time()) + REPORT_TTL}"
        return {
            "download_url": f"{public_url}/reports/download#{payload}.{sign(payload)}",
            "authenticated_pdf_url": f"{public_url}/api/mcp/reports/{profile_id}/{day.isoformat()}.pdf",
            "expires_in_seconds": REPORT_TTL,
        }

    mcp = FastMCP(
        "EmpowerFit Nutrition",
        instructions=(
            "Resolve the participant with list_profiles or get_profile before writing. "
            "Ask for clarification if several profiles match. Use explicit calendar dates, normally Asia/Ho_Chi_Minh. "
            "Keep the same entry UUID when retrying a diary write. Only log figures the user provided or confirmed."
        ),
        stateless_http=True,
        json_response=True,
        max_request_body_size=64 * 1024,
        transport_security=TransportSecuritySettings(
            enable_dns_rebinding_protection=True,
            allowed_hosts=[origin.netloc],
            allowed_origins=[public_url],
        ),
    )
    register_tools(mcp, store, report_url, oauth_scope=SCOPE if oauth else None)
    mcp_app = mcp.streamable_http_app()

    async def protected_mcp(scope, receive, send):
        if scope["path"] != "/mcp":
            await mcp_app(scope, receive, send)
            return
        if not await authorized(scope):
            await unauthorized()(scope, receive, send)
            return

        async def private_send(message):
            if message["type"] == "http.response.start":
                message["headers"] = [
                    *message["headers"], (b"cache-control", b"no-store"),
                ]
            await send(message)

        await mcp_app(scope, receive, private_send)

    @asynccontextmanager
    async def lifespan(_):
        await run_in_threadpool(store.initialize)
        async with mcp.session_manager.run():
            yield

    async def home(_):
        return FileResponse(ROOT / "index.html")

    async def student_profile(_):
        return FileResponse(ROOT / "profile.html", headers={**PRIVATE, "X-Frame-Options": "DENY"})

    async def student_endpoint(request: Request):
        body = bytearray()
        async for chunk in request.stream():
            if len(body) + len(chunk) > student_api.MAX_BODY:
                return JSONResponse({"error": "body_too_large"}, status_code=413, headers=PRIVATE)
            body.extend(chunk)
        status, data = await run_in_threadpool(
            student_api.dispatch, request.method, request.path_params["resource"],
            request.url.query, request.headers, body,
        )
        headers = {**student_api.PRIVATE}
        if status == 401:
            headers["WWW-Authenticate"] = "Bearer"
        return JSONResponse(data, status_code=status, headers=headers)

    async def vn_food(request: Request):
        name = request.query_params.get("name", "")
        page = request.query_params.get("page", "1")
        try:
            body = await run_in_threadpool(fetch_vn_food, name, page)
        except OSError:
            return JSONResponse({"error": "Vietnamese food service unavailable."}, status_code=502)
        return Response(body, media_type="application/json", headers={"Access-Control-Allow-Origin": "*"})

    async def pdf_response(profile_id: UUID, day: date):
        try:
            diary = await run_in_threadpool(store.get_diary, profile_id, day)
        except ValueError:
            return JSONResponse({"error": "Profile not found."}, status_code=404, headers=PRIVATE)
        if not diary["entries"]:
            return JSONResponse({"error": "Diary not found."}, status_code=404, headers=PRIVATE)
        body = await run_in_threadpool(render_pdf, diary)
        return Response(body, media_type="application/pdf", headers={
            **PRIVATE, "Content-Disposition": f'attachment; filename="EmpowerFit-{day.isoformat()}.pdf"',
        })

    async def authenticated_pdf(request: Request):
        if not await authorized(request.scope):
            return unauthorized()
        try:
            day = date.fromisoformat(request.path_params["day"])
        except ValueError:
            return JSONResponse({"error": "Invalid date."}, status_code=400, headers=PRIVATE)
        return await pdf_response(request.path_params["profile_id"], day)

    async def download_page(_):
        return FileResponse(ROOT / "empowerfit_mcp/download.html", headers={
            **PRIVATE, "Content-Security-Policy": "default-src 'none'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
        })

    async def download_report(request: Request):
        if request.headers.get("origin") != public_url:
            return JSONResponse({"error": "Invalid origin."}, status_code=403, headers=PRIVATE)
        chunks = bytearray()
        async for chunk in request.stream():
            chunks.extend(chunk)
            if len(chunks) > 256:
                return Response(status_code=413, headers=PRIVATE)
        try:
            payload, signature = chunks.decode("ascii").rsplit(".", 1)
            profile_id, day, expires = payload.split(".")
            if not hmac.compare_digest(signature, sign(payload)) or int(expires) <= time.time():
                raise ValueError
            return await pdf_response(UUID(profile_id), date.fromisoformat(day))
        except ValueError:
            return JSONResponse({"error": "Invalid or expired report link."}, status_code=403, headers=PRIVATE)

    return Starlette(lifespan=lifespan, routes=[
        *([Route(metadata_path, metadata), Route("/.well-known/oauth-protected-resource", metadata)] if oauth else []),
        Route("/", home),
        Route("/index.html", home),
        Route("/profile.html", student_profile),
        Route("/api/v1/{resource}", student_endpoint, methods=["GET", "POST", "PUT"]),
        Route("/api/vn-food", vn_food),
        Route("/api/mcp/reports/{profile_id:uuid}/{day}.pdf", authenticated_pdf),
        Route("/reports/download", download_page),
        Route("/reports/download", download_report, methods=["POST"]),
        Mount("/css", app=StaticFiles(directory=ROOT / "css")),
        Mount("/js", app=StaticFiles(directory=ROOT / "js")),
        Mount("/docs/images", app=StaticFiles(directory=ROOT / "docs/images", check_dir=False)),
        Mount("/", app=protected_mcp),
    ])

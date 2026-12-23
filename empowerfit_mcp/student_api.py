"""Student API shared by the ASGI app and the standalone local server."""

import json
import math
import re
from datetime import date
from http.client import HTTPException
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import UUID

CONFIG = json.loads((Path(__file__).resolve().parents[1] / "js/student-config.json").read_text())
MAX_BODY = 128 * 1024
ROUTES = {"me": ("GET",), "profile": ("GET", "PUT"), "meal-plans": ("GET", "POST"), "diary": ("GET", "POST")}
MEALS = ("breakfast", "snack1", "lunch", "snack2", "dinner", "snack3")
FACTORS = ("moderate_calorie_factor", "moderate_protein_factor", "intense_calorie_factor", "intense_protein_factor")
PRIVATE = {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff"}


class Problem(Exception):
    def __init__(self, status, code):
        self.status, self.code = status, code


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def upstream(token, path, data=None, **params):
    """Use the student's token, never a privileged database credential."""
    headers = {"apikey": CONFIG["key"], "Authorization": "Bearer " + token, "Content-Type": "application/json"}
    url = CONFIG["url"] + path + ("?" + urlencode(params) if params else "")
    payload = None if data is None else json.dumps(data).encode()
    try:
        with build_opener(NoRedirect).open(Request(url, payload, headers), timeout=9) as res:
            raw = res.read()
            return json.loads(raw) if raw else None
    except HTTPError as exc:
        with exc:
            try:
                code = json.loads(exc.read(8192)).get("code")
            except (ValueError, AttributeError):
                code = None
        if exc.code == 401 or (path == "/auth/v1/user" and exc.code == 403):
            raise Problem(401, "invalid_session")
        if code == "23505":
            raise Problem(409, "duplicate")
        if code == "23503":
            raise Problem(409, "profile_required")
        if exc.code == 403:
            raise Problem(403, "forbidden")
        if exc.code == 429:
            raise Problem(429, "rate_limited")
        if isinstance(code, str) and code.startswith(("22", "23")):
            raise Problem(422, "invalid_data")
        raise Problem(502, "upstream_error")
    except (OSError, HTTPException, ValueError):
        raise Problem(503, "unavailable")


def text(limit):
    def check(v):
        if not isinstance(v, str) or not v.strip() or len(v.strip()) > limit or "\x00" in v:
            raise ValueError
        return v.strip()
    return check


def number(low, high, *, integer=False, positive=False):
    def check(v):
        if type(v) not in (int, float) or not low <= v <= high or not math.isfinite(v):
            raise ValueError
        if (positive and v == 0) or (integer and type(v) is not int):
            raise ValueError
        return v
    return check


def choice(*values):
    def check(v):
        if v not in values:
            raise ValueError
        return v
    return check


def day(v):
    if not isinstance(v, str) or date.fromisoformat(v).isoformat() != v:
        raise ValueError
    return v


def identifier(v):
    if not isinstance(v, str):
        raise ValueError
    return str(UUID(v))


def fields(data, required, optional=None):
    optional = optional or {}
    if not isinstance(data, dict) or data.keys() - required.keys() - optional.keys():
        raise Problem(422, "unexpected_field")
    out = {}
    for name, check in (required | optional).items():
        value = data.get(name)
        try:
            out[name] = None if value is None and name in optional else check(value)
        except (ValueError, TypeError, OverflowError):
            raise Problem(422, "invalid_" + name)
    return out


PROFILE = dict(age=number(1, 120, integer=True), sex=choice("male", "female"),
               height=number(0, 300, positive=True), weight=number(0, 600, positive=True),
               activity=text(120), goal=text(120), notes=text(2000))
ITEM = dict(item_id=identifier, meal=choice(*MEALS), position=number(0, 2147483647, integer=True),
            food=text(300), quantity=number(0, math.inf, positive=True),
            unit=choice("g", "serving"), cooking_method=choice("fresh", "moderate", "intense"))
PLAN = dict(plan_id=identifier, title=text(120), target_formula=choice("normal", "herbalife"),
            calibration_mode=choice("raw", "coach"))
SETTINGS = dict(day=day, custom_calories=number(0, 20000, positive=True),
                **dict.fromkeys(FACTORS, number(0, math.inf)))
ENTRY = dict(entry_id=identifier, day=day, meal=choice(*MEALS), food=text(120))
DETAILS = dict(amount=text(80), calories=number(0, 20000), protein_g=number(0, 1000), notes=text(600))
PLAN_SELECT = ",".join(PLAN | SETTINGS) + ",items:student_meal_plan_items(" + ",".join(ITEM) + ")"
DIARY_SELECT = ",".join(ENTRY | DETAILS)


def sort_items(plan):
    plan["items"].sort(key=lambda x: (MEALS.index(x["meal"]), x["position"], x["item_id"]))
    return plan


def validate_plan(data):
    items = data.pop("items", None)
    if not isinstance(items, list) or not 1 <= len(items) <= 100:
        raise Problem(422, "invalid_items")
    plan = fields({"target_formula": "herbalife", "calibration_mode": "coach", **data}, PLAN, SETTINGS)
    if sum(plan[k] is not None for k in FACTORS) not in (0, 4):
        raise Problem(422, "incomplete_factors")
    plan["items"] = []
    for index, item in enumerate(items):
        if not isinstance(item, dict):
            raise Problem(422, "invalid_item")
        plan["items"].append(fields({"position": index, "cooking_method": "fresh", **item}, ITEM))
    if len({i["item_id"] for i in plan["items"]}) != len(items):
        raise Problem(422, "duplicate_item_id")
    return sort_items(plan)


def student_request(method, resource, query, headers, raw, upstream):
    if resource not in ROUTES:
        raise Problem(404, "not_found")
    if method not in ROUTES[resource]:
        raise Problem(405, "method_not_allowed")
    if len(raw) > MAX_BODY:
        raise Problem(413, "body_too_large")
    auth = headers.get_all("authorization", []) if hasattr(headers, "get_all") else headers.getlist("authorization")
    if len(auth) != 1 or len(auth[0]) > 16384 or not re.fullmatch(
        r"(?i:Bearer) [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+", auth[0]
    ):
        raise Problem(401, "invalid_session")
    token = auth[0].split(" ", 1)[1]
    try:
        params = parse_qs(query, keep_blank_values=True, strict_parsing=True, max_num_fields=4)
        allowed = set()
        filters = {}
        if method == "GET" and resource in ("diary", "meal-plans"):
            allowed.add("offset")
            offset = int(params.get("offset", ["0"])[0])
            if not 0 <= offset <= 2147483647:
                raise ValueError
            filters.update(offset=offset, limit=100)
            if resource == "diary":
                allowed.add("day")
                filters["day"] = "eq." + day(params["day"][0])
        if params.keys() - allowed or any(len(x) != 1 for x in params.values()):
            raise ValueError
    except (ValueError, KeyError):
        raise Problem(400, "invalid_query")
    data = None
    if method != "GET":
        if headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
            raise Problem(415, "json_required")
        try:
            data = json.loads(raw.decode("utf-8"))
            if not isinstance(data, dict):
                raise ValueError
            json.dumps(data, ensure_ascii=False, allow_nan=False).encode()
        except (ValueError, RecursionError):
            raise Problem(400, "invalid_json")
    elif raw:
        raise Problem(400, "unexpected_body")

    user = upstream(token, "/auth/v1/user")
    if not isinstance(user, dict) or not user.get("id") or user.get("is_anonymous"):
        raise Problem(401, "invalid_session")
    if resource == "me":
        return 200, {"id": user["id"], "email": user.get("email")}
    own = "eq." + user["id"]
    if resource == "profile":
        if method == "GET":
            rows = upstream(token, "/rest/v1/student_profiles", user_id=own, select="name," + ",".join(PROFILE))
            return 200, {"profile": rows[0] if rows else None}
        profile = fields(data, {"name": text(120)}, PROFILE)
        upstream(token, "/rest/v1/rpc/student_put_profile", {"payload": profile})
        return 200, {"profile": profile}

    plans = resource == "meal-plans"
    path = "/rest/v1/student_meal_plans" if plans else "/rest/v1/student_diary_entries"
    select = PLAN_SELECT if plans else DIARY_SELECT
    key = "plan_id" if plans else "entry_id"
    if method == "GET":
        rows = upstream(token, path, select=select, user_id=own, order="created_at," + key, **filters)
        if plans:
            return 200, {"plans": [sort_items(row) for row in rows]}
        return 200, {"entries": rows}

    row = validate_plan(data) if plans else fields(data, ENTRY, DETAILS)
    try:
        if plans:
            upstream(token, "/rest/v1/rpc/student_create_plan", {"payload": row})
        else:
            upstream(token, path, row)
        return 201, {key: row[key], "created": True}
    except Problem as exc:
        if exc.code != "duplicate":
            raise
        # Compare the complete record under the same identity before accepting a retry.
        rows = upstream(token, path, select=select, user_id=own, **{key: "eq." + row[key]})
        if rows and (sort_items(rows[0]) if plans else rows[0]) == row:
            return 200, {key: row[key], "created": False}
        raise Problem(409, "id_conflict")


def dispatch(*args, backend=None):
    try:
        return student_request(*args, backend or upstream)
    except Problem as exc:
        return exc.status, {"error": exc.code}

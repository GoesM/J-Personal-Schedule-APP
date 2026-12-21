"""Private, single-space operation log. Run manage.py init before gunicorn app:app."""

import hashlib
import json
import os
import re
import sqlite3
import uuid
from contextlib import closing
from datetime import date, datetime
from http import HTTPStatus
from pathlib import Path


MAX_BODY = 3 * 1024 * 1024
MAX_CHANGES = 128
MAX_CURSOR = 2**53 - 1  # Clients store JSON numbers.
ID = re.compile(r"[A-Za-z0-9-]{1,240}")
CLOCK = re.compile(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]")
TOKEN = re.compile(r"Bearer ([A-Za-z0-9_-]{43})", re.I | re.ASCII)
PERSONA = re.compile(r"[EI][NS][TF][JP]")
KINDS = ("daily", "long", "appearance")


class APIError(Exception):
    def __init__(self, status, code):
        self.status = status
        self.code = code


def require(condition):
    if not condition:
        raise APIError(400, "invalid_request")


def database_path():
    return Path(os.environ.get("JSCHEDULE_DB", "/var/lib/jschedule/schedule.sqlite3"))


def connect():
    # Never silently create a new space on a misconfigured host.
    uri = database_path().resolve().as_uri() + "?mode=rw"
    db = sqlite3.connect(uri, uri=True, isolation_level=None, timeout=8)
    db.row_factory = sqlite3.Row
    return db


def digest(token):
    return hashlib.sha256(token.encode("ascii")).digest()


def authorize(db, device_hash):
    found = db.execute(
        "SELECT 1 FROM devices WHERE digest=? AND revoked IS NULL", (device_hash,)
    ).fetchone()
    if not found:
        raise APIError(401, "unauthorized")


def encode(value):
    # Sorting object keys makes retransmissions with different JSON formatting identical.
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"),
                      sort_keys=True).encode("utf-8")


def parse_request(env):
    if env.get("CONTENT_TYPE", "").partition(";")[0].strip().lower() != "application/json":
        raise APIError(415, "unsupported_media_type")
    header = env.get("CONTENT_LENGTH", "")
    if not header and env.get("wsgi.input_terminated"):
        body = env["wsgi.input"].read(MAX_BODY + 1)
        if len(body) > MAX_BODY:
            raise APIError(413, "payload_too_large")
    else:
        require(isinstance(header, str) and re.fullmatch(r"[0-9]{1,15}", header))
        size = int(header)
        if size > MAX_BODY:
            raise APIError(413, "payload_too_large")
        body = env["wsgi.input"].read(size)
        require(len(body) == size)

    def unique(pairs):
        obj = dict(pairs)
        require(len(obj) == len(pairs))
        return obj

    def reject_constant(_):
        raise ValueError()

    try:
        return json.loads(body.decode("utf-8"), object_pairs_hook=unique, parse_constant=reject_constant)
    except (ValueError, RecursionError):
        raise APIError(400, "invalid_request") from None


def valid_id(value):
    return isinstance(value, str) and ID.fullmatch(value)


def valid_date(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        return False
    try:
        return bool(date.fromisoformat(value))
    except ValueError:
        return False


def valid_timestamp(value):
    if not isinstance(value, str) or len(value) > 64:
        return False
    try:
        return bool(datetime.fromisoformat(value.removesuffix("Z") + ("+00:00" if value.endswith("Z") else "")))
    except ValueError:
        return False


def check_item(item, kind):
    require(isinstance(item, dict) and isinstance(item.get("title"), str))
    if kind == "long":
        require(item.get("kind") == "longtodo" and item["title"].strip())
        require(not item.get("ddl") or valid_date(item["ddl"]))
        require(not item.get("done") or valid_timestamp(item.get("completedAt")))
    else:
        # Older daily records include "course", or omit kind entirely.
        require(item.get("kind") != "longtodo" and valid_date(item.get("date")))
    stack = [item]
    while stack:
        node = stack.pop()
        require(isinstance(node, dict) and isinstance(node.get("title"), str))
        for key in ("notes", "location", "kind"):
            require(key not in node or isinstance(node[key], str))
        if node is not item:
            require("id" not in node or valid_id(node["id"]))
            require(not node.get("date") or valid_date(node["date"]))
        start, end = node.get("start", ""), node.get("end", "")
        if start or end:
            require(isinstance(start, str) and CLOCK.fullmatch(start) and
                    isinstance(end, str) and CLOCK.fullmatch(end) and start < end)
        children = node.get("children", [])
        require(isinstance(children, list))
        stack.extend(children)


def validate_change(change):
    require(isinstance(change, dict) and set(change) == {"kind", "op"})
    kind, op = change["kind"], change["op"]
    require(kind in KINDS and isinstance(op, dict) and valid_id(op.get("id")))
    if kind == "appearance":
        require(set(op) <= {"id", "persona", "mbti", "revision"})
        require(type(op.get("revision")) is int and 1 <= op["revision"] <= MAX_CURSOR)
        for value in (op.get("persona"), op.get("mbti", op.get("persona"))):
            require(isinstance(value, str) and PERSONA.fullmatch(value))
    else:
        require(set(op) <= {"id", "itemId", "at", "parents", "ancestors", "deleted", "item"})
        # Daily item IDs are opaque grouping keys in the original store. Only
        # the operation ID is a filename; imported grouping keys can be non-UUIDs.
        valid_ref = valid_id if kind == "long" else lambda s: isinstance(s, str) and 0 < len(s) <= 512
        require(valid_ref(op.get("itemId")) and valid_timestamp(op.get("at")))
        for key in ("parents", "ancestors"):
            if key == "ancestors" and kind == "daily" and key not in op:
                continue
            refs = op.get(key)
            require(isinstance(refs, list) and all(valid_ref(ref) and ref != op["id"] for ref in refs))
        require("deleted" not in op or type(op["deleted"]) is bool)
        check_item(op.get("item"), kind)
        # Old imports can carry extra calendar metadata. Keep it, but keep connection
        # settings off this endpoint, even if supplied inside an item or child.
        nodes = [op["item"]]
        while nodes:
            node = nodes.pop()
            if isinstance(node, list):
                nodes.extend(v for v in node if isinstance(v, (dict, list)))
            elif isinstance(node, dict):
                for key, value in node.items():
                    name = re.sub(r"[-_]", "", key.lower())
                    require(name not in {"url", "user", "username", "branch", "authorization",
                                         "credentials", "git", "settings", "privatekey"} and
                            not name.endswith(("token", "password", "secret", "apikey")))
                    if isinstance(value, (dict, list)):
                        nodes.append(value)
    try:
        raw = encode(op)
    except (ValueError, UnicodeError, RecursionError):
        raise APIError(400, "invalid_request") from None
    if len(raw) > MAX_BODY - 256:
        raise APIError(413, "payload_too_large")
    return kind, op["id"], raw


def status(db):
    row = db.execute("SELECT instance,(SELECT IFNULL(MAX(seq),0) FROM operations) AS cursor "
                     "FROM space WHERE id=1").fetchone()
    if row is None:
        raise APIError(503, "service_unavailable")
    return dict(row)


def sync(db, device_hash, payload):
    require(isinstance(payload, dict) and set(payload) == {"instance", "cursor", "changes"})
    instance, cursor, changes = payload["instance"], payload["cursor"], payload["changes"]
    require(isinstance(instance, str))
    try:
        require(str(uuid.UUID(instance)) == instance)
    except ValueError:
        raise APIError(400, "invalid_request") from None
    require(type(cursor) is int and 0 <= cursor <= MAX_CURSOR and isinstance(changes, list))
    if len(changes) > MAX_CHANGES:
        raise APIError(413, "payload_too_large")
    entries = [validate_change(change) for change in changes]

    with db:
        db.execute("BEGIN IMMEDIATE" if entries else "BEGIN")
        authorize(db, device_hash)  # Revocation also takes effect during request-body upload.
        current = status(db)
        if current["instance"] != instance:
            raise APIError(409, "instance_mismatch")
        if cursor > current["cursor"]:
            raise APIError(409, "invalid_cursor")
        for kind, op_id, raw in entries:
            previous = db.execute("SELECT body FROM operations WHERE kind=? AND op_id=?",
                                  (kind, op_id)).fetchone()
            if previous:
                if previous[0] != raw:
                    raise APIError(409, "op_conflict")
            else:
                db.execute("INSERT INTO operations(kind,op_id,body) VALUES (?,?,?)", (kind, op_id, raw))
        high = status(db)["cursor"] if entries else current["cursor"]
        page = []
        used = 128  # Fixed envelope including UUID and a safe-integer cursor is under 128 bytes.
        for seq, kind, raw in db.execute(
                "SELECT seq,kind,body FROM operations WHERE seq>? ORDER BY seq LIMIT ?",
                (cursor, MAX_CHANGES)):
            record = b'{"kind":"' + kind.encode("ascii") + b'","op":' + raw + b'}'
            if used + len(record) + 1 > MAX_BODY:
                break
            used += len(record) + 1
            page.append(record)
            cursor = seq
        return (b'{"instance":"' + instance.encode("ascii") + b'","cursor":' + str(cursor).encode() +
                b',"more":' + (b'true' if cursor < high else b'false') +
                b',"changes":[' + b','.join(page) + b']}')


def handle(env):
    method, path = env["REQUEST_METHOD"], env.get("PATH_INFO", "")
    if (method, path) == ("GET", "/health"):
        with closing(connect()) as db:
            status(db)
        return b'{"ok":true}'
    token = TOKEN.fullmatch(env.get("HTTP_AUTHORIZATION", ""))
    if not token:
        raise APIError(401, "unauthorized")
    device_hash = digest(token.group(1))
    with closing(connect()) as db:
        authorize(db, device_hash)
        if (method, path) == ("GET", "/v1/status"):
            return encode(status(db))
        if (method, path) == ("POST", "/v1/sync"):
            return sync(db, device_hash, parse_request(env))
        raise APIError(404, "not_found")


def app(environ, start_response):
    try:
        body, code = handle(environ), 200
    except APIError as exc:
        body, code = encode({"error": exc.code}), exc.status
    except sqlite3.Error:
        body, code = b'{"error":"service_unavailable"}', 503
    headers = [("Content-Type", "application/json; charset=utf-8"),
               ("Content-Length", str(len(body))), ("Cache-Control", "no-store")]
    if code == 401:
        headers.append(("WWW-Authenticate", "Bearer"))
    start_response(str(code) + " " + HTTPStatus(code).phrase, headers)
    return [body]

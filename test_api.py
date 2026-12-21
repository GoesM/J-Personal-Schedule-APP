"""Run with python3 -m unittest discover -s server (no network or production DB)."""

import io
import json
import os
import re
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing, redirect_stdout
from pathlib import Path
from unittest.mock import patch

import app as api
import manage


def daily(op_id, **fields):
    item = {"title": "示例", "date": "2026-12-01", **fields}
    return {"kind": "daily", "op": {"id": op_id, "itemId": "旧数据:一", "at": "2026-12-01T09:00:00.000Z",
                                     "parents": [], "item": item}}


def command(*args):
    output = io.StringIO()
    with redirect_stdout(output):
        manage.main(args)
    return output.getvalue()


class SyncTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.database = Path(temp.name) / "private.sqlite3"
        environ = patch.dict(os.environ, {"JSCHEDULE_DB": str(self.database)})
        environ.start()
        self.addCleanup(environ.stop)
        command("init")
        self.token = command("issue", "测试设备").strip()
        self.instance = self.request("GET", "/v1/status")[1]["instance"]

    def request(self, method, path, payload=None, *, token=None, body=None, extra=None):
        data = body if body is not None else api.encode(payload)
        env = {"REQUEST_METHOD": method, "PATH_INFO": path, "wsgi.input": io.BytesIO(data),
               "CONTENT_LENGTH": str(len(data)), "CONTENT_TYPE": "application/json",
               "HTTP_AUTHORIZATION": "Bearer " + (self.token if token is None else token), **(extra or {})}
        status = []
        raw = b"".join(api.app(env, lambda line, _: status.append(int(line.split()[0]))))
        self.assertLessEqual(len(raw), api.MAX_BODY)
        return status[0], json.loads(raw)

    def send(self, changes=(), cursor=0, **fields):
        return self.request("POST", "/v1/sync", {"instance": self.instance, "cursor": cursor,
                                                "changes": list(changes), **fields})

    def test_auth_management_and_live_backup(self):
        self.assertRegex(self.token, re.compile(r"^[A-Za-z0-9_-]{43}$"))
        self.assertEqual(self.request("GET", "/health", token=""), (200, {"ok": True}))
        self.assertEqual(self.request("GET", "/v1/status", token="")[0], 401)
        other = command("issue", "另一台设备").strip()
        self.assertNotEqual(self.token, other)
        rows = [json.loads(line) for line in command("list").splitlines()]
        self.assertEqual(set(rows[0]), {"id", "label", "created", "revoked"})
        with closing(api.connect()) as db:
            self.assertEqual(db.execute("SELECT digest FROM devices WHERE id=?", (rows[0]["id"],)).fetchone()[0],
                             api.digest(self.token))
        command("init")
        self.assertEqual(self.request("GET", "/v1/status")[1]["instance"], self.instance)
        self.send([daily("v1")])
        target = self.database.with_name("snapshot.db")
        command("backup", str(target))
        with closing(sqlite3.connect(target)) as copy:
            self.assertEqual(copy.execute("SELECT COUNT(*) FROM operations").fetchone()[0], 1)
            self.assertEqual(copy.execute("SELECT instance FROM space").fetchone()[0], self.instance)
        with self.assertRaises(FileExistsError):
            command("backup", str(target))
        command("revoke", str(rows[0]["id"]))
        self.assertEqual(self.send()[0], 401)
        self.assertEqual(self.request("GET", "/v1/status", token=other)[0], 200)
        self.assertNotIn(self.token.encode(), self.database.read_bytes())

    def test_legacy_kinds_roundtrip_and_rollback(self):
        d = daily("a", kind="course", start="09:50", end="12:15", children=[{"id": "c", "title": "子项"}])
        task = {"kind": "long", "op": {"id": "a", "itemId": "work", "at": "2026-12-01T01:00:00Z",
                                      "parents": ["older"], "ancestors": ["oldest", "older"], "deleted": False,
                                      "item": {"kind": "longtodo", "title": "长期", "done": True,
                                               "completedAt": "2026-12-01T08:00:00+08:00", "ddl": ""}}}
        pref = {"kind": "appearance", "op": {"id": "a", "revision": 2, "persona": "ISTJ", "mbti": "ISTP"}}
        items = [d, task, pref]
        self.assertEqual(self.send(items)[1], {"instance": self.instance, "cursor": 3, "more": False,
                                              "changes": items})
        reordered = {**d, "op": dict(reversed(list(d["op"].items())))}
        self.assertEqual(self.send([reordered], 3)[1]["changes"], [])
        self.assertEqual(self.send([daily("next"), daily("a")], 3), (409, {"error": "op_conflict"}))
        self.assertEqual(self.send(cursor=3)[1]["cursor"], 3)
        self.assertEqual(self.request("GET", "/v1/status")[1]["cursor"], 3)

    def test_validation_is_atomic_and_does_not_echo_contents(self):
        bad = [daily("q", token="example"), daily("q", start="99:00", end="19:00"),
               daily("q", date="2026-02-31"), {"kind": "git", "op": {}},
               {"kind": "appearance", "op": {"id": "a", "revision": 7, "persona": "unknown"}}]
        for entry in bad:
            self.assertEqual(self.send([daily("first"), entry]), (400, {"error": "invalid_request"}))
        self.assertEqual(self.send(cursor=1), (409, {"error": "invalid_cursor"}))
        self.assertEqual(self.send(instance="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"),
                         (409, {"error": "instance_mismatch"}))
        self.assertEqual(self.send(cursor=True)[0], 400)
        self.assertEqual(self.send(["x"] * 129)[0], 413)
        self.assertEqual(self.send([])[1]["cursor"], 0)
        self.assertEqual(self.request("POST", "/v1/sync", body=b'{"x":0,"x":1}')[0], 400)
        self.assertEqual(self.request("POST", "/v1/sync", body=b"{}", extra={
            "CONTENT_LENGTH": str(api.MAX_BODY + 1)})[0], 413)

    def test_pages_stop_on_count_and_bytes_without_skipping(self):
        first = [daily("d" + str(i)) for i in range(128)]
        self.send(first)
        last = daily("last")
        page = self.send([last])[1]
        self.assertTrue(page["more"])
        self.assertEqual(page["changes"], first)
        self.assertEqual(self.send(cursor=page["cursor"])[1]["changes"], [last])
        cursor = 129
        for i in range(2):
            self.assertEqual(self.send([daily("big" + str(i), notes="文" * 540000)], cursor)[0], 200)
        p = self.send(cursor=cursor)[1]
        self.assertTrue(p["more"])
        self.assertEqual(len(p["changes"]), 1)
        q = self.send(cursor=p["cursor"])[1]
        self.assertFalse(q["more"])
        self.assertEqual(q["cursor"], 131)

    def test_concurrent_devices_retry_the_same_op(self):
        def push(i):
            return self.send([daily("shared"), daily("d" + str(i))])[0]
        with ThreadPoolExecutor(max_workers=5) as pool:
            self.assertEqual(list(pool.map(push, range(10))), [200] * 10)
        changes = self.send()[1]["changes"]
        self.assertEqual(len(changes), 11)
        self.assertEqual(len({c["op"]["id"] for c in changes}), 11)


if __name__ == "__main__":
    unittest.main()

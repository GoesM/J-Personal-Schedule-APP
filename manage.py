"""Local administration only. The device secret is printed once, by the issue command."""

import argparse
import json
import os
import secrets
import sqlite3
import sys
import uuid
from contextlib import closing
from pathlib import Path

from app import connect, database_path, digest


def initialize():
    path = database_path()
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.close(os.open(path, os.O_CREAT | os.O_RDWR, 0o600))
    with closing(connect()) as db:
        db.execute("PRAGMA journal_mode=WAL")
        with db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("CREATE TABLE IF NOT EXISTS space (id INTEGER PRIMARY KEY CHECK(id=1), "
                       "instance TEXT NOT NULL)")
            db.execute("INSERT OR IGNORE INTO space VALUES (1,?)", (str(uuid.uuid4()),))
            db.execute("CREATE TABLE IF NOT EXISTS devices (id INTEGER PRIMARY KEY, label TEXT NOT NULL, "
                       "digest BLOB NOT NULL UNIQUE, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, "
                       "revoked TEXT)")
            db.execute("CREATE TABLE IF NOT EXISTS operations (seq INTEGER PRIMARY KEY, kind TEXT NOT NULL, "
                       "op_id TEXT NOT NULL, body BLOB NOT NULL, UNIQUE(kind,op_id))")


def issue(db, label):
    if not label.strip() or len(label) > 120 or not label.isprintable():
        raise ValueError("设备名称必须为 1–120 个可显示字符")
    token = secrets.token_urlsafe(32)
    db.execute("INSERT INTO devices(label,digest) VALUES (?,?)", (label.strip(), digest(token)))
    return token


def backup(db, target):
    # The SQLite backup API includes committed WAL records while the service is online.
    # Exclusive creation prevents overwriting another backup or the live database.
    os.close(os.open(target, os.O_CREAT | os.O_EXCL | os.O_RDWR, 0o600))
    try:
        with closing(sqlite3.connect(target)) as copy:
            db.backup(copy, pages=128)
            if copy.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                raise ValueError("备份完整性检查失败")
    except BaseException:
        target.unlink()
        raise


def main(argv=None):
    parser = argparse.ArgumentParser(description="管理个人日程同步服务")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("init")
    commands.add_parser("issue").add_argument("label")
    commands.add_parser("list")
    commands.add_parser("revoke").add_argument("id", type=int)
    commands.add_parser("backup").add_argument("file", type=Path)
    args = parser.parse_args(argv)
    if args.command == "init":
        initialize()
        return
    with closing(connect()) as db:
        if args.command == "issue":
            print(issue(db, args.label))
        elif args.command == "list":
            for row in db.execute("SELECT id,label,created,revoked FROM devices ORDER BY id"):
                print(json.dumps(dict(row), ensure_ascii=False))
        elif args.command == "revoke":
            result = db.execute("UPDATE devices SET revoked=COALESCE(revoked,CURRENT_TIMESTAMP) WHERE id=?",
                                (args.id,))
            if result.rowcount == 0:
                raise ValueError("设备 ID 不存在")
        elif args.command == "backup":
            backup(db, args.file)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, sqlite3.Error) as exc:
        sys.exit(str(exc))

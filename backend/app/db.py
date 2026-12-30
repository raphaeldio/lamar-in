"""Penyimpanan SQLite kecil. Satu koneksi bersama, dijaga lock."""
import json
import sqlite3
import threading
import time
import uuid
from pathlib import Path
from typing import Any

SCHEMA = """
CREATE TABLE IF NOT EXISTS users(
  id TEXT PRIMARY KEY, token_hash TEXT UNIQUE NOT NULL, name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '', wa_opt_in INTEGER NOT NULL DEFAULT 0, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, status TEXT NOT NULL, step TEXT NOT NULL DEFAULT '',
  profile TEXT, query TEXT, results TEXT, error TEXT, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS documents(
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, session_id TEXT NOT NULL, kind TEXT NOT NULL,
  filename TEXT NOT NULL, mime TEXT NOT NULL, path TEXT NOT NULL, size INTEGER NOT NULL, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS applications(
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, session_id TEXT NOT NULL, job_id TEXT NOT NULL,
  job TEXT NOT NULL, score INTEGER NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL,
  status TEXT NOT NULL, provider TEXT NOT NULL DEFAULT '', thread_ref TEXT NOT NULL DEFAULT '',
  message_ref TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', sent_at REAL, created REAL NOT NULL,
  UNIQUE(session_id, job_id));
CREATE TABLE IF NOT EXISTS replies(
  id TEXT PRIMARY KEY, application_id TEXT NOT NULL, user_id TEXT NOT NULL, external_id TEXT UNIQUE NOT NULL,
  sender TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, category TEXT NOT NULL,
  summary TEXT NOT NULL, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS events(
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, session_id TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL, payload TEXT NOT NULL, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS payments(
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, session_id TEXT NOT NULL, product TEXT NOT NULL,
  amount INTEGER NOT NULL, status TEXT NOT NULL, provider TEXT NOT NULL, redirect_url TEXT NOT NULL DEFAULT '',
  created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS simulations(
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, session_id TEXT NOT NULL, scenarios TEXT NOT NULL,
  common TEXT NOT NULL, story TEXT, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS push_subs(
  endpoint TEXT PRIMARY KEY, user_id TEXT NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS wa_messages(
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS gmail_accounts(
  user_id TEXT PRIMARY KEY, email TEXT NOT NULL, token BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS oauth_states(
  state_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS preferences(
  user_id TEXT PRIMARY KEY, data TEXT NOT NULL, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS signals(
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, data TEXT NOT NULL, note TEXT NOT NULL, created REAL NOT NULL);
CREATE INDEX IF NOT EXISTS ix_signals ON signals(user_id, created);
CREATE INDEX IF NOT EXISTS ix_events ON events(user_id, id);
CREATE INDEX IF NOT EXISTS ix_apps ON applications(user_id, session_id);
"""

JSON_COLUMNS = {"profile", "query", "results", "job", "payload", "scenarios", "common", "story", "data"}
USER_TABLES = ("documents", "sessions", "applications", "replies", "events", "payments", "simulations",
               "push_subs", "wa_messages", "gmail_accounts", "oauth_states", "preferences", "signals")


def new_id() -> str:
    return uuid.uuid4().hex


class Database:
    def __init__(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        self._conn.row_factory = sqlite3.Row
        self._lock = threading.RLock()
        self._conn.execute("PRAGMA journal_mode=WAL")
        self._conn.executescript(SCHEMA)

    def close(self) -> None:
        self._conn.close()

    @staticmethod
    def _decode(row: sqlite3.Row) -> dict[str, Any]:
        return {k: json.loads(row[k]) if k in JSON_COLUMNS and row[k] is not None else row[k] for k in row.keys()}

    @staticmethod
    def encode(column: str, value: Any) -> Any:
        return json.dumps(value, ensure_ascii=False) if column in JSON_COLUMNS and value is not None else value

    def execute(self, sql: str, *args: Any) -> int:
        with self._lock:
            return self._conn.execute(sql, args).rowcount

    def all(self, sql: str, *args: Any) -> list[dict[str, Any]]:
        with self._lock:
            return [self._decode(r) for r in self._conn.execute(sql, args).fetchall()]

    def one(self, sql: str, *args: Any) -> dict[str, Any] | None:
        rows = self.all(sql, *args)
        return rows[0] if rows else None

    def insert(self, table: str, ignore: bool = False, **values: Any) -> int:
        """Nama tabel dan kolom selalu berasal dari kode, bukan masukan pengguna."""
        values.setdefault("created", time.time()) if table not in ("push_subs", "gmail_accounts") else None
        columns = ", ".join(values)
        marks = ", ".join("?" * len(values))
        verb = "INSERT OR IGNORE" if ignore else "INSERT"
        with self._lock:
            cur = self._conn.execute(
                f"{verb} INTO {table}({columns}) VALUES({marks})",
                [self.encode(k, v) for k, v in values.items()])
            return cur.lastrowid if not ignore else cur.rowcount

    def update(self, table: str, row_id: str, **values: Any) -> int:
        sets = ", ".join(f"{k}=?" for k in values)
        with self._lock:
            return self._conn.execute(
                f"UPDATE {table} SET {sets} WHERE id=?",
                [*[self.encode(k, v) for k, v in values.items()], row_id]).rowcount

    def delete_user(self, user_id: str) -> None:
        with self._lock:
            self._conn.execute("BEGIN")
            try:
                for table in USER_TABLES:
                    self._conn.execute(f"DELETE FROM {table} WHERE user_id=?", (user_id,))
                self._conn.execute("DELETE FROM users WHERE id=?", (user_id,))
                self._conn.execute("COMMIT")
            except Exception:
                self._conn.execute("ROLLBACK")
                raise

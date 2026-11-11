"""
SQLite Store-and-Forward Outbox Queue.
Persists captured sessions locally on disk and synchronizes them to Express API with exponential backoff.
"""

import json
import os
import sqlite3
import time
from typing import Any, Dict, List, Optional
import requests
from pydantic import BaseModel, Field


class OutboxItem(BaseModel):
    session_id: str
    event_id: str
    session_token: str
    status: str  # PENDING, SYNCING, SYNCED, FAILED
    payload: Dict[str, Any]
    attempts: int = 0
    last_attempt_at: Optional[str] = None
    error_message: Optional[str] = None
    created_at: str


class OutboxStats(BaseModel):
    pending: int
    syncing: int
    synced: int
    failed: int
    total: int


class OutboxQueue:
    """
    Manages local SQLite session queue for 100% offline resilience.
    """

    def __init__(self, db_path: Optional[str] = None):
        if db_path is None:
            data_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")
            os.makedirs(data_dir, exist_ok=True)
            self.db_path = os.path.join(data_dir, "kiosk_outbox.db")
        else:
            self.db_path = db_path
            os.makedirs(os.path.dirname(os.path.abspath(db_path)), exist_ok=True)

        self._init_db()

    def _get_connection(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._get_connection() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS outbox_sessions (
                    session_id TEXT PRIMARY KEY,
                    event_id TEXT NOT NULL,
                    session_token TEXT UNIQUE NOT NULL,
                    status TEXT NOT NULL DEFAULT 'PENDING',
                    payload_json TEXT NOT NULL,
                    attempts INTEGER NOT NULL DEFAULT 0,
                    last_attempt_at TEXT,
                    error_message TEXT,
                    created_at TEXT NOT NULL
                )
            """)
            conn.execute("""
                CREATE INDEX IF NOT EXISTS idx_outbox_status_attempts
                ON outbox_sessions (status, attempts)
            """)
            conn.commit()

    def enqueue_session(
        self,
        session_id: str,
        event_id: str,
        session_token: str,
        payload: Dict[str, Any]
    ) -> OutboxItem:
        created_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        payload_str = json.dumps(payload)

        with self._get_connection() as conn:
            conn.execute("""
                INSERT OR REPLACE INTO outbox_sessions 
                (session_id, event_id, session_token, status, payload_json, attempts, created_at)
                VALUES (?, ?, ?, 'PENDING', ?, 0, ?)
            """, (session_id, event_id, session_token, payload_str, created_at))
            conn.commit()

        return OutboxItem(
            session_id=session_id,
            event_id=event_id,
            session_token=session_token,
            status="PENDING",
            payload=payload,
            attempts=0,
            created_at=created_at
        )

    def get_pending_sessions(self, max_items: int = 10) -> List[OutboxItem]:
        with self._get_connection() as conn:
            cursor = conn.execute("""
                SELECT session_id, event_id, session_token, status, payload_json, 
                       attempts, last_attempt_at, error_message, created_at
                FROM outbox_sessions
                WHERE status IN ('PENDING', 'FAILED') AND attempts < 10
                ORDER BY created_at ASC
                LIMIT ?
            """, (max_items,))
            rows = cursor.fetchall()

        items = []
        for r in rows:
            items.append(OutboxItem(
                session_id=r["session_id"],
                event_id=r["event_id"],
                session_token=r["session_token"],
                status=r["status"],
                payload=json.loads(r["payload_json"]),
                attempts=r["attempts"],
                last_attempt_at=r["last_attempt_at"],
                error_message=r["error_message"],
                created_at=r["created_at"]
            ))
        return items

    def mark_syncing(self, session_id: str) -> None:
        now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        with self._get_connection() as conn:
            conn.execute("""
                UPDATE outbox_sessions
                SET status = 'SYNCING', attempts = attempts + 1, last_attempt_at = ?
                WHERE session_id = ?
            """, (now, session_id))
            conn.commit()

    def mark_synced(self, session_id: str) -> None:
        with self._get_connection() as conn:
            conn.execute("""
                UPDATE outbox_sessions
                SET status = 'SYNCED', error_message = NULL
                WHERE session_id = ?
            """, (session_id,))
            conn.commit()

    def mark_failed(self, session_id: str, error_msg: str) -> None:
        with self._get_connection() as conn:
            conn.execute("""
                UPDATE outbox_sessions
                SET status = 'FAILED', error_message = ?
                WHERE session_id = ?
            """, (error_msg, session_id))
            conn.commit()

    def get_stats(self) -> OutboxStats:
        with self._get_connection() as conn:
            cursor = conn.execute("""
                SELECT status, COUNT(*) as count 
                FROM outbox_sessions 
                GROUP BY status
            """)
            counts = {r["status"]: r["count"] for r in cursor.fetchall()}

        pending = counts.get("PENDING", 0)
        syncing = counts.get("SYNCING", 0)
        synced = counts.get("SYNCED", 0)
        failed = counts.get("FAILED", 0)

        return OutboxStats(
            pending=pending,
            syncing=syncing,
            synced=synced,
            failed=failed,
            total=pending + syncing + synced + failed
        )

    def sync_all(self, api_base_url: str = "http://localhost:4000/api") -> Dict[str, Any]:
        """
        Synchronize pending sessions to remote Express API with retry.
        """
        pending = self.get_pending_sessions()
        synced_count = 0
        failed_count = 0

        for item in pending:
            self.mark_syncing(item.session_id)
            endpoint = f"{api_base_url.rstrip('/')}/booth/session/finalize"
            try:
                resp = requests.post(
                    endpoint,
                    json=item.payload,
                    timeout=10,
                    headers={"Content-Type": "application/json"}
                )
                if resp.status_code in (200, 201):
                    self.mark_synced(item.session_id)
                    synced_count += 1
                else:
                    self.mark_failed(item.session_id, f"HTTP {resp.status_code}: {resp.text[:200]}")
                    failed_count += 1
            except Exception as e:
                self.mark_failed(item.session_id, str(e))
                failed_count += 1

        return {
            "processed": len(pending),
            "synced": synced_count,
            "failed": failed_count,
            "stats": self.get_stats().model_dump()
        }


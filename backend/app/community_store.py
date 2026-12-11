"""SQLite store for Community Pollution Action reports and hotspot tracking."""

from __future__ import annotations

import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from .config import settings
from .schemas import CommunityReport, CommunityReportCreate

_SEED_REPORTS: list[tuple[str, str, str, str, str, float, float, str, int, str]] = [
    (
        "Bhopal",
        "MP Nagar Zone II — Near Bus Corridor",
        "traffic_idling",
        "high",
        "Heavy morning diesel bus and auto-rickshaw idling causing localized NO2 & PM2.5 buildup near coaching centers.",
        23.2332,
        77.4343,
        "Aarav Sharma",
        19,
        "verified",
    ),
    (
        "Bhopal",
        "Kolar Road — Open Plot",
        "waste_burning",
        "critical",
        "Recurring dry leaf and plastic packaging burning after 7:30 PM; smoke drifts into adjacent apartment blocks.",
        23.1765,
        77.4192,
        "Priya Verma",
        31,
        "action_scheduled",
    ),
    (
        "Bhopal",
        "Arera Colony E-4 Park",
        "clean_air_drive",
        "low",
        "Weekend neighborhood composting & zero-leaf-burning pledge drive; 42 households joined.",
        23.2145,
        77.4388,
        "Clean Bhopal Collective",
        27,
        "verified",
    ),
    (
        "Delhi",
        "Anand Vihar ISBT Perimeter",
        "traffic_idling",
        "critical",
        "Severe congestion and uncovered road dust resuspension during evening inversion hours.",
        28.6469,
        77.3160,
        "Rohan Gupta",
        48,
        "verified",
    ),
    (
        "Delhi",
        "Rohini Sector 11 Construction Site",
        "construction_dust",
        "high",
        "Sand and demolition debris unloaded without water sprinkling or green dust mesh barriers.",
        28.7325,
        77.1142,
        "Meera Nair",
        24,
        "reported",
    ),
    (
        "Lucknow",
        "Gomti Nagar Extension",
        "waste_burning",
        "high",
        "Nighttime roadside garbage burning reported near service lane.",
        26.8206,
        81.0124,
        "Kabir Verma",
        16,
        "verified",
    ),
]


class CommunityStore:
    """Thread-safe lightweight SQLite store for community pollution hotspots."""

    def __init__(self, db_path: Path | None = None) -> None:
        self.db_path = db_path or settings.db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS community_reports (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    city TEXT NOT NULL,
                    area_name TEXT NOT NULL,
                    category TEXT NOT NULL,
                    severity TEXT NOT NULL,
                    description TEXT NOT NULL,
                    lat REAL NOT NULL,
                    lon REAL NOT NULL,
                    reporter_name TEXT NOT NULL,
                    upvotes INTEGER NOT NULL DEFAULT 1,
                    status TEXT NOT NULL DEFAULT 'reported',
                    created_at TEXT NOT NULL
                )
                """
            )
            count = conn.execute("SELECT COUNT(*) FROM community_reports").fetchone()[0]
            if count == 0:
                now = datetime.now(timezone.utc).isoformat()
                conn.executemany(
                    """
                    INSERT INTO community_reports
                    (city, area_name, category, severity, description, lat, lon, reporter_name, upvotes, status, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    [(*row, now) for row in _SEED_REPORTS],
                )
            conn.commit()

    def list_reports(self, city: str | None = None) -> list[CommunityReport]:
        with self._connect() as conn:
            if city and city.lower() != "all":
                rows = conn.execute(
                    "SELECT * FROM community_reports WHERE LOWER(city) = LOWER(?) ORDER BY upvotes DESC, id DESC",
                    (city.strip(),),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM community_reports ORDER BY upvotes DESC, id DESC"
                ).fetchall()
        return [CommunityReport(**dict(r)) for r in rows]

    def create_report(self, payload: CommunityReportCreate) -> CommunityReport:
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO community_reports
                (city, area_name, category, severity, description, lat, lon, reporter_name, upvotes, status, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 'reported', ?)
                """,
                (
                    payload.city.strip().title(),
                    payload.area_name.strip(),
                    payload.category,
                    payload.severity,
                    payload.description.strip(),
                    payload.lat,
                    payload.lon,
                    payload.reporter_name.strip() or "Community Member",
                    now,
                ),
            )
            report_id = cur.lastrowid
            row = conn.execute("SELECT * FROM community_reports WHERE id = ?", (report_id,)).fetchone()
            conn.commit()
        return CommunityReport(**dict(row))

    def upvote_report(self, report_id: int) -> CommunityReport | None:
        with self._connect() as conn:
            conn.execute("UPDATE community_reports SET upvotes = upvotes + 1 WHERE id = ?", (report_id,))
            conn.execute(
                "UPDATE community_reports SET status = 'verified' WHERE id = ? AND upvotes >= 5 AND status = 'reported'",
                (report_id,),
            )
            row = conn.execute("SELECT * FROM community_reports WHERE id = ?", (report_id,)).fetchone()
            conn.commit()
        return CommunityReport(**dict(row)) if row else None


community_store = CommunityStore()

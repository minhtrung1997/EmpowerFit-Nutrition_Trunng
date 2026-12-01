"""Persistence for the coach workspace: PostgreSQL on Heroku, SQLite for local development."""

import json
import sqlite3
from contextlib import closing, contextmanager
from datetime import date
from uuid import UUID

PROFILE_FIELDS = ("name", "age", "sex", "weight", "height", "activity", "goal", "notes")


class Store:
    def __init__(self, database_url: str, sqlite_path: str):
        self.database_url = database_url
        self.sqlite_path = sqlite_path

    @contextmanager
    def transaction(self):
        if self.database_url:
            import psycopg

            connection = psycopg.connect(self.database_url, sslmode="require", connect_timeout=5)
        else:
            connection = sqlite3.connect(self.sqlite_path, timeout=5)
        with closing(connection), connection:
            def execute(query, params=()):
                sql = query if self.database_url else query.replace("%s", "?")
                return connection.execute(sql, params)

            yield execute

    def initialize(self):
        with self.transaction() as execute:
            execute("""
                CREATE TABLE IF NOT EXISTS empowerfit_profiles (
                    id TEXT PRIMARY KEY, name TEXT NOT NULL, age INTEGER, sex TEXT,
                    weight DOUBLE PRECISION, height DOUBLE PRECISION, activity TEXT,
                    goal TEXT, notes TEXT
                )
            """)
            execute("""
                CREATE TABLE IF NOT EXISTS empowerfit_diary (
                    profile_id TEXT NOT NULL REFERENCES empowerfit_profiles(id),
                    entry_id TEXT NOT NULL, day TEXT NOT NULL, data TEXT NOT NULL,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (profile_id, entry_id)
                )
            """)
            execute("""
                CREATE INDEX IF NOT EXISTS empowerfit_diary_by_day
                ON empowerfit_diary (profile_id, day, created_at)
            """)

    def list_profiles(self, after: UUID | None, limit: int):
        with self.transaction() as execute:
            rows = execute("""
                SELECT id, name FROM empowerfit_profiles WHERE id > %s ORDER BY id LIMIT %s
            """, (str(after) if after else "", limit + 1)).fetchall()
        return {
            "profiles": [{"id": row[0], "name": row[1]} for row in rows[:limit]],
            "next_cursor": rows[limit - 1][0] if len(rows) > limit else None,
        }

    def get_profile(self, profile_id: UUID):
        with self.transaction() as execute:
            row = execute("""
                SELECT name, age, sex, weight, height, activity, goal, notes
                FROM empowerfit_profiles WHERE id = %s
            """, (str(profile_id),)).fetchone()
        if row is None:
            raise ValueError("Profile not found.")
        return {"id": str(profile_id), **dict(zip(PROFILE_FIELDS, row, strict=True))}

    def save_profile(self, profile_id: UUID, fields: dict):
        # Field names come from the validated profile model and this fixed column list.
        columns = [field for field in PROFILE_FIELDS if field in fields]
        names = ", ".join(columns)
        placeholders = ", ".join("%s" for _ in columns)
        updates = ", ".join(f"{field} = excluded.{field}" for field in columns)
        with self.transaction() as execute:
            row = execute(f"""
                INSERT INTO empowerfit_profiles (id, {names}) VALUES (%s, {placeholders})
                ON CONFLICT (id) DO UPDATE SET {updates}
                RETURNING name, age, sex, weight, height, activity, goal, notes
            """, (str(profile_id), *(fields[field] for field in columns))).fetchone()
        return {"id": str(profile_id), **dict(zip(PROFILE_FIELDS, row, strict=True))}

    def append_entry(self, profile_id: UUID, day: date, entry_id: UUID, entry: dict):
        payload = json.dumps(entry, ensure_ascii=False, sort_keys=True)
        with self.transaction() as execute:
            if not execute("SELECT 1 FROM empowerfit_profiles WHERE id = %s", (str(profile_id),)).fetchone():
                raise ValueError("Profile not found.")
            inserted = execute("""
                INSERT INTO empowerfit_diary (profile_id, entry_id, day, data)
                VALUES (%s, %s, %s, %s) ON CONFLICT (profile_id, entry_id) DO NOTHING
                RETURNING entry_id
            """, (str(profile_id), str(entry_id), day.isoformat(), payload)).fetchone()
            if not inserted:
                existing = execute("""
                    SELECT day, data FROM empowerfit_diary WHERE profile_id = %s AND entry_id = %s
                """, (str(profile_id), str(entry_id))).fetchone()
                if existing != (day.isoformat(), payload):
                    raise ValueError("That entry_id belongs to a different diary entry.")
        return {"entry_id": str(entry_id), "created": inserted is not None, "day": day.isoformat(), **entry}

    def get_diary(self, profile_id: UUID, day: date):
        profile = self.get_profile(profile_id)
        with self.transaction() as execute:
            rows = execute("""
                SELECT entry_id, data FROM empowerfit_diary WHERE profile_id = %s AND day = %s
                ORDER BY created_at, entry_id
            """, (str(profile_id), day.isoformat())).fetchall()
        return {"profile": profile, "day": day.isoformat(), "entries": [
            {"entry_id": entry_id, **json.loads(data)} for entry_id, data in rows
        ]}

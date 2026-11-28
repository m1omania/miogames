"""Copy a frozen SQLite database into an empty PostgreSQL database.

Run with all application writers stopped. DATABASE_URL supplies the destination;
credentials must not be passed as command-line arguments. Keep the SQLite backup
and the media PVC after a successful cutover.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import sys
from datetime import datetime, timezone

from sqlalchemy import create_engine, func, inspect, select, text
from sqlalchemy.engine import URL, Engine, make_url

import app.models  # noqa: F401
from app.database import Base


def _json_value(value):
    if isinstance(value, datetime):
        return value.replace(tzinfo=value.tzinfo or timezone.utc).astimezone(timezone.utc).isoformat()
    if isinstance(value, bytes):
        return value.hex()
    raise TypeError(type(value).__name__)


def _digest(connection, table):
    digest = hashlib.sha256()
    count = 0
    for row in connection.execute(select(table).order_by(*table.primary_key.columns)).mappings():
        digest.update(json.dumps(dict(row), default=_json_value, sort_keys=True,
                                 separators=(",", ":"), ensure_ascii=False).encode())
        digest.update(b"\n")
        count += 1
    return count, digest.hexdigest()


def migrate(source: Engine, target: Engine) -> dict:
    if source.dialect.name != "sqlite" or target.dialect.name != "postgresql":
        raise ValueError("Migration requires SQLite source and PostgreSQL destination")
    source_tables = set(inspect(source).get_table_names()) - {"sqlite_sequence"}
    unknown = source_tables - set(Base.metadata.tables)
    if unknown:
        raise ValueError("Unmapped SQLite tables: " + ", ".join(sorted(unknown)))
    report = {}
    with source.connect() as src, target.begin() as dst:
        dst.execute(text("SET LOCAL timezone TO 'UTC'"))
        Base.metadata.create_all(dst)
        for table in Base.metadata.sorted_tables:
            if dst.scalar(select(func.count()).select_from(table)):
                raise ValueError("Destination must be empty: " + table.name)
        for table in Base.metadata.sorted_tables:
            if table.name not in source_tables:
                continue
            source_columns = {c["name"] for c in inspect(src).get_columns(table.name)}
            if source_columns != set(table.columns.keys()):
                raise ValueError("SQLite/model column mismatch: " + table.name)
            rows = src.execute(select(table).order_by(*table.primary_key.columns)).mappings()
            while batch := rows.fetchmany(500):
                dst.execute(table.insert(), [dict(row) for row in batch])
            source_count, source_hash = _digest(src, table)
            target_count, target_hash = _digest(dst, table)
            if (source_count, source_hash) != (target_count, target_hash):
                raise ValueError("Row verification failed: " + table.name)
            report[table.name] = {"rows": target_count, "sha256": target_hash}
            for column in table.primary_key.columns:
                sequence = dst.scalar(text("SELECT pg_get_serial_sequence(:table, :column)"),
                                      {"table": table.name, "column": column.name})
                if sequence:
                    maximum = dst.scalar(select(func.max(column)))
                    dst.execute(text("SELECT setval(CAST(:sequence AS regclass), :value, :called)"),
                                {"sequence": sequence, "value": maximum or 1,
                                 "called": maximum is not None})
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sqlite", required=True, type=Path)
    parser.add_argument("--backup", required=True, type=Path)
    args = parser.parse_args()
    url = make_url(os.environ["DATABASE_URL"])
    if url.get_backend_name() != "postgresql":
        raise ValueError("DATABASE_URL must point to PostgreSQL")
    if args.backup.exists():
        raise ValueError("Refusing to overwrite the SQLite backup")
    args.backup.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with sqlite3.connect(args.sqlite.resolve().as_uri() + "?mode=ro", uri=True) as src:
        with sqlite3.connect(args.backup) as backup:
            os.chmod(args.backup, 0o600)
            src.backup(backup)
            if backup.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise ValueError("SQLite backup integrity check failed")
            if backup.execute("PRAGMA foreign_key_check").fetchone() is not None:
                raise ValueError("SQLite backup contains a foreign key violation")
    source = create_engine(URL.create("sqlite", database=str(args.backup)), hide_parameters=True)
    target = create_engine(url, hide_parameters=True)
    try:
        report = migrate(source, target)
        print(json.dumps({"backup": str(args.backup), "tables": report}, sort_keys=True))
    finally:
        source.dispose()
        target.dispose()


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # SQL driver exceptions can contain application rows or credentials.
        print(f"Migration failed ({type(error).__name__}); transaction rolled back.", file=sys.stderr)
        raise SystemExit(1) from None

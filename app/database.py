import sqlite3
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "demo.db"


def get_db():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def initialize_database():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = get_db()
    connection.executescript(
        """
        CREATE TABLE IF NOT EXISTS rules (
            id TEXT PRIMARY KEY,
            version TEXT NOT NULL,
            application_category TEXT NOT NULL,
            description TEXT NOT NULL,
            required INTEGER NOT NULL,
            accepted_document_types TEXT NOT NULL,
            validity_days INTEGER,
            field_requirements TEXT NOT NULL,
            illustrative INTEGER NOT NULL DEFAULT 1
        );
        CREATE TABLE IF NOT EXISTS cases (
            id TEXT PRIMARY KEY,
            category TEXT NOT NULL,
            institution_name TEXT NOT NULL,
            submission_date TEXT NOT NULL,
            status TEXT NOT NULL,
            assigned_reviewer TEXT NOT NULL,
            rule_version TEXT NOT NULL,
            synthetic INTEGER NOT NULL DEFAULT 1
        );
        CREATE TABLE IF NOT EXISTS documents (
            id TEXT PRIMARY KEY,
            case_id TEXT NOT NULL,
            filename TEXT NOT NULL,
            stored_name TEXT NOT NULL,
            mime_type TEXT NOT NULL,
            size_bytes INTEGER NOT NULL,
            sha256 TEXT NOT NULL,
            storage_path TEXT NOT NULL,
            uploaded_at TEXT NOT NULL,
            document_type TEXT,
            extracted_text TEXT,
            extraction_status TEXT NOT NULL DEFAULT 'manual_review',
            FOREIGN KEY(case_id) REFERENCES cases(id)
        );
        CREATE TABLE IF NOT EXISTS extracted_fields (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            document_id TEXT NOT NULL,
            field_name TEXT NOT NULL,
            raw_value TEXT,
            normalized_value TEXT,
            confidence REAL,
            page_number INTEGER,
            excerpt TEXT,
            FOREIGN KEY(document_id) REFERENCES documents(id)
        );
        CREATE TABLE IF NOT EXISTS findings (
            id TEXT PRIMARY KEY,
            case_id TEXT NOT NULL,
            document_id TEXT,
            rule_id TEXT NOT NULL,
            rule_version TEXT NOT NULL,
            status TEXT NOT NULL,
            reason TEXT NOT NULL,
            affected_field TEXT,
            severity TEXT NOT NULL,
            evidence TEXT,
            next_step TEXT NOT NULL,
            resolution_status TEXT NOT NULL DEFAULT 'open',
            resolution_note TEXT,
            resolved_by TEXT,
            FOREIGN KEY(case_id) REFERENCES cases(id)
        );
        CREATE TABLE IF NOT EXISTS anomalies (
            id TEXT PRIMARY KEY,
            case_id TEXT NOT NULL,
            document_id TEXT,
            signal TEXT NOT NULL,
            explanation TEXT NOT NULL,
            severity TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'open',
            FOREIGN KEY(case_id) REFERENCES cases(id)
        );
        CREATE TABLE IF NOT EXISTS verification_attempts (
            id TEXT PRIMARY KEY,
            case_id TEXT NOT NULL,
            document_id TEXT,
            provider TEXT NOT NULL,
            request_time TEXT NOT NULL,
            response_time TEXT,
            reference_id TEXT,
            status TEXT NOT NULL,
            returned_fields TEXT,
            FOREIGN KEY(case_id) REFERENCES cases(id)
        );
        CREATE TABLE IF NOT EXISTS audit_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            case_id TEXT,
            actor TEXT NOT NULL,
            action TEXT NOT NULL,
            finding_id TEXT,
            rule_version TEXT,
            references_value TEXT,
            timestamp TEXT NOT NULL
        );
        """
    )

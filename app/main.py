import json
import os
import sqlite3
import uuid
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from .database import get_db, initialize_database
from .storage import store_upload

BASE_DIR = Path(__file__).resolve().parent
PRIVATE_STORAGE = BASE_DIR.parent / "private_uploads"
APP_TITLE = "Synthetic Application Assurance Workbench"

app = FastAPI(title=APP_TITLE)
app.mount("/static", StaticFiles(directory=BASE_DIR / "static"), name="static")


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def require_role(role: str, x_demo_role: Optional[str]):
    normalized = (x_demo_role or "reviewer").lower()
    if normalized not in {"reviewer", "administrator"}:
        raise HTTPException(status_code=403, detail="Unknown demo role")
    if role == "administrator" and normalized != "administrator":
        raise HTTPException(status_code=403, detail="Administrator role required")
    return normalized


def seed_database():
    connection = get_db()
    if connection.execute("SELECT COUNT(*) FROM cases").fetchone()[0]:
        connection.close()
        return
    rules = [
        ("REG-26261-01", "1.0-synth", "Institutional Application",
         "Institution identity record is present.", 1, '["identity_certificate","institution_registration"]', None,
         '{"institution_name":"required","registration_number":"required"}'),
        ("REG-26261-02", "1.0-synth", "Institutional Application",
         "Authority approval certificate is present and not expired.", 1, '["authority_certificate"]', 365,
         '{"issue_date":"required","expiry_date":"required","certificate_number":"required"}'),
        ("REG-26261-03", "1.0-synth", "Infrastructure Review",
         "Infrastructure evidence package includes a floor plan and certificate.", 1,
         '["floor_plan","infrastructure_certificate"]', None,
         '{"site_address":"required"}'),
    ]
    connection.executemany(
        "INSERT OR REPLACE INTO rules VALUES (?,?,?,?,?,?,?,?,?)",
        [(r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], 1) for r in rules],
    )
    cases = [
        ("CASE-SYN-001", "Institutional Application", "Synthetic Horizon Institute",
         "2026-10-08", "Manual review", "Aarav Reviewer", "1.0-synth"),
        ("CASE-SYN-002", "Infrastructure Review", "Synthetic Green Valley Academy",
         "2026-11-12", "Evidence requested", "Mira Reviewer", "1.0-synth"),
        ("CASE-SYN-003", "Institutional Application", "Synthetic Northstar College",
         "2026-12-02", "Validated", "Aarav Reviewer", "1.0-synth"),
    ]
    connection.executemany(
        "INSERT OR REPLACE INTO cases "
        "(id,category,institution_name,submission_date,status,assigned_reviewer,rule_version,synthetic) "
        "VALUES (?,?,?,?,?,?,?,1)",
        cases,
    )

    def add_document(doc_id, case_id, filename, stored_name, mime, size, sha, type_, text, status):
        connection.execute(
            "INSERT OR REPLACE INTO documents "
            "(id,case_id,filename,stored_name,mime_type,size_bytes,sha256,storage_path,"
            "uploaded_at,document_type,extracted_text,extraction_status) "
            "VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
            (doc_id, case_id, filename, stored_name, mime, size, sha,
             str(PRIVATE_STORAGE / stored_name), now_iso(), type_, text, status),
        )

    add_document("DOC-SYN-101", "CASE-SYN-001", "identity_certificate.pdf", "synthetic_identity_101.pdf",
                 "application/pdf", 48200, "a"*64, "institution_registration",
                 "SYNTHETIC DOCUMENT\nInstitution: Synthetic Horizon Institute\nRegistration: SYN-REG-2048",
                 "extracted")
    add_document("DOC-SYN-102", "CASE-SYN-001", "authority_approval.pdf", "synthetic_authority_102.pdf",
                 "application/pdf", 67400, "b"*64, "authority_certificate",
                 "SYNTHETIC DOCUMENT\nCertificate: SYN-CERT-778\nExpiry: 2025-09-30",
                 "extracted")
    add_document("DOC-SYN-103", "CASE-SYN-002", "floor_plan.png", "synthetic_floor_103.png",
                 "image/png", 91000, "c"*64, "floor_plan",
                 "SYNTHETIC IMAGE — no OCR text available", "manual_review")
    add_document("DOC-SYN-104", "CASE-SYN-003", "identity_certificate.pdf", "synthetic_identity_104.pdf",
                 "application/pdf", 41000, "d"*64, "authority_certificate",
                 "SYNTHETIC DOCUMENT\nInstitution: Synthetic Northstar College\nRegistration: SYN-REG-3011",
                 "extracted")

    connection.execute(
        "INSERT OR REPLACE INTO extracted_fields "
        "(document_id,field_name,raw_value,normalized_value,confidence,page_number,excerpt) "
        "VALUES (?,?,?,?,?,?,?)",
        ("DOC-SYN-101", "institution_name", "Synthetic Horizon Institute",
         "Synthetic Horizon Institute", 0.96, 1, "Institution: Synthetic Horizon Institute"),
    )
    connection.execute(
        "INSERT OR REPLACE INTO extracted_fields "
        "(document_id,field_name,raw_value,normalized_value,confidence,page_number,excerpt) "
        "VALUES (?,?,?,?,?,?,?)",
        ("DOC-SYN-102", "expiry_date", "2025-09-30", "2025-09-30", 0.91, 1, "Expiry: 2025-09-30"),
    )

    findings = [
        ("FIND-SYN-001", "CASE-SYN-001", "DOC-SYN-101", "REG-26261-01", "1.0-synth",
         "pass", "Synthetic institution identity record was found.", "institution_name",
         "low", "p.1: Institution: Synthetic Horizon Institute", "Record the reviewer action.", "open"),
        ("FIND-SYN-002", "CASE-SYN-001", "DOC-SYN-102", "REG-26261-02", "1.0-synth",
         "expired", "The illustrative certificate expiry date is before the synthetic submission date.",
         "expiry_date", "high", "p.1: Expiry: 2025-09-30", "Request a renewed synthetic certificate.", "open"),
        ("FIND-SYN-003", "CASE-SYN-001", None, "REG-26261-02", "1.0-synth",
         "verification_pending", "Demo authority verification has not yet returned.",
         "certificate_number", "medium", "No authority response is stored.", "Run the synthetic provider check.", "open"),
        ("FIND-SYN-004", "CASE-SYN-002", "DOC-SYN-103", "REG-26261-03", "1.0-synth",
         "manual_review_required", "OCR text is unavailable for the uploaded synthetic floor plan.",
         "floor_plan", "high", "Uploaded image has no extracted text.", "Review the evidence or request a PDF export.", "open"),
        ("FIND-SYN-005", "CASE-SYN-003", "DOC-SYN-104", "REG-26261-01", "1.0-synth",
         "pass", "Illustrative identity and institution fields agree.", "institution_name",
         "low", "p.1: Synthetic Northstar College", "No action required.", "open"),
    ]
    connection.executemany(
        "INSERT OR REPLACE INTO findings "
        "(id,case_id,document_id,rule_id,rule_version,status,reason,affected_field,severity,evidence,next_step,resolution_status) "
        "VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        findings,
    )
    connection.execute(
        "INSERT OR REPLACE INTO anomalies "
        "(id,case_id,document_id,signal,explanation,severity,status) "
        "VALUES (?,?,?,?,?,?,?)",
        ("ANOM-SYN-001", "CASE-SYN-001", None,
         "Duplicate hash indicator",
         "Synthetic duplicate check found no second upload; this seed case reserves the duplicate signal for a live upload.",
         "low", "open"),
    )
    connection.execute(
        "INSERT OR REPLACE INTO verification_attempts "
        "(id,case_id,document_id,provider,request_time,response_time,reference_id,status,returned_fields) "
        "VALUES (?,?,?,?,?,?,?,?,?)",
        ("VERIFY-SYN-001", "CASE-SYN-001", "DOC-SYN-102",
         "Mock Synthetic Authority Provider", now_iso(), None, "SYN-REF-PENDING",
         "pending", '{"authority":"Synthetic Demo Authority","response":"No live response"}'),
    )
    connection.execute(
        "INSERT OR REPLACE INTO audit_events "
        "(case_id,actor,action,finding_id,rule_version,references_value,timestamp) "
        "VALUES (?,?,?,?,?,?,?)",
        ("CASE-SYN-001", "system", "Seeded synthetic demonstration case",
         None, "1.0-synth", "Seeded illustrative records only", now_iso()),
    )
    connection.commit()
    connection.close()


initialize_database()
seed_database()


@app.get("/", response_class=HTMLResponse)
def root():
    return FileResponse(BASE_DIR / "static" / "index.html")


@app.get("/api/cases")
def list_cases(status: str = "", category: str = "", reviewer: str = "", date: str = ""):
    connection = get_db()
    query = """
        SELECT c.*,
          (SELECT COUNT(*) FROM findings f WHERE f.case_id=c.id) AS finding_count,
          (SELECT COUNT(*) FROM findings f WHERE f.case_id=c.id AND f.status='missing') AS missing_count,
          (SELECT COUNT(*) FROM findings f WHERE f.case_id=c.id AND f.status='expired') AS expired_count,
          (SELECT COUNT(*) FROM findings f WHERE f.case_id=c.id AND f.status='mismatch') AS mismatch_count,
          (SELECT COUNT(*) FROM findings f WHERE f.case_id=c.id AND f.status='verification_pending') AS pending_count,
          (SELECT COUNT(*) FROM findings f WHERE f.case_id=c.id AND f.status='manual_review_required') AS manual_count
        FROM cases c WHERE 1=1
    """
    params = []
    if status:
        query += " AND c.status LIKE ?"
        params.append(f"%{status}%")
    if category:
        query += " AND c.category = ?"
        params.append(category)
    if reviewer:
        query += " AND c.assigned_reviewer = ?"
        params.append(reviewer)
    if date:
        query += " AND c.submission_date >= ?"
        params.append(date)
    query += " ORDER BY c.submission_date DESC"
    rows = [dict(row) for row in connection.execute(query, params).fetchall()]
    connection.close()
    return {"cases": rows}


@app.get("/api/cases/{case_id}")
def case_detail(case_id: str):
    connection = get_db()
    case = connection.execute("SELECT * FROM cases WHERE id=?", (case_id,)).fetchone()
    if not case:
        connection.close()
        raise HTTPException(status_code=404, detail="Case not found")
    documents = [dict(row) for row in connection.execute(
        "SELECT id,filename,mime_type,size_bytes,sha256,uploaded_at,document_type,"
        "extraction_status FROM documents WHERE case_id=?", (case_id,)
    ).fetchall()]
    findings = [dict(row) for row in connection.execute(
        "SELECT * FROM findings WHERE case_id=? ORDER BY severity DESC,id", (case_id,)
    ).fetchall()]
    anomalies = [dict(row) for row in connection.execute(
        "SELECT * FROM anomalies WHERE case_id=?", (case_id,)
    ).fetchall()]
    verification = [dict(row) for row in connection.execute(
        "SELECT * FROM verification_attempts WHERE case_id=?", (case_id,)
    ).fetchall()]
    audit = [dict(row) for row in connection.execute(
        "SELECT * FROM audit_events WHERE case_id=? ORDER BY id DESC", (case_id,)
    ).fetchall()]
    detail = {
        "case": dict(case),
        "documents": documents,
        "findings": findings,
        "anomalies": anomalies,
        "verification": verification,
        "audit": audit,
    }
    connection.close()
    return detail


@app.post("/api/cases")
def create_case(payload: dict, x_demo_role: Optional[str] = Header(default="reviewer")):
    require_role("reviewer", x_demo_role)
    case_id = f"CASE-SYN-{uuid.uuid4().hex[:6].upper()}"
    category = payload.get("category", "Institutional Application")
    institution = str(payload.get("institution_name", "Synthetic New Institution")).strip()[:160]
    reviewer = str(payload.get("assigned_reviewer", "Aarav Reviewer")).strip()[:120]
    if not institution:
        raise HTTPException(status_code=400, detail="Institution name is required")
    connection = get_db()
    connection.execute(
        "INSERT INTO cases "
        "(id,category,institution_name,submission_date,status,assigned_reviewer,rule_version,synthetic) "
        "VALUES (?,?,?,?,?,?,?,1)",
        (case_id, category, institution, date.today().isoformat(), "Intake", reviewer, "1.0-synth"),
    )
    connection.execute(
        "INSERT INTO audit_events "
        "(case_id,actor,action,finding_id,rule_version,references_value,timestamp) "
        "VALUES (?,?,?,?,?,?,?)",
        (case_id, x_demo_role, "Created synthetic case", None, "1.0-synth",
         "User-created synthetic record", now_iso()),
    )
    connection.commit()
    connection.close()
    return {"case_id": case_id}


@app.post("/api/cases/{case_id}/documents")
async def upload_document(
    case_id: str,
    file: UploadFile = File(...),
    x_demo_role: Optional[str] = Header(default="reviewer"),
):
    require_role("reviewer", x_demo_role)
    connection = get_db()
    if not connection.execute("SELECT 1 FROM cases WHERE id=?", (case_id,)).fetchone():
        connection.close()
        raise HTTPException(status_code=404, detail="Case not found")
    try:
        stored = store_upload(PRIVATE_STORAGE, file)
    finally:
        await file.close()
    doc_id = f"DOC-SYN-{uuid.uuid4().hex[:8].upper()}"
    duplicate = connection.execute(
        "SELECT id,filename FROM documents WHERE sha256=? AND case_id=?", (stored["sha256"], case_id)
    ).fetchone()
    connection.execute(
        "INSERT INTO documents "
        "(id,case_id,filename,stored_name,mime_type,size_bytes,sha256,storage_path,"
        "uploaded_at,document_type,extracted_text,extraction_status) "
        "VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        (doc_id, case_id, stored["filename"], stored["stored_name"], stored["mime"], stored["size"],
         stored["sha256"], stored["path"], now_iso(), "unclassified",
         "OCR not available locally; manual review required.", "manual_review"),
    )
    if duplicate:
        anomaly_id = f"ANOM-SYN-{uuid.uuid4().hex[:8].upper()}"
        connection.execute(
            "INSERT INTO anomalies "
            "(id,case_id,document_id,signal,explanation,severity,status) "
            "VALUES (?,?,?,?,?,?,?)",
            (anomaly_id, case_id, doc_id, "Duplicate file hash",
             f"The uploaded hash matches {duplicate['filename']} ({duplicate['id']}). "
             "This is an indicator requiring human review, not proof of tampering.",
             "high", "open"),
        )
    connection.execute(
        "INSERT INTO findings "
        "(id,case_id,document_id,rule_id,rule_version,status,reason,affected_field,severity,"
        "evidence,next_step,resolution_status) "
        "VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        (f"FIND-SYN-{uuid.uuid4().hex[:8].upper()}", case_id, doc_id,
         "REG-26261-01", "1.0-synth", "manual_review_required",
         "Uploaded file classification and extraction require local or human review.",
         "document", "medium", "Uploaded file metadata and private SHA-256 hash",
         "Open the document and classify it before assessment.", "open"),
    )
    connection.execute(
        "INSERT INTO audit_events "
        "(case_id,actor,action,finding_id,rule_version,references_value,timestamp) "
        "VALUES (?,?,?,?,?,?,?)",
        (case_id, x_demo_role, "Uploaded synthetic document", None, "1.0-synth",
         json.dumps({"document_id": doc_id, "sha256": stored["sha256"], "size": stored["size"]}),
         now_iso()),
    )
    connection.commit()
    connection.close()
    return {"document_id": doc_id, "filename": stored["filename"], "sha256": stored["sha256"]}


@app.get("/api/documents/{document_id}/download")
def download_document(document_id: str, x_demo_role: Optional[str] = Header(default="reviewer")):
    require_role("reviewer", x_demo_role)
    connection = get_db()
    document = connection.execute("SELECT * FROM documents WHERE id=?", (document_id,)).fetchone()
    connection.close()
    if not document:
        raise HTTPException(status_code=404, detail="Document not found")
    path = Path(document["storage_path"])
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Stored file unavailable")
    return FileResponse(path, filename=document["filename"])


@app.post("/api/findings/{finding_id}/action")
def finding_action(finding_id: str, payload: dict, x_demo_role: Optional[str] = Header(default="reviewer")):
    require_role("reviewer", x_demo_role)
    action = payload.get("action")
    note = str(payload.get("note", "")).strip()
    if action not in {"mark_reviewed", "request_evidence", "escalate"}:
        raise HTTPException(status_code=400, detail="Unsupported action")
    if len(note) < 3:
        raise HTTPException(status_code=400, detail="A reason or note is required")
    connection = get_db()
    finding = connection.execute("SELECT * FROM findings WHERE id=?", (finding_id,)).fetchone()
    if not finding:
        connection.close()
        raise HTTPException(status_code=404, detail="Finding not found")
    resolution_status = {
        "mark_reviewed": "reviewed",
        "request_evidence": "evidence_requested",
        "escalate": "escalated",
    }[action]
    connection.execute(
        "UPDATE findings SET resolution_status=?,resolution_note=?,resolved_by=? WHERE id=?",
        (resolution_status, note, x_demo_role, finding_id),
    )
    connection.execute(
        "INSERT INTO audit_events "
        "(case_id,actor,action,finding_id,rule_version,references_value,timestamp) "
        "VALUES (?,?,?,?,?,?,?)",
        (finding["case_id"], x_demo_role, action, finding_id, finding["rule_version"],
         json.dumps({"resolution_status": resolution_status, "note": note}), now_iso()),
    )
    connection.commit()
    connection.close()
    return {"finding_id": finding_id, "resolution_status": resolution_status}


@app.post("/api/cases/{case_id}/verify")
def mock_verify(case_id: str, payload: dict, x_demo_role: Optional[str] = Header(default="reviewer")):
    require_role("reviewer", x_demo_role)
    outcome = payload.get("outcome", "pending")
    if outcome not in {"verified", "mismatch", "expired", "pending", "unavailable", "manual_review"}:
        raise HTTPException(status_code=400, detail="Unsupported synthetic outcome")
    connection = get_db()
    if not connection.execute("SELECT 1 FROM cases WHERE id=?", (case_id,)).fetchone():
        connection.close()
        raise HTTPException(status_code=404, detail="Case not found")
    request_time = now_iso()
    verify_id = f"VERIFY-SYN-{uuid.uuid4().hex[:8].upper()}"
    reference_id = f"SYN-REF-{uuid.uuid4().hex[:8].upper()}"
    returned = json.dumps({
        "synthetic": True,
        "provider": "Mock Synthetic Authority Provider",
        "outcome": outcome,
        "message": "This response is fabricated demo data and is not an authority result.",
    })
    connection.execute(
        "INSERT INTO verification_attempts "
        "(id,case_id,document_id,provider,request_time,response_time,reference_id,status,returned_fields) "
        "VALUES (?,?,?,?,?,?,?,?,?)",
        (verify_id, case_id, None, "Mock Synthetic Authority Provider", request_time,
         now_iso(), reference_id, outcome, returned),
    )
    connection.execute(
        "INSERT INTO audit_events "
        "(case_id,actor,action,finding_id,rule_version,references_value,timestamp) "
        "VALUES (?,?,?,?,?,?,?)",
        (case_id, x_demo_role, "Ran mock verification", None, "1.0-synth",
         json.dumps({"provider": "Mock Synthetic Authority Provider", "reference_id": reference_id,
                     "status": outcome}), now_iso()),
    )
    connection.commit()
    connection.close()
    return {"id": verify_id, "reference_id": reference_id, "status": outcome, "synthetic": True}


@app.get("/api/rules")
def list_rules(x_demo_role: Optional[str] = Header(default="reviewer")):
    require_role("reviewer", x_demo_role)
    connection = get_db()
    rules = [dict(row) for row in connection.execute(
        "SELECT * FROM rules ORDER BY application_category,id"
    ).fetchall()]
    connection.close()
    return {"rules": rules, "notice": "Illustrative synthetic rules; not official or current AICTE policy"}

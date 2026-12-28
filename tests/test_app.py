from io import BytesIO

from fastapi.testclient import TestClient

from app.main import app


client = TestClient(app)
headers_reviewer = {"X-Demo-Role": "reviewer"}
headers_admin = {"X-Demo-Role": "administrator"}


def test_seeded_dashboard():
    response = client.get("/api/cases")
    assert response.status_code == 200
    cases = response.json()["cases"]
    assert any(case["id"] == "CASE-SYN-001" for case in cases)
    assert any(case["status"] == "Validated" for case in cases)


def test_case_detail_and_rule_version():
    response = client.get("/api/cases/CASE-SYN-001")
    assert response.status_code == 200
    data = response.json()
    assert data["case"]["rule_version"] == "1.0-synth"
    assert any(finding["status"] == "expired" for finding in data["findings"])


def test_reviewer_upload_duplicate_and_audit():
    first = client.post(
        "/api/cases/CASE-SYN-001/documents",
        headers=headers_reviewer,
        files={"file": ("synthetic.pdf", BytesIO(b"%PDF-1.4 synthetic"), "application/pdf")},
    )
    assert first.status_code == 200
    second = client.post(
        "/api/cases/CASE-SYN-001/documents",
        headers=headers_reviewer,
        files={"file": ("duplicate.pdf", BytesIO(b"%PDF-1.4 synthetic"), "application/pdf")},
    )
    assert second.status_code == 200
    detail = client.get("/api/cases/CASE-SYN-001").json()
    assert any(anomaly["signal"] == "Duplicate file hash" for anomaly in detail["anomalies"])


def test_upload_rejects_empty_and_disallowed_type():
    empty = client.post(
        "/api/cases/CASE-SYN-001/documents",
        headers=headers_reviewer,
        files={"file": ("empty.pdf", BytesIO(b""), "application/pdf")},
    )
    assert empty.status_code == 400
    disallowed = client.post(
        "/api/cases/CASE-SYN-001/documents",
        headers=headers_reviewer,
        files={"file": ("script.exe", BytesIO(b"MZ"), "application/octet-stream")},
    )
    assert disallowed.status_code == 400


def test_finding_action_requires_note():
    missing_note = client.post(
        "/api/findings/FIND-SYN-002/action",
        headers=headers_reviewer,
        json={"action": "mark_reviewed", "note": ""},
    )
    assert missing_note.status_code == 400
    action = client.post(
        "/api/findings/FIND-SYN-002/action",
        headers=headers_reviewer,
        json={"action": "mark_reviewed", "note": "Synthetic reviewer checked the displayed expiry date."},
    )
    assert action.status_code == 200
    assert action.json()["resolution_status"] == "reviewed"


def test_role_boundary_on_admin_only_is_hidden_from_reviewer():
    response = client.post(
        "/api/cases",
        headers={"X-Demo-Role": "viewer"},
        json={"institution_name": "Synthetic Unauthorized Institute"},
    )
    assert response.status_code == 403


def test_mock_verification_records_provider_status():
    response = client.post(
        "/api/cases/CASE-SYN-001/verify",
        headers=headers_reviewer,
        json={"outcome": "unavailable"},
    )
    assert response.status_code == 200
    assert response.json()["synthetic"] is True
    detail = client.get("/api/cases/CASE-SYN-001").json()
    assert any(v["status"] == "unavailable" for v in detail["verification"])

# SIH 26261 Synthetic Application Assurance Workbench

Demo-ready prototype for the SIH problem statement **“AI-Powered Application Validation, Document Authentication and Regulatory Compliance Verification.”** This application contains only synthetic records and illustrative rules. It is not an AICTE integration and must not be used for statutory decisions.

## Implemented prototype

- Synthetic case dashboard with category, status, reviewer, date, and finding filters.
- Seeded cases showing pass, expired, pending verification, manual-review, and clean outcomes.
- Case detail pages with findings, evidence references, rule versions, reviewer actions, and audit history.
- Private file uploads outside the public web root, with 10 MB limits and SHA-256 hashes.
- Duplicate-hash anomaly indicators.
- Versioned illustrative checklist data.
- Mock synthetic authority verification provider.
- Reviewer and demo-administrator role headers, server-side route checks, and append-only audit events.
- Local SQLite persistence with seed/reset behavior.

OCR, live authority verification, and real AICTE policy are intentionally unavailable. Uploaded PDFs/images can be stored and listed, but the demo does not claim OCR extraction. A future OCR provider can be added behind a modular adapter.

## Run locally

Requirements: Python 3.11+ on Windows.

```powershell
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload
```

Open `http://127.0.0.1:8000`.

The SQLite database is at `data/demo.db`. Uploaded files are in `private_uploads/`, outside static/public paths. Reset the demo by stopping the server and deleting `data/demo.db` and `private_uploads/`; restart to reseed.

## Deploy to Render

This repository includes a Render Blueprint in `render.yaml`.

1. In Render, choose **New → Blueprint** and connect `Assrar2007/sih-26261-ai-assurance-workbench`.
2. Select the `main` branch and leave the Blueprint path as `render.yaml`.
3. Review the `sih-26261-ai-assurance-workbench` web service and click **Apply**.
4. After deployment, open the service URL shown in Render.

The included configuration uses Render's free web-service plan. Its local SQLite database and uploaded files are ephemeral and can be lost when the service restarts or redeploys. This is suitable for a temporary synthetic demo, not durable or production storage; use persistent storage and a managed database for lasting deployments.

## Architecture

```text
Browser
  -> Static HTML/CSS/JavaScript
  -> FastAPI routes
       -> SQLite persistence
       -> private file storage + SHA-256
       -> deterministic rule/findings tables
       -> mock verification adapter
       -> append-only audit events
```

Business rules are stored in the `rules` table. The UI calls API routes and never bypasses server authorization. Private document downloads are protected and resolved through storage paths rather than public URLs.

## Security and privacy

- Synthetic and anonymized demo data only.
- Public routes expose no private file URLs.
- File extension, MIME type, size, empty-file, and safe-filename checks are enforced.
- Uploaded filenames and extracted content are treated as untrusted.
- The demo accepts `X-Demo-Role: reviewer` or `administrator`; mutations are checked server-side.
- Audit events are append-only in application behavior. The log is not cryptographically tamper-proof.
- Configure production secret handling and retention in deployment; this prototype does not contain credentials.

## Demo script (3–5 minutes)

1. Open the dashboard and explain that every case and person is synthetic.
2. Open `CASE-SYN-001`.
3. Point out the expired certificate finding and verification-pending finding.
4. Use Mark reviewed or Escalate with a required reason.
5. Run the mock authority provider and select a synthetic unavailable or mismatch outcome.
6. Open `CASE-SYN-002` to show infrastructure manual review.
7. Upload a PDF/image and show private storage metadata and duplicate detection if repeated.
8. Open the rule catalog and state that it is illustrative, not official policy.

## Testing

```powershell
python -m pytest -q
```

The tests cover seeded data, rule version selection, expired findings, duplicate hashes, upload rejection, required reviewer reasons, role checks, audit actions, and mock verification statuses.

## Synthetic evaluation

The seed set is not a benchmark for real-world performance. There are no labeled OCR examples currently shipped, so extraction precision/recall is not claimed. The deterministic seeded validation outcomes can be used as labeled synthetic examples for local rule checks. Anomaly precision/recall and OCR metrics must be reported only after separate labeled test fixtures are created and withheld from tuning.

## Limitations and future work

- OCR provider, searchable-PDF extraction, and bounding boxes are future integrations.
- No live AICTE or issuing-authority portal is connected.
- No final compliance or statutory approval automation.
- Human inspection remains required for infrastructure evidence.
- SQLite is appropriate for local demo use; PostgreSQL and object storage are migration targets.

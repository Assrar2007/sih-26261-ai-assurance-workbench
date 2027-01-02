# Application Validation Workbench

A review tool for AICTE scrutiny staff: upload an institution's application documents, run rule-based checks, and get findings that point to the exact page and line they came from.

Built for Smart India Hackathon, problem statement SIH26261: *AI-Powered Application Validation, Document Authentication and Regulatory Compliance Verification* (AICTE, Regulation Bureau).

**Live demo:** https://sih-26261-ai-assurance-workbench.onrender.com (free Render instance, so the first load can take about a minute while it wakes up)

> **Advisory only, synthetic data.** The workbench helps reviewers with preliminary checks. It has no approve or reject button, and final decisions stay with AICTE officials. Every institution, document and authority response here is invented and labelled `SYNTHETIC`. The ruleset is illustrative, not current AICTE policy.

## Why

Scrutiny of an approval application means cross-checking dozens of certificates against the form and against each other: registration numbers, entity names, expiry dates, photo quality. Doing that by hand is slow and the reasoning behind a flag is rarely written down. This prototype does the mechanical part and records why each flag was raised, so the reviewer can spend time on judgement.

## What you can do

- See all cases on the **Overview** page (counts, pipeline, outcome charts) and filter the **Case queue**, e.g. by open deficiencies.
- Open a case and work through six tabs: findings, documents, checklist, verification, audit, report.
- Check each finding's evidence: rule ID and version, file, page, excerpt, extraction confidence and a suggested next step.
- Correct a low-confidence field. The original extracted value stays visible next to your correction.
- Resolve, request evidence, escalate or acknowledge a finding, always with a reason. Resolving a high-severity failure needs the admin role.
- Follow the audit timeline for a case and run *Check hash chain* to confirm it hasn't been edited.
- Walk through five seeded scenarios (complete, missing + expired, cross-document mismatch, duplicate file, OCR and provider failures) using the guided demo, or read [docs/DEMO.md](docs/DEMO.md).

## How it works

- **Upload checks** (`app/documents.py`): size, extension, magic bytes, encryption and active-content markers. Bad files are rejected or sent to manual review, never silently passed.
- **Extraction** (`app/ocr.py`): fields are pulled from the PDF text layer using labels defined in the ruleset. Values below 0.75 confidence are never auto-checked. Image OCR uses Tesseract only if it is installed.
- **Checks** (`app/validation.py`): deterministic rules such as `document_present`, `format`, `not_expired`, `match_across`, `image_quality`. Anomaly indicators (duplicate hashes, reused reference numbers) are kept separate and worded as prompts, not accusations. There is no single risk score.
- **Rules** live in versioned JSON files (`rules/demo_ruleset_1.0.0.json`, `1.1.0`). Each case pins the version that was in effect when it was created.
- **Issuer verification** is mocked (`app/verification.py` reads `mock_data/issuer_registry.json`). There is no live AICTE or issuer integration.
- **Audit log** (`app/audit.py`): append-only SQLite table with a SHA-256 hash chain. It makes casual edits detectable, but it is not tamper-proof.

No LLM or external API is used. Nothing leaves the machine.

## Tech stack

Python 3.11+ · FastAPI · SQLite · pypdf · Pillow · vanilla JS frontend

## Run locally

With [uv](https://docs.astral.sh/uv/):

```bash
uv sync
SIHV_EVALUATION_DATE=2026-12-29 uv run python -m app.seed          # reset data/ and seed 5 synthetic cases
SIHV_EVALUATION_DATE=2026-12-29 uv run uvicorn app.main:app --port 8765
```

Then open http://localhost:8765. On PowerShell, set `$env:SIHV_EVALUATION_DATE="2026-12-29"` first. The fixed date keeps expiry results the same as in the demo script; leave it unset to evaluate against today.

Without uv: `pip install -r requirements.txt`, then `python -m app.seed` and `python -m uvicorn app.main:app`.

The app also seeds the demo cases on startup if the database is empty. Other settings: `SIHV_DEMO_MODE` (set to `0` to turn off demo identities and the mock verifier), `SIHV_AUTO_SEED`, `SIHV_DATA_DIR`, `SIHV_MAX_UPLOAD_BYTES`.

**Demo identities.** Pick one from the *Acting as* dropdown: viewer (read only), reviewer / reviewer2 (create cases, upload, run checks, correct fields, act on findings) or admin (also resolve high-severity failures, assign, delete, reset demo). These are fixed public tokens, not real authentication, but the permissions are enforced on the server in `app/auth.py`.

**Tests:**

```bash
uv run pytest -q
uv run ruff check .
uv run python -m scripts.evaluate    # extraction and flag metrics on the labelled synthetic cases
```

The evaluation scores are perfect on the seed data, which is expected: the synthetic PDFs use the same labels the extractor looks for. They say nothing about real scanned documents.

## Deploy

`render.yaml` is a Render Blueprint (New → Blueprint → pick this repo). The free plan has no persistent disk, so uploads and reviewer actions are lost on restart and the five cases are reseeded. Don't upload real documents to the hosted demo.

## Project layout

```
app/          FastAPI routes, case workflow, upload checks, extraction, rules, verification, audit
rules/        versioned demo rulesets (JSON)
mock_data/    mock issuer registry and hand labels for evaluation
static/       reviewer UI (HTML, JS, CSS)
scripts/      evaluate.py
tests/        pytest suite
docs/DEMO.md  four-minute demo script
```

## Status and limits

- Prototype. Extraction depends on PDF text layers; scanned documents need Tesseract, which hasn't been tested here.
- Rules, registry and labels are invented. Real rules would have to come from authorized AICTE staff.
- Demo-token access, a single SQLite file, no malware scanning, no multi-user hardening.
- Infrastructure photos are only checked for resolution and capture metadata. No vision model judges compliance.

## Author

Mohammed Assrarullah ([@Assrar2007](https://github.com/Assrar2007)), B.Tech AI & Data Science, BSA Crescent Institute, Chennai.

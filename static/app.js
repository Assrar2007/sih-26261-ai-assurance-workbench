// Reviewer UI. All data is rendered via textContent (never innerHTML) because document-derived
// text is untrusted.
"use strict";

const $ = (s) => document.querySelector(s);
let META = null;
let token = localStorage.getItem("sihv-token") || "demo-reviewer-token";

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "style") el.style.cssText = v; // CSSOM, allowed by the CSP (inline style attributes are not)
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

function toast(msg, isErr) {
  const t = $("#toast");
  t.textContent = msg;
  t.style.background = isErr ? "#b3261e" : "#1d2430";
  t.style.display = "block";
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.style.display = "none"), 4000);
}

async function api(path, opts = {}) {
  const headers = { "X-Demo-Token": token, ...(opts.headers || {}) };
  if (opts.json) {
    headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(opts.json);
  }
  const r = await fetch(path, { ...opts, headers });
  if (!r.ok) {
    let detail = r.statusText;
    try { detail = (await r.json()).detail; } catch (_) { /* not json */ }
    throw new Error(`${r.status}: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`);
  }
  return r.headers.get("content-type")?.includes("json") ? r.json() : r;
}

const pill = (outcome) => h("span", { class: `pill o-${outcome}` }, outcome.replace("_", " "));
const fmt = (ts) => (ts ? ts.replace("T", " ").replace("+00:00", " UTC") : "—");
const role = () => META.demo_users.find((u) => u.token === token)?.role || "viewer";

function render(...nodes) {
  const v = $("#view");
  v.replaceChildren(...nodes);
}

function askReason(title, fields) {
  // Modal dialog that returns {reason, ...extra} or null.
  return new Promise((resolve) => {
    const ta = h("textarea", { required: true, placeholder: "Reason (required, recorded in audit trail)" });
    const extra = (fields || []).map((f) => ({ ...f, el: f.el() }));
    const dlg = h("dialog", {},
      h("h3", {}, title),
      ...extra.map((f) => h("label", { class: "small" }, f.label, h("br"), f.el)),
      ta,
      h("div", { class: "actions" },
        h("button", { onclick: () => { dlg.close(); resolve(null); }, class: "ghost" }, "Cancel"),
        h("button", { onclick: () => {
          if (ta.value.trim().length < 5) { ta.focus(); return; }
          const out = { reason: ta.value.trim() };
          extra.forEach((f) => (out[f.key] = f.el.value));
          dlg.close(); resolve(out);
        } }, "Confirm")));
    document.body.append(dlg);
    dlg.addEventListener("close", () => dlg.remove());
    dlg.showModal();
  });
}

// ---------------- Dashboard ----------------
const filters = { q: "", status: "", deficient: "" };

async function dashboard() {
  render(h("div", { class: "state" }, "Loading cases…"));
  let cases;
  try { cases = await api("/api/cases"); } catch (e) {
    return render(h("div", { class: "card state err" }, `Could not load cases. ${e.message}`));
  }
  const statuses = [...new Set(cases.map((c) => c.status))].sort();
  const tbody = h("tbody");
  const draw = () => {
    const rows = cases.filter((c) =>
      (!filters.q || `${c.id} ${c.institution_label}`.toLowerCase().includes(filters.q.toLowerCase())) &&
      (!filters.status || c.status === filters.status) &&
      (!filters.deficient || (filters.deficient === "yes" ? c.open_deficiencies > 0 : c.open_deficiencies === 0)));
    tbody.replaceChildren(...(rows.length ? rows.map((c) => h("tr", { class: "click", onclick: () => (location.hash = `#/case/${c.id}`) },
      h("td", {}, h("strong", {}, c.id), h("br"), h("span", { class: "syn" }, "synthetic")),
      h("td", {}, META.categories[c.category] || c.category, h("div", { class: "muted small" }, `${c.ruleset_id} v${c.ruleset_version}`)),
      h("td", {}, c.institution_label),
      h("td", {}, c.submitted_at || "—"),
      h("td", {}, c.status.replaceAll("_", " ")),
      h("td", {}, c.reviewer || "unassigned"),
      h("td", { class: c.open_deficiencies ? "s-high" : "" }, String(c.open_deficiencies)),
      h("td", {}, c.anomaly_indicators ? h("span", { class: "pill o-indicator" }, `${c.anomaly_indicators} indicator(s)`) : "0"),
      h("td", { class: "small" }, Object.keys(c.verification).length
        ? Object.entries(c.verification).map(([k, n]) => h("div", {}, `${k.replaceAll("_", " ")}: ${n}`)) : h("span", { class: "muted" }, "not run")),
      h("td", { class: "small muted" }, c.last_activity ? `${c.last_activity.action.replaceAll("_", " ")} · ${c.last_activity.actor}` : "—"),
    )) : [h("tr", {}, h("td", { colspan: 10, class: "state" }, cases.length ? "No cases match these filters." : "No cases yet. Create one or reset the demo."))]));
  };
  const create = role() === "viewer" ? null : newCaseForm();
  render(
    h("div", { class: "card" },
      h("h2", {}, "Case queue"),
      h("div", { class: "filters" },
        h("input", { placeholder: "Search ID or institution", value: filters.q, oninput: (e) => { filters.q = e.target.value; draw(); } }),
        h("select", { onchange: (e) => { filters.status = e.target.value; draw(); } },
          h("option", { value: "" }, "All statuses"), ...statuses.map((s) => h("option", { value: s, selected: s === filters.status }, s.replaceAll("_", " ")))),
        h("select", { onchange: (e) => { filters.deficient = e.target.value; draw(); } },
          h("option", { value: "" }, "Any deficiencies"), h("option", { value: "yes" }, "Has open deficiencies"), h("option", { value: "no" }, "No open deficiencies")),
        role() === "admin" ? h("button", { class: "ghost", onclick: resetDemo }, "Reset demo data") : null),
      h("table", {}, h("thead", {}, h("tr", {}, ...["Case", "Category / ruleset", "Institution", "Submitted", "Status", "Reviewer", "Open deficiencies", "Anomaly indicators", "Verification", "Recent activity"].map((t) => h("th", {}, t)))), tbody)),
    create,
    h("div", { class: "card small muted" },
      h("strong", {}, "Implemented vs mocked. "),
      `Implemented: ${META.implemented.join(", ")}. Mocked: ${META.mocked.join(", ")}.`));
  draw();
}

function newCaseForm() {
  const cat = h("select", {}, ...Object.entries(META.categories).map(([k, v]) => h("option", { value: k }, v)));
  const ver = h("select", {}, h("option", { value: "" }, "Latest effective"), ...META.rulesets.map((r) => h("option", { value: r.version }, `v${r.version} (from ${r.effective_from})`)));
  const name = h("input", { placeholder: "Synthetic institution name", required: true });
  const reg = h("input", { placeholder: "TR-SYN-0000" });
  return h("div", { class: "card" }, h("h2", {}, "Create synthetic case"),
    h("form", { class: "inline", onsubmit: async (e) => {
      e.preventDefault();
      try {
        const r = await api("/api/cases", { method: "POST", json: { category: cat.value, ruleset_version: ver.value || null,
          institution_label: name.value, form: { institution_name: name.value, trust_reg_no: reg.value } } });
        location.hash = `#/case/${r.id}`;
      } catch (err) { toast(err.message, true); }
    } },
    h("label", {}, "Category", cat), h("label", {}, "Ruleset", ver), h("label", {}, "Institution (synthetic)", name),
    h("label", {}, "Trust reg. no (form)", reg), h("button", { type: "submit" }, "Create")),
    h("p", { class: "small muted" }, "Labels are automatically marked [SYNTHETIC]. Do not enter real personal or institutional data."));
}

async function resetDemo() {
  if (!confirm("Wipe all local demo data and reseed the 5 synthetic cases?")) return;
  try { await api("/api/admin/reset-demo", { method: "POST" }); toast("Demo data reset"); dashboard(); } catch (e) { toast(e.message, true); }
}

// ---------------- Case detail ----------------
let tab = "findings";

async function caseView(id) {
  render(h("div", { class: "state" }, "Loading case…"));
  let d;
  try { d = await api(`/api/cases/${encodeURIComponent(id)}`); } catch (e) {
    return render(h("div", { class: "card state err" }, `Could not load case: ${e.message}`), h("a", { href: "#/cases" }, "← back"));
  }
  const c = d.case;
  const act = (label, fn, opts = {}) => h("button", { class: opts.ghost ? "ghost" : "", disabled: role() === "viewer", onclick: async () => {
    try { await fn(); caseView(id); } catch (e) { toast(e.message, true); }
  } }, label);
  const open = d.findings.filter((f) => f.review_status === "open").length;
  const tabs = ["findings", "documents", "checklist", "verification", "audit", "report"];
  const body = { findings: findingsTab, documents: documentsTab, checklist: checklistTab, verification: verificationTab, audit: auditTab, report: reportTab }[tab](d, id);
  render(
    h("p", { class: "crumb" }, h("a", { href: "#/cases" }, "← Case queue")),
    h("div", { class: "card" },
      h("h2", {}, `${c.id} · ${c.institution_label} `, h("span", { class: "syn" }, "synthetic")),
      h("div", { class: "grid" },
        h("div", { class: "kv" },
          h("div", {}, "Category"), h("div", {}, META.categories[c.category] || c.category),
          h("div", {}, "Ruleset"), h("div", {}, `${d.ruleset.id} v${d.ruleset.version}`),
          h("div", {}, "Status"), h("div", {}, h("strong", {}, c.status.replaceAll("_", " "))),
          h("div", {}, "Reviewer"), h("div", {}, c.reviewer || "unassigned"),
          h("div", {}, "Submitted"), h("div", {}, c.submitted_at || "—")),
        h("div", { class: "kv" }, ...Object.entries(c.form).flatMap(([k, v]) => [h("div", {}, k.replaceAll("_", " ")), h("div", {}, v)])),
        h("div", {},
          h("div", { class: "actions" },
            act("Run checks", () => api(`/api/cases/${id}/run-checks`, { method: "POST" })),
            act("Run mock issuer verification", () => api(`/api/cases/${id}/verify`, { method: "POST" }), { ghost: true })),
          h("p", { class: "small muted" }, `${open} finding(s) awaiting review. Verification uses a SYNTHETIC mock registry; no real authority is contacted.`),
          role() === "viewer" ? h("p", { class: "small err" }, "Viewer role: read-only (enforced by the server).") : recordReviewForm(id)))),
    lifecycle(d),
    h("div", { class: "tabs" }, ...tabs.map((t) => h("button", { class: t === tab ? "on" : "", onclick: () => { tab = t; caseView(id); } }, t))),
    body);
}

function lifecycle(d) {
  const acts = new Set(d.audit.map((a) => a.action));
  const st = d.case.status;
  const reviewed = acts.has("review_recorded") || d.findings.some((f) => f.reviewed_by);
  const steps = [
    ["Case created", acts.has("case_created")],
    ["Documents received", d.documents.length > 0],
    ["Fields extracted", acts.has("fields_extracted")],
    ["Checks run", acts.has("checks_run")],
    ["Issuer verification", acts.has("verification_requested")],
    ["Human review", reviewed],
  ];
  const count = (fn) => d.findings.filter(fn).length;
  const chip = (n, label, cls) => h("div", { class: `chip ${cls}` }, h("b", {}, String(n)), label);
  return h("div", { class: "card lc" },
    h("ol", { class: "stepper" }, ...steps.map(([t, done], i) => h("li", { class: done ? "done" : (steps.slice(0, i).every((x) => x[1]) ? "cur" : "") }, h("span", {}, done ? "✓" : String(i + 1)), t))),
    h("div", { class: "chips" },
      chip(count((f) => f.outcome === "pass"), "passed", "c-pass"),
      chip(count((f) => f.outcome === "needs_review"), "need review", "c-review"),
      chip(count((f) => f.outcome === "fail"), "failed", "c-fail"),
      chip(count((f) => f.kind === "anomaly"), "anomaly indicators", "c-ind"),
      chip(count((f) => f.review_status === "open"), "awaiting reviewer action", "c-open"),
      h("span", { class: "status-tag" }, `Status: ${st.replaceAll("_", " ")}`)));
}

function recordReviewForm(id) {
  const sel = h("select", {},
    h("option", { value: "preliminary_review_complete" }, "Preliminary review complete (forward to officials)"),
    h("option", { value: "request_additional_evidence" }, "Request additional evidence"),
    h("option", { value: "escalate_for_manual_review" }, "Escalate for manual review"),
    h("option", { value: "recommend_inspection" }, "Recommend physical inspection"));
  return h("div", { class: "actions" }, sel, h("button", { onclick: async () => {
    const r = await askReason(`Record review: ${sel.selectedOptions[0].text}`);
    if (!r) return;
    try { await api(`/api/cases/${id}/review`, { method: "POST", json: { outcome: sel.value, note: r.reason } }); toast("Review recorded"); caseView(id); }
    catch (e) { toast(e.message, true); }
  } }, "Record review"),
  h("div", { class: "small muted" }, "There is intentionally no approve/reject: statutory decisions are made by AICTE officials."));
}

function evidence(ev) {
  return h("div", { class: "ev" }, ...ev.map((e) => h("div", {},
    e.document_id ? h("a", { href: "#", onclick: (x) => { x.preventDefault(); openDoc(e.document_id); } }, `${e.file || e.document_id}`) : null,
    e.case_id ? ` (in ${e.case_id})` : "",
    e.source ? `Application form → ${e.field}: ` : "",
    e.source ? h("code", {}, e.value ?? "—") : "",
    e.field && !e.source ? [" · ", e.field, ": ", h("code", {}, e.value ?? "—")] : "",
    e.page ? ` · page ${e.page}` : "",
    e.confidence !== undefined && e.confidence !== null ? ` · conf ${Number(e.confidence).toFixed(2)}` : "",
    e.bbox ? h("span", { class: "muted" }, ` · bbox≈[${e.bbox.join(", ")}]`) : "",
    e.excerpt ? h("div", { class: "muted" }, "Excerpt: “", e.excerpt, "”") : "",
    e.verification_id ? `Verification ${e.verification_id} · ${e.provider} · ref ${e.reference_id ?? "—"} · requested ${fmt(e.requested_at)} · responded ${fmt(e.responded_at)}${e.synthetic ? " · SYNTHETIC" : ""}` : "",
    e.sha256 && !e.field ? h("span", { class: "muted" }, ` · sha256 ${e.sha256}…`) : "")));
}

async function openDoc(docId) {
  try {
    const r = await api(`/api/documents/${docId}/file`);
    const url = URL.createObjectURL(await r.blob());
    window.open(url, "_blank", "noopener");
  } catch (e) { toast(e.message, true); }
}

function findingsTab(d, id) {
  const groups = [["compliance", "Regulatory checklist findings (deterministic rules)"], ["processing", "Document processing (routed to manual review)"],
    ["verification", "Issuing-authority verification (mock, synthetic)"], ["anomaly", "Anomaly indicators — for investigation only, not proof of forgery or misconduct"]];
  if (!d.findings.length) return h("div", { class: "card state" }, "No findings yet. Upload documents and click “Run checks”.");
  return h("div", {}, ...groups.map(([k, title]) => {
    const fs = d.findings.filter((f) => f.kind === k).sort((a, b) => (a.outcome === "pass") - (b.outcome === "pass"));
    return h("div", { class: "card" }, h("h3", {}, title, h("span", { class: "muted small" }, ` (${fs.length})`)),
      fs.length ? fs.map((f) => h("div", { class: `finding ${f.outcome}` },
        h("div", {}, pill(f.outcome), " ", h("span", { class: `s-${f.severity} small` }, `severity: ${f.severity}`), " · ",
          h("strong", {}, f.rule_id), h("span", { class: "muted small" }, ` v${f.rule_version} (ruleset v${f.ruleset_version}) · ${f.id}`)),
        h("div", {}, f.reason),
        h("div", { class: "small muted" }, `Affects: ${f.target || "case"} · Review status: ${f.review_status}`, f.reviewed_by ? ` by ${f.reviewed_by} — “${f.review_reason}”` : ""),
        f.evidence.length ? evidence(f.evidence) : h("div", { class: "ev muted" }, "No evidence available (document absent)."),
        h("div", { class: "small" }, h("strong", {}, "Next step: "), f.next_step),
        f.outcome !== "pass" && role() !== "viewer" ? h("div", { class: "actions" },
          ...[["resolve", "Resolve…"], ["request_evidence", "Request evidence…"], ["escalate", "Escalate…"], ["acknowledge", "Acknowledge…"]].map(([a, l]) =>
            h("button", { class: "sm ghost", onclick: async () => {
              const r = await askReason(`${l.replace("…", "")} ${f.id}`);
              if (!r) return;
              try { await api(`/api/findings/${f.id}/action`, { method: "POST", json: { action: a, reason: r.reason } }); toast("Recorded"); caseView(id); }
              catch (e) { toast(e.message, true); }
            } }, l))) : null))
        : h("div", { class: "muted small" }, "None."));
  }));
}

function documentsTab(d, id) {
  const type = h("select", {}, ...Object.entries(d.ruleset.document_types).map(([k, v]) => h("option", { value: k }, `${v.label} [${v.accepted_formats.join("/")}]`)));
  const file = h("input", { type: "file", accept: ".pdf,.png,.jpg,.jpeg" });
  const upload = role() === "viewer" ? null : h("form", { class: "inline", onsubmit: async (e) => {
    e.preventDefault();
    if (!file.files[0]) return toast("Choose a file", true);
    const fd = new FormData(); fd.append("doc_type", type.value); fd.append("file", file.files[0]);
    try {
      const r = await api(`/api/cases/${id}/documents`, { method: "POST", body: fd });
      toast(`Uploaded: ${r.status.processing_status}${r.status.processing_reason ? " – " + r.status.processing_reason : ""}`);
      caseView(id);
    } catch (err) { toast(err.message, true); }
  } }, h("label", {}, "Document type", type), h("label", {}, "File (PDF/PNG/JPG, max 10 MB)", file), h("button", { type: "submit" }, "Upload"));
  return h("div", {},
    h("div", { class: "card" }, h("h3", {}, "Upload synthetic document"), upload || h("p", { class: "muted" }, "Read-only role."),
      h("p", { class: "small muted" }, "Files are checked (extension, declared type, magic bytes, size, parseability), hashed with SHA-256 and stored outside the web root. Unreadable, encrypted or low-confidence documents are routed to manual review.")),
    ...(d.documents.length ? d.documents.map((doc) => h("div", { class: "card" },
      h("div", {}, h("strong", {}, doc.original_name), " ", h("span", { class: "syn" }, doc.doc_type), " ",
        pill(doc.processing_status === "accepted" ? "pass" : "needs_review"),
        h("span", { class: "muted small" }, ` ${doc.id} · ${doc.media_type} · ${doc.size} bytes · ${doc.pages ? doc.pages + " page(s)" : doc.width ? doc.width + "×" + doc.height : ""} · sha256 ${doc.sha256.slice(0, 16)}… · by ${doc.uploaded_by}`),
        " ", h("button", { class: "sm ghost", onclick: () => openDoc(doc.id) }, "Open")),
      doc.processing_reason ? h("div", { class: "err small" }, doc.processing_reason) : null,
      doc.signals.length ? h("div", { class: "small" }, ...doc.signals.map((s) => h("div", {}, h("span", { class: "pill o-indicator" }, s.code), " ", s.detail))) : null,
      doc.fields.length ? h("table", {}, h("thead", {}, h("tr", {}, ...["Field", "OCR value (original)", "Current value", "Confidence", "Page / excerpt", "Provider", ""].map((t) => h("th", {}, t)))),
        h("tbody", {}, ...doc.fields.map((f) => h("tr", {},
          h("td", {}, f.field), h("td", {}, h("code", {}, f.ocr_value ?? "— not found —")),
          h("td", {}, f.value ?? "—", f.corrected_by ? h("div", { class: "corrected" }, `corrected by ${f.corrected_by}: “${f.correction_reason}”`) : ""),
          h("td", { class: f.confidence < 0.75 ? "s-medium" : "" }, f.confidence?.toFixed(2)),
          h("td", { class: "small" }, f.page ? `p.${f.page} ` : "", f.excerpt ? h("span", { class: "muted" }, `“${f.excerpt}”`) : ""),
          h("td", { class: "small muted" }, f.provider),
          h("td", {}, role() === "viewer" ? "" : h("button", { class: "sm ghost", onclick: async () => {
            const r = await askReason(`Correct ${f.field}`, [{ key: "value", label: "Corrected value", el: () => h("input", { value: f.value ?? "" }) }]);
            if (!r) return;
            try { await api(`/api/fields/${f.id}/correct`, { method: "POST", json: { value: r.value, reason: r.reason } }); toast("Correction saved (original OCR value kept). Re-run checks."); caseView(id); }
            catch (e) { toast(e.message, true); }
          } }, "Correct…")))))) : h("p", { class: "small muted" }, doc.doc_type === "INFRA_PHOTO" ? "Photographs are not text-extracted; only observable quality indicators are checked." : "No extracted fields.")))
      : [h("div", { class: "card state" }, "No documents uploaded yet.")]));
}

function checklistTab(d) {
  return h("div", { class: "card" }, h("h3", {}, `${d.ruleset.id} v${d.ruleset.version} (effective ${d.ruleset.effective_from})`),
    h("p", { class: "err small" }, d.ruleset.source),
    h("table", {}, h("thead", {}, h("tr", {}, ...["Rule", "Description", "Required", "Accepted document types", "Checks", "Version"].map((t) => h("th", {}, t)))),
      h("tbody", {}, ...d.ruleset.rules.map((r) => h("tr", {}, h("td", {}, h("strong", {}, r.id)), h("td", {}, r.description), h("td", {}, r.required ? "required" : "optional"),
        h("td", {}, r.accepted_doc_types.join(", ") || "(all documents)"), h("td", { class: "small" }, r.checks.map((c) => h("div", {}, c.type, c.field ? ` · ${c.field}` : "", c.form_field ? ` ↔ form.${c.form_field}` : "", c.hint ? ` (${c.hint})` : ""))), h("td", {}, r.version))))));
}

function verificationTab(d) {
  return h("div", { class: "card" }, h("h3", {}, "Verification requests (mock issuer registry — SYNTHETIC outcomes)"),
    d.verifications.length ? h("table", {}, h("thead", {}, h("tr", {}, ...["ID", "Document", "Authority", "Reference", "Status", "Detail", "Requested", "Responded", "Provider"].map((t) => h("th", {}, t)))),
      h("tbody", {}, ...d.verifications.slice().reverse().map((v) => h("tr", {}, h("td", {}, v.id), h("td", {}, v.document_id), h("td", {}, v.authority), h("td", {}, v.reference_id ?? "—"),
        h("td", {}, pill(v.status === "verified" ? "pass" : ["mismatch", "expired"].includes(v.status) ? "fail" : "needs_review"), " ", v.status.replaceAll("_", " ")),
        h("td", { class: "small" }, v.detail), h("td", { class: "small" }, fmt(v.requested_at)), h("td", { class: "small" }, fmt(v.responded_at)), h("td", { class: "small muted" }, v.provider)))))
      : h("p", { class: "muted" }, "No verification run yet."));
}

function auditTab(d) {
  const verify = h("button", { class: "sm ghost", onclick: async () => {
    try { const r = await api("/api/audit/verify"); toast(r.ok ? `Hash chain intact over ${r.events} events` : `Chain broken at event ${r.broken_at_seq}`, !r.ok); } catch (e) { toast(e.message, true); }
  } }, "Check hash chain");
  return h("div", { class: "card" }, h("h3", {}, "Audit timeline (append-only table with hash chain; tamper-evident for row edits, not tamper-proof) "), verify,
    h("ul", { class: "timeline" }, ...d.audit.slice().reverse().map((a) => h("li", {},
      h("strong", {}, a.action.replaceAll("_", " ")), ` · ${a.actor} (${a.role}) · ${fmt(a.ts)}`, a.ruleset ? ` · rules ${a.ruleset}` : "", a.finding_id ? ` · finding ${a.finding_id}` : "",
      h("div", { class: "muted" }, Object.entries(a.details).map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : v}`).join(" · "))))));
}

function reportTab(d) {
  const c = d.case;
  return h("div", { class: "card" },
    h("h2", {}, `Preliminary validation report — ${c.id}`),
    h("p", { class: "err small" }, "SYNTHETIC DEMO. Advisory, evidence-linked output for authorized reviewers; not a regulatory decision."),
    h("div", { class: "kv" }, h("div", {}, "Institution"), h("div", {}, c.institution_label), h("div", {}, "Ruleset"), h("div", {}, `${d.ruleset.id} v${d.ruleset.version}`),
      h("div", {}, "Rule source"), h("div", {}, d.ruleset.source), h("div", {}, "Evaluation date"), h("div", {}, META.evaluation_date),
      h("div", {}, "Status"), h("div", {}, c.status)),
    h("h3", {}, "Summary (generated from stored findings by a deterministic template; no LLM)"),
    h("ul", {}, ...d.summary.text.map((t) => h("li", {}, t))),
    h("h3", {}, "Findings"),
    h("table", {}, h("thead", {}, h("tr", {}, ...["ID", "Kind", "Rule", "Outcome", "Severity", "Reason", "Review"].map((t) => h("th", {}, t)))),
      h("tbody", {}, ...d.findings.map((f) => h("tr", {}, h("td", { class: "small" }, f.id), h("td", {}, f.kind), h("td", {}, `${f.rule_id} v${f.rule_version}`), h("td", {}, f.outcome), h("td", {}, f.severity), h("td", { class: "small" }, f.reason), h("td", { class: "small" }, f.review_status))))),
    h("p", {}, h("button", { class: "ghost", onclick: () => window.print() }, "Print / save as PDF")));
}

// ---------------- Overview ----------------
const OUTCOMES = [
  { key: "pass", label: "Pass", cls: "c-pass", icon: "✓" },
  { key: "needs_review", label: "Needs review", cls: "c-review", icon: "!" },
  { key: "fail", label: "Fail", cls: "c-fail", icon: "✕" },
  { key: "indicator", label: "Anomaly indicator", cls: "c-ind", icon: "◆" },
];
const VSTATUS = [
  ["verified", "c-pass", "✓"], ["mismatch", "c-fail", "✕"], ["expired", "c-fail", "✕"],
  ["pending", "c-review", "…"], ["source_unavailable", "c-review", "!"], ["manual_review_required", "c-review", "!"],
];
const SCENARIOS = [
  ["CASE-SYN-001", "Complete application", "Every checklist rule passes with cited evidence; three mock verifications agree.", "findings"],
  ["CASE-SYN-002", "Missing + expired document", "Building plan absent; Fire NOC expired 2024-06-30. Try resolving as reviewer: the server refuses.", "findings"],
  ["CASE-SYN-003", "Cross-document mismatch", "Land deed names a different entity; trust reg. no differs from the form. Evidence cites both excerpts.", "findings"],
  ["CASE-SYN-004", "Duplicate document signal", "Land deed is byte-identical to one in CASE-SYN-001. Flagged as an indicator, not an accusation.", "findings"],
  ["CASE-SYN-005", "Provider & OCR edge cases", "Pending and unavailable authorities, a corrupt scan, a low-confidence field and a low-res photo.", "verification"],
];

function tooltip() {
  let t = $("#tip");
  if (!t) { t = h("div", { id: "tip", role: "tooltip" }); document.body.append(t); }
  return t;
}
function showTip(e, lines) {
  const t = tooltip();
  t.replaceChildren(...lines.map((l, i) => h("div", { class: i ? "" : "tip-h" }, l)));
  t.style.display = "block";
  const x = Math.min(e.clientX + 14, window.innerWidth - t.offsetWidth - 8);
  t.style.left = `${x}px`; t.style.top = `${e.clientY + 14}px`;
}
const hideTip = () => { const t = $("#tip"); if (t) t.style.display = "none"; };

function legend(items) {
  return h("div", { class: "legend" }, ...items.map((o) => h("span", {}, h("i", { class: `sw ${o.cls}` }), o.label)));
}

function caseOutcomeChart(rows) {
  const max = Math.max(1, ...rows.map((r) => OUTCOMES.reduce((a, o) => a + r[o.key], 0)));
  const chart = h("div", { class: "hbars" }, ...rows.map((r) => {
    const total = OUTCOMES.reduce((a, o) => a + r[o.key], 0);
    const segs = OUTCOMES.filter((o) => r[o.key]).map((o) => h("span", {
      class: `seg ${o.cls}`, style: `flex:${r[o.key]}`,
      onmousemove: (e) => showTip(e, [r.id, `${o.label}: ${r[o.key]} of ${total}`]), onmouseleave: hideTip,
    }));
    return h("a", { class: "hbar-row", href: `#/case/${r.id}` },
      h("span", { class: "hbar-label" }, r.id, h("small", {}, r.institution.replace(" [SYNTHETIC]", ""))),
      h("span", { class: "hbar-track" }, h("span", { class: "hbar-fill", style: `width:${(total / max) * 100}%` }, ...segs)),
      h("span", { class: "hbar-val" }, `${r.fail + r.needs_review} to act on`));
  }));
  const table = h("table", { class: "tview", hidden: true }, h("thead", {}, h("tr", {}, h("th", {}, "Case"), ...OUTCOMES.map((o) => h("th", {}, o.label)))),
    h("tbody", {}, ...rows.map((r) => h("tr", {}, h("td", {}, r.id), ...OUTCOMES.map((o) => h("td", {}, String(r[o.key])))))));
  const btn = h("button", { class: "sm ghost", onclick: () => { table.hidden = !table.hidden; chart.hidden = !chart.hidden; btn.textContent = table.hidden ? "Table view" : "Chart view"; } }, "Table view");
  return h("div", {}, h("div", { class: "chart-head" }, legend(OUTCOMES), btn), chart, table);
}

function verificationChart(v) {
  const max = Math.max(1, ...Object.values(v));
  const rows = VSTATUS.filter(([k]) => v[k]);
  if (!rows.length) return h("p", { class: "muted" }, "No verification has run yet.");
  return h("div", { class: "vbars" }, ...rows.map(([k, cls, icon]) => h("div", { class: "vrow",
    onmousemove: (e) => showTip(e, [k.replaceAll("_", " "), `${v[k]} document(s) · mock registry, synthetic`]), onmouseleave: hideTip },
    h("span", { class: "vlabel" }, h("b", { class: `ico ${cls}` }, icon), k.replaceAll("_", " ")),
    h("span", { class: "vtrack" }, h("span", { class: `vfill ${cls}`, style: `width:${(v[k] / max) * 100}%` })),
    h("span", { class: "vval" }, String(v[k])))));
}

async function overview() {
  render(h("div", { class: "state" }, "Loading overview…"));
  let s;
  try { s = await api("/api/stats"); } catch (e) { return render(h("div", { class: "card state err" }, `Could not load overview. ${e.message}`)); }
  const kpi = (n, label, sub, cls) => h("div", { class: `kpi ${cls || ""}` }, h("div", { class: "kpi-n" }, String(n)), h("div", { class: "kpi-l" }, label), sub ? h("div", { class: "kpi-s" }, sub) : null);
  const vtotal = Object.values(s.verification).reduce((a, b) => a + b, 0);
  const steps = [
    ["1", "Intake", `${s.documents} files`, "Size, type, magic bytes, parse, SHA-256"],
    ["2", "Extract", `${s.fields_extracted} fields`, "Text layer → candidate values + page evidence"],
    ["3", "Rules", `${s.rules_evaluated} results`, "Versioned deterministic checklist"],
    ["4", "Anomalies", `${s.anomaly_indicators} indicators`, "Duplicates, metadata — never proof"],
    ["5", "Verify", `${vtotal} requests`, "Mock issuing-authority adapter"],
    ["6", "Human review", `${s.open_for_review} open`, "Reasoned actions, audited"],
  ];
  render(
    h("section", { class: "hero" },
      h("div", {},
        h("div", { class: "eyebrow" }, "SIH26261 · AICTE Regulation Bureau · Smart Automation"),
        h("h2", {}, "Evidence-linked application validation for authorized reviewers"),
        h("p", {}, "Checks supporting documents against a versioned checklist, surfaces discrepancies with the exact page and excerpt behind them, and organises human review. It never approves or rejects — that remains with AICTE officials."),
        h("div", { class: "hero-cta" },
          h("a", { class: "btn", href: "#/case/CASE-SYN-003" }, "Start guided demo →"),
          h("a", { class: "btn ghost", href: "#/cases" }, "Open case queue"))),
      h("div", { class: "hero-badges" },
        ...[["Advisory only", "No automated approval or rejection"], ["Evidence-linked", "Every finding cites file, page, excerpt"], ["Synthetic data", "No real institutions or records"], ["Audited", "Append-only, hash-chained timeline"]]
          .map(([a, b]) => h("div", { class: "badge" }, h("strong", {}, a), h("span", {}, b))))),
    h("div", { class: "kpis" },
      kpi(s.cases, "Cases in queue", "all synthetic"),
      kpi(s.documents, "Documents processed", `${s.documents_manual_review} routed to manual review`),
      kpi(s.fields_extracted, "Fields extracted", `${s.fields_low_confidence} low-confidence · ${s.fields_corrected} corrected`),
      kpi(s.open_for_review, "Findings awaiting review", "need a reasoned reviewer action", "k-warn"),
      kpi(s.anomaly_indicators, "Anomaly indicators", "for investigation, not proof", "k-ind"),
      kpi(s.audit_events, "Audit events", "append-only, hash-chained")),
    h("div", { class: "card" }, h("h3", { class: "card-t" }, "Processing pipeline"),
      h("div", { class: "pipeline" }, ...steps.map(([n, t, c, d], i) => h("div", { class: `pstep ${i === 5 ? "human" : ""}` },
        h("div", { class: "pnum" }, n), h("div", { class: "pt" }, t), h("div", { class: "pc" }, c), h("div", { class: "pd" }, d)))),
      h("p", { class: "small muted" }, "Steps 1–5 are automated and advisory. Step 6 is where an authorized person decides what happens next.")),
    h("div", { class: "grid2" },
      h("div", { class: "card" }, h("h3", { class: "card-t" }, "Check outcomes by case"), h("p", { class: "small muted" }, "Latest run per case. Click a row to open it."), caseOutcomeChart(s.per_case)),
      h("div", { class: "card" }, h("h3", { class: "card-t" }, "Issuing-authority verification"), h("p", { class: "small muted" }, "Latest result per document from the SYNTHETIC mock registry; no real authority is contacted."), verificationChart(s.verification))),
    h("div", { class: "card" }, h("h3", { class: "card-t" }, "Guided demo — five scenarios"),
      h("div", { class: "scenarios" }, ...SCENARIOS.map(([id, t, d, tb], i) => h("a", { class: "scenario", href: `#/case/${id}`, onclick: () => { tab = tb; } },
        h("div", { class: "snum" }, String(i + 1)), h("div", { class: "st" }, t), h("div", { class: "sd" }, d), h("div", { class: "sid" }, `${id} →`))))),
    h("div", { class: "grid2" },
      h("div", { class: "card" }, h("h3", { class: "card-t" }, "Implemented in this prototype"), h("ul", { class: "ticks" }, ...[
        "Safe upload intake: type, magic bytes, size, parse, encryption & active-content checks",
        "PDF text-layer extraction with confidence, page, excerpt and position",
        "Versioned, configurable rules with visible source and version",
        "Completeness, format, expiry and cross-document consistency checks",
        "Duplicate-file and reused-reference indicators kept apart from compliance",
        "Server-side roles; reasons required; high-severity resolution needs admin",
        "Append-only audit with hash-chain verification"].map((t) => h("li", {}, t)))),
      h("div", { class: "card" }, h("h3", { class: "card-t" }, "Mocked or out of scope"), h("ul", { class: "crosses" }, ...[
        "Issuing-authority verification — deterministic mock registry, synthetic outcomes",
        "Login — fixed demo identities, not a real identity provider",
        "Image OCR — only when Tesseract is installed; otherwise manual review",
        "Ruleset — illustrative; real rules must come from authorized AICTE personnel",
        "No LLM is used; summaries are templated from stored findings",
        "No final approval or rejection — by design"].map((t) => h("li", {}, t))))));
}

// ---------------- Router ----------------
function setNav() {
  const r = location.hash.startsWith("#/case") ? "cases" : location.hash.replace("#/", "") || "overview";
  document.querySelectorAll("nav a").forEach((a) => a.classList.toggle("on", a.dataset.r === r));
}

async function route() {
  hideTip();
  setNav();
  window.scrollTo(0, 0);
  const m = location.hash.match(/^#\/case\/(.+)$/);
  if (m) caseView(decodeURIComponent(m[1]));
  else if (location.hash === "#/cases") dashboard();
  else overview();
}

async function boot() {
  try { META = await (await fetch("/api/meta")).json(); } catch (e) {
    return render(h("div", { class: "card state err" }, "API unreachable. Is the server running?"));
  }
  $("#evaldate").textContent = `Evaluation date ${META.evaluation_date}`;
  const sel = $("#user");
  META.demo_users.forEach((u) => sel.append(h("option", { value: u.token, selected: u.token === token }, `${u.name} · ${u.role}`)));
  sel.addEventListener("change", () => { token = sel.value; localStorage.setItem("sihv-token", token); route(); });
  window.addEventListener("hashchange", route);
  route();
}
boot();

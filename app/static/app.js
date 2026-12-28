const headers = () => ({ "X-Demo-Role": document.querySelector("#role").value });
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"
}[char]));

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { ...headers(), ...(options.headers || {}) },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({ detail: "Request failed" }));
    throw new Error(body.detail || "Request failed");
  }
  return response.json();
}

function toast(message) {
  const element = document.querySelector("#toast");
  element.textContent = message;
  element.hidden = false;
  setTimeout(() => element.hidden = true, 2600);
}

function openModal(title, body) {
  document.querySelector("#modal-title").textContent = title;
  document.querySelector("#modal-body").innerHTML = body;
  document.querySelector("#modal").hidden = false;
}

function closeModal() {
  document.querySelector("#modal").hidden = true;
}

async function loadCases() {
  const params = new URLSearchParams();
  const status = document.querySelector("#filter-status").value;
  const category = document.querySelector("#filter-category").value;
  const reviewer = document.querySelector("#filter-reviewer").value;
  const date = document.querySelector("#filter-date").value;
  if (status) params.set("status", status);
  if (category) params.set("category", category);
  if (reviewer) params.set("reviewer", reviewer);
  if (date) params.set("date", date);
  const data = await api(`/api/cases?${params}`);
  document.querySelector("#nav-case-count").textContent = data.cases.length;
  document.querySelector("#metric-total").textContent = data.cases.length;
  document.querySelector("#metric-findings").textContent = data.cases.reduce((sum, item) => sum + item.finding_count, 0);
  document.querySelector("#metric-pending").textContent = data.cases.reduce((sum, item) => sum + item.pending_count, 0);
  const attentionCases = data.cases.filter((item) => item.status !== "Validated").slice(0, 3);
  document.querySelector("#attention-list").innerHTML = attentionCases.map((item) => `
    <div class="attention-item" data-attention="${escapeHtml(item.id)}">
      <div class="attention-mark">!</div>
      <div><strong>${escapeHtml(item.institution_name)}</strong><small>${escapeHtml(item.id)} · ${escapeHtml(item.assigned_reviewer)}</small></div>
      <span class="mini-status">${escapeHtml(item.status)}</span>
    </div>
  `).join("");
  document.querySelectorAll("[data-attention]").forEach((item) => item.addEventListener("click", () => openCase(item.dataset.attention)));
  document.querySelector("#case-table").innerHTML = data.cases.map((item) => `
    <tr data-case="${escapeHtml(item.id)}">
      <td><span class="case-id">${escapeHtml(item.id)}</span></td>
      <td class="institution-cell"><strong>${escapeHtml(item.institution_name)}</strong><small>Institutional record · Synthetic</small></td>
      <td>${escapeHtml(item.category)}</td>
      <td>${escapeHtml(item.submission_date)}</td>
      <td>${escapeHtml(item.assigned_reviewer)}</td>
      <td><div class="count">
        <span>${item.finding_count}</span>
        <span class="bad">${item.expired_count + item.mismatch_count}</span>
        <span class="warn">${item.pending_count + item.manual_count}</span>
      </div></td>
      <td><span class="status ${item.status === "Validated" ? "validated" : item.status === "Evidence requested" ? "evidence" : ""}">
        ${escapeHtml(item.status)}
      </span></td>
    </tr>
  `).join("");
  document.querySelectorAll("tbody tr").forEach((row) => {
    row.addEventListener("click", () => openCase(row.dataset.case));
  });
}

async function openCase(caseId) {
  const data = await api(`/api/cases/${encodeURIComponent(caseId)}`);
  document.querySelector("#dashboard-view").hidden = true;
  document.querySelector("#rules-view").hidden = true;
  document.querySelector("#secondary-view").hidden = true;
  const detail = document.querySelector("#detail-view");
  detail.hidden = false;
  document.querySelector("#page-title").textContent = data.case.id;
  const findingHtml = data.findings.map((finding) => `
    <article class="finding">
      <div class="finding-head">
        <div><h3>${escapeHtml(finding.reason)}</h3><span class="pill ${escapeHtml(finding.status)}">${escapeHtml(finding.status.replaceAll("_"," "))}</span></div>
        <span class="pill">${escapeHtml(finding.severity)} severity</span>
      </div>
      <p><strong>Rule:</strong> ${escapeHtml(finding.rule_id)} · ${escapeHtml(finding.rule_version)}<br>
      <strong>Evidence:</strong> ${escapeHtml(finding.evidence || "Not available")}<br>
      <strong>Next step:</strong> ${escapeHtml(finding.next_step)}</p>
      ${finding.resolution_status !== "open" ? `<p><strong>Action:</strong> ${escapeHtml(finding.resolution_status)} — ${escapeHtml(finding.resolution_note || "")}</p>` : ""}
      ${finding.resolution_status === "open" ? `
        <div class="finding-actions">
          <button class="btn" data-action="mark_reviewed" data-finding="${escapeHtml(finding.id)}">Mark reviewed</button>
          <button class="btn" data-action="request_evidence" data-finding="${escapeHtml(finding.id)}">Request evidence</button>
          <button class="btn" data-action="escalate" data-finding="${escapeHtml(finding.id)}">Escalate</button>
        </div>` : ""}
    </article>
  `).join("");
  detail.innerHTML = `
    <button class="back">← Back to cases</button>
    <div class="detail-head">
      <div><h2>${escapeHtml(data.case.institution_name)}</h2><p>${escapeHtml(data.case.category)} · Submitted ${escapeHtml(data.case.submission_date)}</p></div>
      <span class="status">${escapeHtml(data.case.status)}</span>
    </div>
    <div class="detail-tabs">
      <button class="detail-tab active" data-detail-tab="findings">Findings</button>
      <button class="detail-tab" data-detail-tab="documents">Documents</button>
      <button class="detail-tab" data-detail-tab="anomalies">Anomalies</button>
      <button class="detail-tab" data-detail-tab="history">Audit history</button>
    </div>
    <div class="detail-grid">
      <div>
        <section class="panel detail-pane" data-detail-pane="findings"><h2>Findings and evidence</h2>${findingHtml || "<p>No findings recorded.</p>"}</section>
        <section class="panel detail-pane" data-detail-pane="documents" hidden><h2>Documents</h2>
          ${data.documents.map((doc) => `
            <div class="meta-row"><span>${escapeHtml(doc.filename)} · ${(doc.size_bytes/1024).toFixed(1)} KB</span>
            <button class="btn" data-download="${escapeHtml(doc.id)}">Open private file</button></div>
          `).join("")}
          ${data.documents.length ? "" : "<p>No documents uploaded.</p>"}
          <div style="margin-top:12px"><input id="upload-file" type="file" accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff"><button class="btn primary" id="upload-button" style="margin-top8px">Upload synthetic evidence</button></div>
        </section>
        <section class="panel detail-pane" data-detail-pane="anomalies" hidden><h2>Anomaly indicators</h2>${data.anomalies.length ? data.anomalies.map((a) => `<p><strong>${escapeHtml(a.signal)}</strong><br>${escapeHtml(a.explanation)}</p>`).join("") : "<p>No anomaly indicators recorded.</p>"}</section>
        <section class="panel detail-pane" data-detail-pane="history" hidden><h2>Audit history</h2>${data.audit.map((event) => `<div class="audit-item"><strong>${escapeHtml(event.action)}</strong><p>${escapeHtml(event.actor)} · ${escapeHtml(event.timestamp)}</p></div>`).join("")}</section>
      </div>
      <aside>
        <section class="panel"><h2>Case metadata</h2>
          <div class="meta-row"><span>Assigned reviewer</span><strong>${escapeHtml(data.case.assigned_reviewer)}</strong></div>
          <div class="meta-row"><span>Rule version</span><strong>${escapeHtml(data.case.rule_version)}</strong></div>
          <div class="meta-row"><span>Review status</span><strong>${escapeHtml(data.case.status)}</strong></div>
        </section>
        <section class="panel" style="margin-top:16px"><h2>Authority verification</h2>
          ${data.verification.map((v) => `<p><strong>${escapeHtml(v.status)}</strong><br>${escapeHtml(v.provider)}<br><small>${escapeHtml(v.reference_id || "No reference")}</small></p>`).join("")}
          <select id="verify-outcome"><option value="verified">Synthetic verified</option><option value="mismatch">Synthetic mismatch</option><option value="expired">Synthetic expired</option><option value="pending" selected>Synthetic pending</option><option value="unavailable">Synthetic unavailable</option><option value="manual_review">Synthetic manual review</option></select>
          <button class="btn" id="verify-button" style="width:100%;margin-top8px">Run mock verification</button>
        </section>
        <section class="panel" style="margin-top:16px"><h2>Audit history</h2>
          ${data.audit.map((event) => `<div class="audit-item"><strong>${escapeHtml(event.action)}</strong><p>${escapeHtml(event.actor)} · ${escapeHtml(event.timestamp)}</p></div>`).join("")}
        </section>
      </aside>
    </div>`;
  detail.querySelector(".back").addEventListener("click", showDashboard);
  detail.querySelectorAll("[data-action]").forEach((button) => button.addEventListener("click", () => actionFinding(button.dataset.finding, button.dataset.action)));
  detail.querySelectorAll("[data-download]").forEach((button) => button.addEventListener("click", () => downloadDocument(button.dataset.download)));
  detail.querySelector("#upload-button").addEventListener("click", () => uploadDocument(caseId));
  detail.querySelector("#verify-button").addEventListener("click", () => runVerification(caseId));
  detail.querySelectorAll("[data-detail-tab]").forEach((tab) => tab.addEventListener("click", () => {
    detail.querySelectorAll("[data-detail-tab]").forEach((item) => item.classList.remove("active"));
    tab.classList.add("active");
    detail.querySelectorAll("[data-detail-pane]").forEach((pane) => pane.hidden = pane.dataset.detailPane !== tab.dataset.detailTab);
  }));
}

function showDashboard() {
  document.querySelector("#detail-view").hidden = true;
  document.querySelector("#rules-view").hidden = true;
  document.querySelector("#secondary-view").hidden = true;
  document.querySelector("#dashboard-view").hidden = false;
  document.querySelector("#page-title").textContent = "Case dashboard";
  loadCases().catch((error) => toast(error.message));
}

async function actionFinding(findingId, action) {
  const labels = { mark_reviewed:"Mark reviewed", request_evidence:"Request evidence", escalate:"Escalate" };
  openModal(labels[action], `
    <label for="action-note">Reason or review note (required)</label>
    <textarea id="action-note" placeholder="Document the reviewer action..."></textarea>
    <div class="modal-footer"><button class="btn primary" id="confirm-action">Confirm action</button></div>
  `);
  document.querySelector("#confirm-action").addEventListener("click", async () => {
    const note = document.querySelector("#action-note").value;
    try {
      await api(`/api/findings/${encodeURIComponent(findingId)}/action`, {
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({ action, note }),
      });
      closeModal();
      toast("Reviewer action recorded");
      const activeCase = document.querySelector("#page-title").textContent;
      openCase(activeCase);
    } catch (error) { toast(error.message); }
  });
}

async function uploadDocument(caseId) {
  const input = document.querySelector("#upload-file");
  if (!input.files.length) return toast("Choose a synthetic document first");
  const form = new FormData();
  form.append("file", input.files[0]);
  try {
    await api(`/api/cases/${encodeURIComponent(caseId)}/documents`, { method:"POST", body:form });
    toast("Document uploaded and hash recorded");
    openCase(caseId);
  } catch (error) { toast(error.message); }
}

function downloadDocument(documentId) {
  window.open(`/api/documents/${encodeURIComponent(documentId)}/download`, "_blank");
}

async function runVerification(caseId) {
  const outcome = document.querySelector("#verify-outcome").value;
  try {
    await api(`/api/cases/${encodeURIComponent(caseId)}/verify`, {
      method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ outcome }),
    });
    toast("Synthetic provider response recorded");
    openCase(caseId);
  } catch (error) { toast(error.message); }
}

async function showRules() {
  document.querySelector("#dashboard-view").hidden = true;
  document.querySelector("#detail-view").hidden = true;
  document.querySelector("#secondary-view").hidden = true;
  document.querySelector("#rules-view").hidden = false;
  document.querySelector("#page-title").textContent = "Illustrative rule catalog";
  const data = await api("/api/rules");
  document.querySelector("#rules-view").innerHTML = `
    <div class="notice">${escapeHtml(data.notice)}. Real requirements must be supplied and reviewed by authorized AICTE personnel.</div>
    ${data.rules.map((rule) => `<article class="rule-card"><h3>${escapeHtml(rule.id)} · ${escapeHtml(rule.version)}</h3>
      <p><strong>${escapeHtml(rule.application_category)}</strong></p><p>${escapeHtml(rule.description)}</p>
      <p><strong>Accepted document types:</strong> ${escapeHtml(rule.accepted_document_types)}</p></article>`).join("")}`;
}

async function showSecondary(view) {
  document.querySelector("#dashboard-view").hidden = true;
  document.querySelector("#detail-view").hidden = true;
  document.querySelector("#rules-view").hidden = true;
  const section = document.querySelector("#secondary-view");
  section.hidden = false;
  const data = await api("/api/cases");
  const cases = data.cases;

  const titles = {
    cases:"Application register",
    documents:"Document center",
    verification:"Authority verification queue",
    anomalies:"Anomaly review queue",
    reports:"Review reports",
    settings:"Workspace settings",
  };
  document.querySelector("#page-title").textContent = titles[view];

  if (view === "cases") {
    section.innerHTML = `<div class="notice">Synthetic application register. Select an application to open the complete review workspace.</div><div class="table-card"><table><thead><tr><th>Case</th><th>Institution</th><th>Category</th><th>Reviewer</th><th>Status</th></tr></thead><tbody>${cases.map((item) => `<tr data-secondary-case="${escapeHtml(item.id)}"><td class="case-id">${escapeHtml(item.id)}</td><td>${escapeHtml(item.institution_name)}</td><td>${escapeHtml(item.category)}</td><td>${escapeHtml(item.assigned_reviewer)}</td><td><span class="status">${escapeHtml(item.status)}</span></td></tr>`).join("")}</tbody></table></div>`;
  } else if (view === "documents") {
    section.innerHTML = `<div class="notice">Private document inventory. File contents are not displayed or logged by this demo.</div><div class="secondary-grid">${cases.map((item) => `<article class="queue-card"><h3>${escapeHtml(item.institution_name)}</h3><p>${escapeHtml(item.id)}</p><button class="btn" data-secondary-case="${escapeHtml(item.id)}">Open document tab</button></article>`).join("")}</div>`;
  } else if (view === "verification") {
    section.innerHTML = `<div class="notice">The mock provider creates explicitly synthetic responses. No portal or real authority is contacted.</div><div class="secondary-grid">${cases.map((item) => `<article class="queue-card"><h3>${escapeHtml(item.id)}</h3><p>${escapeHtml(item.institution_name)}</p><p>Status: ${escapeHtml(item.pending_count ? "Pending synthetic response" : "No pending attempt")}</p><button class="btn" data-secondary-case="${escapeHtml(item.id)}">Open verification</button></article>`).join("")}</div>`;
  } else if (view === "anomalies") {
    section.innerHTML = `<div class="notice">Anomaly indicators are advisory signals requiring human verification. They are not proof of fraud or misconduct.</div><article class="queue-card"><h3>Duplicate hash indicator</h3><p>Reserved synthetic indicator for CASE-SYN-001. Repeated uploads are evaluated by SHA-256 hash comparison.</p><button class="btn" data-secondary-case="CASE-SYN-001">Open case</button></article>`;
  } else if (view === "reports") {
    section.innerHTML = `<div class="secondary-grid"><article class="queue-card"><h3>Case summary</h3><p>${cases.length} synthetic applications across 2 illustrative categories.</p><button class="btn" id="print-report">Print report</button></article><article class="queue-card"><h3>Review findings</h3><p>${cases.reduce((sum, item) => sum + item.finding_count, 0)} recorded findings.</p></article><article class="queue-card"><h3>Evidence integrity</h3><p>Private storage and SHA-256 metadata are enabled.</p></article></div>`;
  } else {
    section.innerHTML = `<div class="panel settings-list"><div class="setting-row"><div><strong>Retention policy</strong><p>Local demo retention is configurable by deployment operator.</p></div><button class="toggle" aria-label="Toggle retention"></button></div><div class="setting-row"><div><strong>External AI providers</strong><p>Disabled. No paid API keys or external data transfer.</p></div><button class="toggle" aria-label="Toggle AI providers"></button></div><div class="setting-row"><div><strong>OCR provider</strong><p>Unavailable; low-confidence extraction requires human review.</p></div><button class="toggle" aria-label="Toggle OCR"></button></div></div>`;
  }
  section.querySelectorAll("[data-secondary-case]").forEach((button) => button.addEventListener("click", () => openCase(button.dataset.secondaryCase)));
  const printButton = section.querySelector("#print-report");
  if (printButton) printButton.addEventListener("click", () => window.print());
}

document.querySelectorAll(".nav-item").forEach((button) => button.addEventListener("click", () => {
  document.querySelectorAll(".nav-item").forEach((item) => item.classList.remove("active"));
  button.classList.add("active");
  const view = button.dataset.view;
  if (view === "rules") showRules().catch((error) => toast(error.message));
  else if (view === "dashboard") showDashboard();
  else showSecondary(view).catch((error) => toast(error.message));
}));

document.querySelector("#clear-filters").addEventListener("click", () => {
  document.querySelector("#filter-status").value = "";
  document.querySelector("#filter-category").value = "";
  document.querySelector("#filter-reviewer").value = "";
  document.querySelector("#filter-date").value = "";
  loadCases();
});
["filter-status","filter-category","filter-reviewer","filter-date"].forEach((id) => {
  document.querySelector("#"+id).addEventListener("change", () => loadCases().catch((error) => toast(error.message)));
});
document.querySelector(".modal-close").addEventListener("click", closeModal);
document.querySelector("#modal").addEventListener("click", (event) => { if (event.target.id === "modal") closeModal(); });
document.querySelector("#new-case").addEventListener("click", () => {
  openModal("Create synthetic case", `
    <label>Institution display name</label><input id="new-institution" value="Synthetic Example Institute">
    <label>Application category</label><select id="new-category"><option>Institutional Application</option><option>Infrastructure Review</option></select>
    <label>Assigned reviewer</label><input id="new-reviewer" value="Aarav Reviewer">
    <div class="modal-footer"><button class="btn primary" id="create-case">Create case</button></div>
  `);
  document.querySelector("#create-case").addEventListener("click", async () => {
    try {
      const result = await api("/api/cases", {
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          institution_name:document.querySelector("#new-institution").value,
          category:document.querySelector("#new-category").value,
          assigned_reviewer:document.querySelector("#new-reviewer").value,
        }),
      });
      closeModal();
      toast("Synthetic case created");
      openCase(result.case_id);
    } catch (error) { toast(error.message); }
  });
});

loadCases().catch((error) => toast(error.message));

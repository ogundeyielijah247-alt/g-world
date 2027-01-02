const contentLabels = {
  course: "Course record",
  lesson: "Lesson",
  video: "Video",
  question: "Question",
  project: "Project",
  jamb_information: "JAMB information",
  jamb_news: "JAMB news",
  jamb_syllabus: "JAMB syllabus",
  jamb_combination: "Subject combination",
  jamb_cbt: "CBT resource",
  information: "Information update",
};

const field = (name, label, value, esc, options = {}) => `
  <label>${label}
    <input name="${name}" ${options.required ? "required" : ""} maxlength="${options.maxlength || 160}" value="${esc(value || "")}">
  </label>`;

export function renderManagedContentPage({ nav, title, description, items, types, defaultType, defaultStatus, error, esc }) {
  const pending = items.filter(item => item.status === "PENDING");
  return `<main class="home">${nav}
    <section class="hero"><div class="eyebrow">ADMIN · CONTENT</div><h1>${title}</h1><p>${description}</p></section>
    ${error ? `<p class="form-error" role="alert">${esc(error)}</p>` : ""}
    ${types.includes("course") ? `<section class="notice"><b>Curriculum boundary:</b> managed records are saved in D1; the current 2027 pathway lessons remain source-managed and are not replaced by these records.</section>` : ""}
    ${pending.length ? `<section class="panel"><h2>Pending review</h2>${pending.map(item => `
      <div class="setting-row"><span><b>${esc(item.title)}</b><br>${esc(item.summary || "")}</span>
        <button class="primary" type="button" data-a="content-publish" data-content-id="${esc(item.id)}">PUBLISH</button>
      </div>`).join("")}</section>` : ""}
    <section class="panel">
      <h2>Content editor</h2>
      <form id="managed-content-form" novalidate>
        <input type="hidden" name="id">
        <label>Content type<select name="contentType" required>${types.map(type => `<option value="${type}" ${type === defaultType ? "selected" : ""}>${contentLabels[type]}</option>`).join("")}</select></label>
        ${field("title", "Title", "", esc, { required: true })}
        ${field("slug", "Slug (optional)", "", esc, { maxlength: 120 })}
        <label>Summary<textarea name="summary" maxlength="1000" rows="2"></textarea></label>
        <label>Content / details<textarea name="body" maxlength="20000" rows="7" required></textarea></label>
        <label>Status<select name="status">
          ${["DRAFT", "PENDING", "PUBLISHED", "ARCHIVED"].map(status => `<option value="${status}" ${status === defaultStatus ? "selected" : ""}>${status}</option>`).join("")}
        </select></label>
        <p class="form-error" role="status"></p>
        <div class="button-row"><button class="primary" type="submit">SAVE CONTENT</button><button class="secondary" type="button" data-a="content-new" data-content-type="${defaultType}">NEW ITEM</button></div>
      </form>
    </section>
    <section class="panel"><h2>Saved records</h2>
      ${items.length ? items.map(item => `<div class="setting-row">
        <span><b>${esc(item.title)}</b><br><small>${esc(contentLabels[item.content_type] || item.content_type)} · ${esc(item.status)} · ${esc(item.updated_at || "")}</small>
          ${item.summary ? `<br>${esc(item.summary)}` : ""}</span>
        <button class="secondary" type="button" data-a="content-edit" data-content-id="${esc(item.id)}">EDIT</button>
      </div>`).join("") : "<p>No content records yet.</p>"}
    </section>
  </main>`;
}

export function renderAdminMembersPage({ nav, members, error, esc }) {
  return `<main class="home">${nav}
    <section class="hero"><div class="eyebrow">ADMIN · MEMBERS</div><h1>Member directory</h1><p>Most recent member accounts and account-wide approved-payment access.</p></section>
    ${error ? `<p class="form-error" role="alert">${esc(error)}</p>` : ""}
    <section class="panel"><h2>${members.length} recent members</h2>
      ${members.length ? members.map(member => `<div class="setting-row">
        <span><b>${esc(member.full_name)}</b> · ${esc(member.gworld_id)}<br>
          ${esc(member.email || "No email")} · ${esc(member.phone)}<br>
          <small>${esc(member.status)} · joined ${esc(member.created_at)}</small></span>
        <strong>${member.access ? "ACCESS APPROVED" : "NO APPROVED PAYMENT"}</strong>
      </div>`).join("") : "<p>No member accounts are available.</p>"}
    </section></main>`;
}

export function renderAdminCertificatesPage({ nav, certificates, error, esc }) {
  return `<main class="home">${nav}
    <section class="hero"><div class="eyebrow">ADMIN · CERTIFICATES</div><h1>Certificate register</h1><p>Issued records are read-only. New issuance is paused until completion is verified by the service.</p></section>
    ${error ? `<p class="form-error" role="alert">${esc(error)}</p>` : ""}
    <section class="panel"><h2>${certificates.length} recent records</h2>
      ${certificates.length ? certificates.map(item => `<div class="setting-row">
        <span><b>${esc(item.learner_name)}</b> · ${esc(item.gworld_id)}<br>
          ${esc(item.pathway_name)} · ${esc(item.certificate_id)}<br>
          <small>${esc(item.issued_at)}</small></span>
        <strong>ISSUED</strong>
      </div>`).join("") : "<p>No certificates have been issued.</p>"}
      <div class="notice">Issuing a certificate from browser-owned progress is disabled. Existing records remain available.</div>
    </section></main>`;
}

export function renderAdminMonitoringPage({ nav, metrics, error, esc }) {
  const values = [
    ["Member accounts", metrics?.members],
    ["Active sessions", metrics?.active_sessions],
    ["Expired sessions", metrics?.expired_sessions],
    ["Pending payments", metrics?.pending_payments],
    ["Open support messages", metrics?.open_support],
    ["Content awaiting review", metrics?.pending_content],
  ];
  return `<main class="home">${nav}
    <section class="hero"><div class="eyebrow">ADMIN · MONITORING</div><h1>System overview</h1><p>Live database-backed operational counts. Request traffic and Worker traces are available in Cloudflare observability.</p></section>
    ${error ? `<p class="form-error" role="alert">${esc(error)}</p>` : ""}
    <section class="doors"><div class="grid">${values.map(([label, value]) => `<article><small>LIVE COUNT</small><h3>${label}</h3><p>${value ?? "Unavailable"}</p></article>`).join("")}</div></section>
  </main>`;
}

export function renderAdminCleanupPage({ nav, expiredSessions, error, esc }) {
  return `<main class="home">${nav}
    <section class="hero"><div class="eyebrow">ADMIN · CLEANUP</div><h1>Expired sessions</h1><p>Only expired or invalid session rows are eligible. Member, payment, learning, and certificate records are never removed here.</p></section>
    ${error ? `<p class="form-error" role="alert">${esc(error)}</p>` : ""}
    <section class="panel"><h2>${Number(expiredSessions) || 0} expired sessions</h2>
      <p>Preview is read-only. Cleanup permanently removes only sessions that can no longer authenticate.</p>
      <button class="secondary" type="button" data-a="cleanup-expired" ${expiredSessions ? "" : "disabled"}>REMOVE EXPIRED SESSIONS</button>
    </section></main>`;
}

"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
  const SESSION_KEY = "jst_admin_session";
  const state = { cfg: null, session: null, list: [], passPct: null, selected: null };

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") node.className = v;
      else if (k === "text") node.textContent = v;
      else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? "" : v);
    }
    for (const c of children) if (c !== null && c !== undefined) node.append(c);
    return node;
  }

  function show(view) {
    for (const id of ["view-login", "view-denied", "view-dash"]) $(id).hidden = id !== view;
    $("logout").hidden = view === "view-login";
  }

  function loginMsg(text, isError = true) {
    const m = $("login-msg");
    m.textContent = text;
    m.className = isError ? "error" : "muted";
    m.hidden = !text;
  }

  // ---------------------------------------------------------------- Supabase Auth (REST)

  async function auth(path, body) {
    const res = await fetch(`${state.cfg.supabaseUrl}/auth/v1/${path}`, {
      method: "POST",
      headers: { apikey: state.cfg.supabaseKey, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.msg || data.error_description || data.message || "Sign-in failed"), { status: res.status });
    return data;
  }

  function saveSession(s) {
    state.session = {
      access_token: s.access_token,
      refresh_token: s.refresh_token,
      expires_at: s.expires_at ? Number(s.expires_at) : Math.floor(Date.now() / 1000) + Number(s.expires_in || 3600),
      email: s.user ? s.user.email : jwtEmail(s.access_token),
    };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(state.session));
  }

  function jwtEmail(token) {
    try {
      return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).email || "";
    } catch {
      return "";
    }
  }

  function clearSession() {
    state.session = null;
    sessionStorage.removeItem(SESSION_KEY);
  }

  async function accessToken() {
    if (!state.session) return null;
    if (state.session.expires_at - 60 < Date.now() / 1000) {
      try {
        saveSession(await auth("token?grant_type=refresh_token", { refresh_token: state.session.refresh_token }));
      } catch {
        clearSession();
        return null;
      }
    }
    return state.session.access_token;
  }

  async function rpc(fn, args = {}) {
    const token = await accessToken();
    if (!token) throw Object.assign(new Error("Signed out"), { code: "signed_out" });
    const res = await fetch(`${state.cfg.supabaseUrl}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: state.cfg.supabaseKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) throw Object.assign(new Error((data && data.message) || "Request failed"), { code: data && data.message });
    return data;
  }

  // Client-side brake only; Supabase Auth rate-limits sign-ins server-side as well.
  const THROTTLE_KEY = "jst_admin_login_throttle";
  const MAX_FAILS = 5;
  const LOCK_MS = 60000;

  function readThrottle() {
    try { return JSON.parse(localStorage.getItem(THROTTLE_KEY)) || { fails: 0, until: 0 }; } catch { return { fails: 0, until: 0 }; }
  }

  async function onLogin(e) {
    e.preventDefault();
    const email = e.target.email.value.trim().toLowerCase();
    const password = e.target.password.value;
    if (!email || !password) { loginMsg("Enter your email and password."); return; }
    const t = readThrottle();
    if (t.until > Date.now()) {
      loginMsg(`Too many failed attempts. Try again in ${Math.ceil((t.until - Date.now()) / 1000)} seconds.`);
      return;
    }
    loginMsg("");
    const submit = $("login-submit");
    submit.disabled = true;
    submit.textContent = "Signing in…";
    try {
      saveSession(await auth("token?grant_type=password", { email, password }));
      localStorage.removeItem(THROTTLE_KEY);
      e.target.password.value = "";
      await enter();
    } catch (ex) {
      const fails = t.fails + 1;
      localStorage.setItem(THROTTLE_KEY, JSON.stringify(fails >= MAX_FAILS ? { fails: 0, until: Date.now() + LOCK_MS } : { fails, until: 0 }));
      if (ex.status === 429) loginMsg("Too many sign-in attempts. Wait a few minutes and try again.");
      else if (ex.status && ex.status < 500) loginMsg("Incorrect email or password.");
      else loginMsg("Could not reach the sign-in service. Try again.");
    } finally {
      submit.disabled = false;
      submit.textContent = "Sign in";
    }
  }

  // ---------------------------------------------------------------- dashboard

  async function enter() {
    try {
      const me = await rpc("js_admin_me");
      if (!me.isAdmin) {
        $("who").textContent = state.session.email || "";
        show("view-denied");
        return;
      }
      $("who").textContent = state.session.email || "";
      show("view-dash");
      await refresh();
    } catch (ex) {
      clearSession();
      show("view-login");
      if (ex.code !== "signed_out") loginMsg(ex.message);
    }
  }

  async function refresh() {
    const res = await rpc("js_admin_list", { p_include_all: $("show-all").checked });
    state.passPct = res.passPct;
    state.list = res.candidates || [];
    renderList();
  }

  const fmtDate = (s) => (s ? new Date(s).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—");
  const fmtDur = (s) => (s === null || s === undefined ? "—" : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`);
  const tel = (c, k) => (c.telemetry && c.telemetry[k]) || 0;

  function filtered() {
    const q = $("search").value.trim().toLowerCase();
    const rf = $("review-filter").value;
    const sort = $("sort").value;
    const rows = state.list.filter((c) =>
      (!q || [c.name, c.email, c.phone].some((v) => (v || "").toLowerCase().includes(q))) &&
      (!rf || c.reviewStatus === rf));
    const cmp = {
      pct: (a, b) => (b.pct ?? -1) - (a.pct ?? -1),
      finishedAt: (a, b) => new Date(b.finishedAt || b.startedAt) - new Date(a.finishedAt || a.startedAt),
      timeTakenS: (a, b) => (a.timeTakenS ?? 1e9) - (b.timeTakenS ?? 1e9),
      name: (a, b) => a.name.localeCompare(b.name),
    }[sort];
    return rows.sort(cmp);
  }

  function resultPill(c) {
    if (c.status === "voided") return el("span", { class: "pill fail", text: "Voided" });
    if (c.status === "in_progress") return el("span", { class: "pill warn", text: "In progress" });
    return el("span", { class: `pill ${c.passed ? "pass" : "fail"}`, text: c.passed ? "Passed" : "Below pass mark" });
  }

  function renderList() {
    const rows = filtered();
    $("summary").textContent = `${rows.length} candidate${rows.length === 1 ? "" : "s"} shown · pass mark ${state.passPct}% of auto-scored points · ${$("show-all").checked ? "all attempts" : "passed only"}`;
    const tbody = $("rows");
    tbody.replaceChildren();
    if (!rows.length) {
      tbody.append(el("tr", {}, el("td", { colspan: "8", class: "muted", text: "No candidates yet." })));
    }
    for (const c of rows) {
      const secs = (c.sections || []).filter((s) => s.autoScored)
        .map((s) => `${s.title.split(" ")[0]} ${num(s.score)}/${num(s.maxScore)}${s.late ? "*" : ""}`).join(" · ");
      const signals = c.status === "voided"
        ? `VOIDED (${c.voidReason || "left page"})`
        : `tab ${tel(c, "hidden")} · blur ${tel(c, "blur")} · paste ${tel(c, "paste")}`;
      const tr = el("tr", { class: `row${state.selected === c.id ? " active" : ""}` },
        el("td", {}, el("strong", { text: c.name }), el("br"), el("span", { class: "muted", text: c.email })),
        el("td", { text: c.pct === null || c.pct === undefined ? "—" : `${num(c.pct)}% (${num(c.score)}/${num(c.maxScore)})` }),
        el("td", {}, resultPill(c)),
        el("td", { class: "hint", text: secs }),
        el("td", { text: fmtDur(c.timeTakenS) }),
        el("td", { class: c.status === "voided" || tel(c, "hidden") + tel(c, "paste") > 3 ? "bad" : "hint", text: signals }),
        el("td", { text: fmtDate(c.finishedAt) }),
        el("td", {}, el("span", { class: `pill ${c.reviewStatus === "shortlisted" ? "short" : c.reviewStatus === "rejected" ? "fail" : ""}`, text: c.reviewStatus })));
      tr.addEventListener("click", () => openDetail(c.id));
      tbody.append(tr);
    }
  }

  const num = (v) => (v === null || v === undefined ? "—" : String(Number(v)));
  const OS_LABELS = { windows: "Windows", macos: "macOS", linux: "Linux", no_preference: "No preference" };
  const osLabel = (v) => OS_LABELS[v] || "—";
  // Stage 1 background fields from the job application (same labels as the website's apply form).
  const INCOME = { below_5l: "Below ₹5,00,000", "5l_10l": "₹5,00,000 – ₹10,00,000", "10l_25l": "₹10,00,001 – ₹25,00,000", above_25l: "Above ₹25,00,000" };
  const REL = { father: "Father", mother: "Mother", spouse: "Spouse", brother: "Brother", sister: "Sister", son: "Son",
    daughter: "Daughter", guardian: "Guardian", grandparent: "Grandparent", other: "Other" };
  const prof = (c) => c.profile || null;
  const profScore = (p) => (p.scoreType === "cgpa" ? `${p.score} CGPA` : `${p.score}%`);
  const profFamily = (p) => (p.family || []).map((m) => `${REL[m.relationship] || m.relationship}: ${m.occupation}`).join("; ");
  const profRows = (c) => {
    const p = prof(c);
    if (!p) return [["Background", "not asked (applied before these fields existed)"]];
    return [
      ["Qualification", `${p.degree} · ${p.university} · ${p.college} · ${p.year} · ${profScore(p)}`],
      ["Current city", p.city],
      ["Earliest joining", p.joinDate],
      ["New Delhi office 3 months", p.delhiOffice ? "Yes" : "No"],
      ["Household income", INCOME[p.income] || p.income],
      ["Family", profFamily(p)],
    ];
  };

  function safeLinkedIn(url) {
    return /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/in\/[A-Za-z0-9_%-]+\/?$/.test(url || "") ? url : null;
  }

  async function openDetail(id) {
    state.selected = id;
    renderList();
    const c = state.list.find((x) => x.id === id);
    const box = $("detail");
    box.hidden = false;
    box.replaceChildren(el("p", { class: "muted", text: "Loading…" }));
    let items = [];
    try { items = await rpc("js_admin_detail", { p_attempt: id }); } catch (ex) { box.replaceChildren(el("p", { class: "error", text: ex.message })); return; }

    const li = safeLinkedIn(c.linkedin);
    const contact = el("dl", { class: "kv" },
      el("dt", { text: "Email" }), el("dd", {}, el("a", { href: `mailto:${c.email}`, text: c.email })),
      el("dt", { text: "Phone" }), el("dd", { text: c.phone }),
      el("dt", { text: "Preferred OS" }), el("dd", { text: osLabel(c.osPreference) }),
      ...profRows(c).flatMap(([k, v]) => [el("dt", { text: k }), el("dd", { text: v })]),
      el("dt", { text: "Hiring status" }), el("dd", {}, el("span", { text: `${c.applicationStatus || "—"} · references, verification and documents: ` }),
        el("a", { href: "https://www.cognaitive.in/admin", target: "_blank", rel: "noopener noreferrer", text: "website admin" })),
      el("dt", { text: "LinkedIn" }), el("dd", {}, li ? el("a", { href: li, target: "_blank", rel: "noopener noreferrer", text: li }) : el("span", { text: c.linkedin })),
      el("dt", { text: "Started" }), el("dd", { text: fmtDate(c.startedAt) }),
      el("dt", { text: "Finished" }), el("dd", { text: `${fmtDate(c.finishedAt)} (${c.status})` }),
      el("dt", { text: "Time taken" }), el("dd", { text: fmtDur(c.timeTakenS) }),
      el("dt", { text: "Score" }), el("dd", { text: `${num(c.pct)}% · ${num(c.score)} / ${num(c.maxScore)}` }),
      el("dt", { text: "Signals" }), el("dd", { text: c.status === "voided"
        ? `VOIDED — ${c.voidReason || "left tab/screen"} (server-recorded; cannot continue)`
        : `tab hidden ${tel(c, "hidden")}, window blur ${tel(c, "blur")}, paste ${tel(c, "paste")}, copy ${tel(c, "copy")} (recorded, not auto-fail)` }));

    const secTable = el("table", {}, el("thead", {}, el("tr", {}, el("th", { text: "Section" }), el("th", { text: "Score" }), el("th", { text: "Time used" }), el("th", { text: "Late" }))),
      el("tbody", {}, ...(c.sections || []).map((s) => el("tr", {},
        el("td", { text: s.title }),
        el("td", { text: s.autoScored ? `${num(s.score)} / ${num(s.maxScore)}` : "manual review" }),
        el("td", { text: fmtDur(s.timeUsedS) }),
        el("td", { text: s.late ? "yes (not counted)" : "" })))));

    const status = el("select", {},
      ...["new", "shortlisted", "rejected"].map((v) => el("option", { value: v, text: v, selected: c.reviewStatus === v })));
    const notes = el("textarea", { rows: "3", maxlength: "4000" });
    notes.value = c.reviewNotes || "";
    const saved = el("span", { class: "muted" });
    const review = el("div", {},
      el("h2", { text: "Review" }), el("label", {}, "Status", status), el("label", {}, "Notes", notes),
      el("p", {},
        el("button", { class: "btn primary small", onclick: async () => {
          try {
            await rpc("js_admin_review", { p_attempt: id, p_status: status.value, p_notes: notes.value });
            c.reviewStatus = status.value; c.reviewNotes = notes.value; saved.textContent = " Saved."; renderList();
          } catch (ex) { saved.textContent = ` ${ex.message}`; }
        } }, "Save review"), saved, " ",
        el("button", { class: "btn small danger", onclick: async () => {
          if (!confirm(`Permanently erase ${c.name}'s test attempt AND job application (all personal data, e.g. on an erasure request)?`)) return;
          await rpc("js_admin_delete", { p_attempt: id });
          state.selected = null; box.hidden = true; await refresh();
        } }, "Erase candidate")));

    const written = el("div", {}, el("h2", { text: "Written answers" }),
      ...((c.written || []).map((w) => el("div", {}, el("p", { class: "q-prompt", text: w.prompt }), el("div", { class: "answer-box", text: w.answer || "(no answer)" })))));

    const itemRows = items.filter((i) => i.kind !== "free").map((i) => el("tr", { class: "item-row" },
      el("td", { text: i.section }),
      el("td", { text: describeQuestion(i) }),
      el("td", { text: describeResponse(i) }),
      el("td", { text: describeKey(i) }),
      el("td", { class: Number(i.points) >= Number(i.maxPoints) && Number(i.maxPoints) > 0 ? "ok" : "bad", text: `${num(i.points)} / ${num(i.maxPoints)}` })));
    const itemTable = el("div", { class: "scroll-x" }, el("h2", { text: "Answer breakdown" }),
      el("table", {}, el("thead", {}, el("tr", {}, el("th", { text: "Section" }), el("th", { text: "Question" }), el("th", { text: "Answer given" }), el("th", { text: "Expected" }), el("th", { text: "Points" }))),
        el("tbody", {}, ...itemRows)));

    box.replaceChildren(
      el("h2", { text: c.name }),
      el("div", { class: "detail" }, el("div", {}, contact, el("br"), review), el("div", {}, secTable, el("br"), written)),
      el("br"), itemTable);
    box.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const short = (s, n = 110) => (s && s.length > n ? `${s.slice(0, n)}…` : s || "");

  function describeQuestion(i) {
    if (i.kind === "verify") return `Invoice check (${(i.display.image || "").split("/").pop()})`;
    return short(i.display.prompt);
  }

  function describeResponse(i) {
    const r = i.response;
    if (r === null || r === undefined) return "(blank)";
    if (i.kind === "mcq") return short(i.display.options[r], 80);
    if (i.kind === "verify") {
      const keys = Object.keys(r);
      return keys.length ? keys.map((k) => `${k}: ${r[k] || "(empty)"}`).join("; ") : "(no cells flagged)";
    }
    return String(r);
  }

  function describeKey(i) {
    const k = i.key || {};
    if (i.kind === "mcq") return short(i.display.options[k.correct], 80);
    if (i.kind === "short") return (k.accepted || []).join(" / ");
    if (i.kind === "numeric") return String(k.answer);
    if (i.kind === "verify") return Object.entries(k.errors || {}).map(([f, v]) => `${f}: ${v}`).join("; ");
    return "";
  }

  function csvCell(v) {
    let s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  }

  function exportCsv() {
    const rows = filtered();
    const sectionCodes = [...new Set(rows.flatMap((c) => (c.sections || []).filter((s) => s.autoScored).map((s) => s.code)))];
    const writtenCount = Math.max(0, ...rows.map((c) => (c.written || []).length));
    const header = ["name", "email", "phone", "linkedin", "preferred_os",
      "qualification", "university_board", "college", "year_of_passing", "score_pct_or_cgpa", "current_city", "earliest_joining",
      "delhi_office_3_months", "household_income", "family_members", "application_status",
      "status", "passed", "pct", "score", "max_score",
      ...sectionCodes.map((s) => `section_${s}`), "time_taken_s", "tab_hidden", "blur", "paste", "copy",
      "void_reason", "started_at", "finished_at", "review_status", "review_notes",
      ...Array.from({ length: writtenCount }, (_, i) => `written_${i + 1}`)];
    const lines = [header.map(csvCell).join(",")];
    for (const c of rows) {
      const sec = Object.fromEntries((c.sections || []).map((s) => [s.code, `${num(s.score)}/${num(s.maxScore)}`]));
      const p = prof(c);
      lines.push([c.name, c.email, c.phone, c.linkedin, c.osPreference ? osLabel(c.osPreference) : "",
        p && p.degree, p && p.university, p && p.college, p && p.year, p && profScore(p), p && p.city, p && p.joinDate,
        p ? (p.delhiOffice ? "yes" : "no") : "", p && (INCOME[p.income] || p.income), p && profFamily(p), c.applicationStatus,
        c.status, c.passed, c.pct, c.score, c.maxScore,
        ...sectionCodes.map((s) => sec[s] || ""), c.timeTakenS, tel(c, "hidden"), tel(c, "blur"), tel(c, "paste"), tel(c, "copy"),
        c.voidReason, c.startedAt, c.finishedAt, c.reviewStatus, c.reviewNotes,
        ...Array.from({ length: writtenCount }, (_, i) => (c.written || [])[i] && c.written[i].answer)].map(csvCell).join(","));
    }
    const blob = new Blob([`\ufeff${lines.join("\r\n")}`], { type: "text/csv;charset=utf-8" });
    const a = el("a", { href: URL.createObjectURL(blob), download: `screening-results-${new Date().toISOString().slice(0, 10)}.csv` });
    document.body.append(a);
    a.click();
    a.remove();
  }

  // ---------------------------------------------------------------- boot

  $("login-form").addEventListener("submit", onLogin);
  $("toggle-pw").addEventListener("click", () => {
    const input = $("login-form").password;
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    $("toggle-pw").textContent = show ? "Hide" : "Show";
    $("toggle-pw").setAttribute("aria-label", show ? "Hide password" : "Show password");
  });
  $("logout").addEventListener("click", async () => {
    const token = state.session && state.session.access_token;
    clearSession();
    if (token) {
      fetch(`${state.cfg.supabaseUrl}/auth/v1/logout`, { method: "POST", headers: { apikey: state.cfg.supabaseKey, Authorization: `Bearer ${token}` } }).catch(() => {});
    }
    location.reload();
  });
  $("show-all").addEventListener("change", () => refresh().catch((e) => alert(e.message)));
  $("refresh").addEventListener("click", () => refresh().catch((e) => alert(e.message)));
  $("search").addEventListener("input", renderList);
  $("review-filter").addEventListener("change", renderList);
  $("sort").addEventListener("change", renderList);
  $("export").addEventListener("click", exportCsv);
  $("preview").addEventListener("click", async () => {
    if (!(await accessToken())) { location.reload(); return; }
    location.href = "/?preview=1";
  });

  fetch("/api/config", { cache: "no-store" }).then((r) => r.json()).then((cfg) => {
    state.cfg = cfg;
    try { state.session = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null"); } catch { state.session = null; }
    if (state.session) enter(); else show("view-login");
  });
})();

"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
  const TOKEN_KEY = "jst_token";
  const APP_KEY = "jst_app";
  const VOID_KEY = "jst_void";
  const PENDING_APP_KEY = "jst_app_pending";
  const ADMIN_SESSION_KEY = "jst_admin_session";
  const APP_TOKEN_RE = /^[0-9a-f]{64}$/;
  const VOID_COPY = "You left the tab or switched screens. This attempt is void. You cannot continue or submit.";
  const state = {
    token: sessionStorage.getItem(TOKEN_KEY),
    config: null,
    turnstileReady: false,
    turnstileToken: null,
    widgetId: null,
    section: null,
    deadline: 0,
    clockOffset: 0,
    timerId: null,
    submitting: false,
    integrityArmed: false,
    voiding: false,
    ignoreBlurUntil: 0,
    tel: { blur: 0, hidden: 0, paste: 0, copy: 0 },
    preview: new URLSearchParams(location.search).get("preview") === "1",
    previewSections: [],
  };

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
    for (const id of ["view-intro", "view-section", "view-message"]) $(id).hidden = id !== view;
    window.scrollTo(0, 0);
  }

  function message(title, body) {
    stopTimer();
    $("timer").hidden = true;
    $("msg-title").textContent = title;
    $("msg-body").textContent = body;
    show("view-message");
  }

  async function api(path, opts = {}) {
    const headers = { Accept: "application/json" };
    if (opts.body) headers["Content-Type"] = "application/json";
    const bearer = opts.bearer || (opts.auth && state.token);
    if (bearer) headers.Authorization = `Bearer ${bearer}`;
    const res = await fetch(path, {
      method: opts.method || "GET",
      headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      credentials: "omit",
      cache: "no-store",
    });
    let data = {};
    try { data = await res.json(); } catch { /* empty */ }
    if (!res.ok) {
      const err = new Error(data.message || "Request failed. Please try again.");
      err.code = data.error;
      throw err;
    }
    return data;
  }

  // ---------------------------------------------------------------- intro / start

  window.onTurnstileLoad = () => {
    state.turnstileReady = true;
    renderTurnstile();
  };

  function renderTurnstile() {
    if (!state.turnstileReady || !state.config || state.widgetId !== null || state.token) return;
    state.widgetId = window.turnstile.render("#turnstile", {
      sitekey: state.config.turnstileSiteKey,
      action: "start",
      callback: (t) => { state.turnstileToken = t; $("start-btn").disabled = false; },
      "expired-callback": () => { state.turnstileToken = null; $("start-btn").disabled = true; },
      "error-callback": () => { state.turnstileToken = null; $("start-btn").disabled = true; },
    });
  }

  function resetTurnstile() {
    state.turnstileToken = null;
    $("start-btn").disabled = true;
    if (state.widgetId !== null) window.turnstile.reset(state.widgetId);
  }

  function parseAppToken(raw) {
    if (!raw) return "";
    const m = String(raw).trim().toLowerCase().match(/[0-9a-f]{64}/);
    return m && APP_TOKEN_RE.test(m[0]) ? m[0] : "";
  }

  function appTokenFromPage() {
    const q = new URLSearchParams(location.search).get("app");
    return parseAppToken(q) || parseAppToken(location.hash);
  }

  // The private token is moved out of the address bar (and history) as soon as it is read, so it
  // is not exposed to screenshots, shoulder-surfing or third-party scripts that see location.href.
  function bindAppLogin() {
    let fromUrl = appTokenFromPage();
    if (fromUrl) {
      sessionStorage.setItem(PENDING_APP_KEY, fromUrl);
      history.replaceState(null, "", location.pathname);
    } else {
      fromUrl = parseAppToken(sessionStorage.getItem(PENDING_APP_KEY));
    }
    const field = document.querySelector("#start-form [name=appToken]");
    if (fromUrl) {
      field.value = fromUrl;
      $("app-token-label").hidden = true;
      $("app-bound").hidden = false;
      const prev = sessionStorage.getItem(APP_KEY);
      if (prev && prev !== fromUrl) {
        sessionStorage.removeItem(TOKEN_KEY);
        sessionStorage.removeItem(VOID_KEY);
        state.token = null;
      }
    }
    return fromUrl;
  }

  async function onStart(e) {
    e.preventDefault();
    const f = e.target;
    const err = $("start-error");
    err.hidden = true;
    const appToken = parseAppToken(f.appToken.value) || parseAppToken(sessionStorage.getItem(PENDING_APP_KEY));
    const body = {
      email: f.email.value.trim(),
      appToken,
      linkedin: f.linkedin.value.trim(),
      consent: f.consent.checked,
      turnstileToken: state.turnstileToken,
    };
    const problems = [];
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(body.email)) problems.push("the email you applied with");
    if (!body.appToken) problems.push("your private application link");
    if (!body.consent) problems.push("your consent");
    if (problems.length) {
      err.textContent = `Please provide ${problems.join(", ")}.`;
      err.hidden = false;
      return;
    }
    if (!confirm("The timer starts now and cannot be paused. Leaving this tab or switching screens will VOID the test. Ready to begin?")) return;
    $("start-btn").disabled = true;
    try {
      const { token } = await api("/api/start", { method: "POST", body });
      state.token = token;
      sessionStorage.setItem(TOKEN_KEY, token);
      sessionStorage.setItem(APP_KEY, appToken);
      await loadSection();
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
      resetTurnstile();
    }
  }

  // ---------------------------------------------------------------- sections

  async function loadSection() {
    let data;
    try {
      data = await api("/api/section", { auth: true });
    } catch (ex) {
      if (ex.code === "attempt_voided") {
        showVoided();
        return;
      }
      if (ex.code === "invalid_token") {
        sessionStorage.removeItem(TOKEN_KEY);
        state.token = null;
      }
      message("Unable to load the test", ex.message);
      return;
    }
    if (data.voided) {
      showVoided();
      return;
    }
    if (data.done) {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(VOID_KEY);
      message("Thank you — your test is submitted",
        "Your answers have been recorded. The hiring team reviews every submission and will contact shortlisted candidates by email or phone.");
      return;
    }
    renderSection(data);
  }

  function showVoided() {
    lockSectionUi();
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(VOID_KEY);
    state.token = null;
    state.section = null;
    state.integrityArmed = false;
    message("Test voided", VOID_COPY);
  }

  function lockSectionUi() {
    $("submit-btn").disabled = true;
    for (const node of document.querySelectorAll("#answers-form input, #answers-form textarea, #answers-form button")) {
      node.disabled = true;
    }
  }

  function renderSection(data) {
    const s = data.section;
    state.section = s;
    state.submitting = false;
    state.tel = { blur: 0, hidden: 0, paste: 0, copy: 0 };
    if (state.preview) {
      state.clockOffset = 0;
      state.deadline = Date.now() + s.timeLimitS * 1000;
    } else {
      state.clockOffset = new Date(s.serverNow).getTime() - Date.now();
      state.deadline = new Date(s.deadlineAt).getTime();
    }

    $("sec-progress").textContent = `Section ${s.ord} of ${s.total} · ${Math.round(s.timeLimitS / 60)} minutes`;
    $("sec-title").textContent = s.title;
    $("sec-instructions").textContent = s.instructions;
    $("sec-context").hidden = !s.context;
    $("sec-context").textContent = s.context || "";
    $("submit-error").hidden = true;
    $("submit-btn").disabled = false;
    $("submit-btn").textContent = s.ord === s.total ? "Submit test" : "Submit section";

    const items = $("items");
    items.replaceChildren();
    data.items.forEach((item, i) => items.append(renderItem(item, i + 1)));
    show("view-section");
    startTimer();
    if (!state.preview) armIntegrity();
  }

  function renderItem(item, n) {
    const wrap = el("div", { class: "q", "data-pos": String(item.pos), "data-kind": item.kind });
    if (item.kind === "verify") return renderVerify(wrap, item);

    wrap.append(el("p", { class: "q-prompt" }, el("span", { class: "q-num", text: `Q${n}.` }), item.prompt));
    if (item.code) wrap.append(el("pre", { class: "code", text: item.code }));

    if (item.kind === "mcq") {
      item.options.forEach((opt, i) => {
        const content = item.optionsAreCode ? el("code", { text: opt }) : el("span", { text: opt });
        wrap.append(el("label", { class: "opt" },
          el("input", { type: "radio", name: `q${item.pos}`, value: String(i) }), content));
      });
    } else if (item.kind === "short" || item.kind === "numeric") {
      wrap.append(el("input", {
        type: "text", name: `q${item.pos}`, maxlength: item.kind === "numeric" ? "40" : "200",
        autocomplete: "off", spellcheck: "false", inputmode: item.kind === "numeric" ? "decimal" : null,
        placeholder: item.kind === "numeric" ? "e.g. 1234.50" : "Your answer",
      }));
    } else if (item.kind === "free") {
      const max = item.maxLen || 1500;
      const counter = el("div", { class: "counter", text: `0 / ${max}` });
      const ta = el("textarea", { name: `q${item.pos}`, rows: max > 1500 ? "12" : "6", maxlength: String(max) });
      ta.addEventListener("input", () => { counter.textContent = `${ta.value.length} / ${max}`; });
      wrap.append(ta, counter);
    }
    return wrap;
  }

  function renderVerify(wrap, item) {
    const imgBox = el("div", { class: "verify-img", title: "Click to zoom" },
      el("img", { src: item.image, alt: item.alt || "Invoice", draggable: "false" }));
    imgBox.addEventListener("click", () => imgBox.classList.toggle("zoom"));

    const tbody = el("tbody");
    for (const f of item.fields) {
      const fix = el("input", { type: "text", "data-key": f.key, maxlength: "80", disabled: true, autocomplete: "off", spellcheck: "false", placeholder: "correct value", "aria-label": `Correct value for ${f.label}` });
      const box = el("input", { type: "checkbox", "aria-label": `${f.label} is wrong` });
      const row = el("tr", {},
        el("td", { text: f.label }),
        el("td", { class: "val", text: f.value }),
        el("td", {}, box),
        el("td", {}, fix));
      box.addEventListener("change", () => {
        fix.disabled = !box.checked;
        row.classList.toggle("flagged", box.checked);
        if (box.checked) fix.focus(); else fix.value = "";
      });
      tbody.append(row);
    }
    const table = el("table", {},
      el("thead", {}, el("tr", {}, el("th", { text: "Field" }), el("th", { text: "AI extracted" }), el("th", { text: "Wrong?" }), el("th", { text: "Correct value (from invoice)" }))),
      tbody);
    wrap.append(el("p", { class: "q-prompt", text: item.prompt }),
      el("div", { class: "verify" }, imgBox, el("div", { class: "scroll-x" }, table,
        el("p", { class: "hint", text: "Click the invoice to zoom. Type values as printed (commas optional)." }))));
    return wrap;
  }

  function collectAnswers() {
    const answers = {};
    for (const q of document.querySelectorAll("#items .q")) {
      const pos = q.dataset.pos;
      const kind = q.dataset.kind;
      if (kind === "mcq") {
        const c = q.querySelector("input[type=radio]:checked");
        if (c) answers[pos] = Number(c.value);
      } else if (kind === "short" || kind === "numeric") {
        const v = q.querySelector("input[type=text]").value.trim();
        if (v) answers[pos] = v;
      } else if (kind === "free") {
        const v = q.querySelector("textarea").value.trim();
        if (v) answers[pos] = v;
      } else if (kind === "verify") {
        const flags = {};
        for (const input of q.querySelectorAll("input[data-key]")) {
          if (!input.disabled) flags[input.dataset.key] = input.value.trim();
        }
        answers[pos] = flags;
      }
    }
    return answers;
  }

  async function submitSection(auto) {
    if (state.submitting || state.voiding || !state.section) return;
    if (state.preview) {
      if (!auto && !safeConfirm("Go to the next section? This is a preview: nothing is sent or recorded.")) return;
      stopTimer();
      state.section = null;
      const next = state.previewSections.shift();
      if (next) renderSection(next);
      else message("Preview finished", "Nothing was recorded. Go back to the admin page to continue.");
      return;
    }
    if (!auto && !safeConfirm("Submit this section? You cannot come back to it.")) return;
    state.submitting = true;
    $("submit-btn").disabled = true;
    $("submit-error").hidden = true;
    stopTimer();
    const body = { section: state.section.code, answers: collectAnswers(), telemetry: state.tel };
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await api("/api/submit", { method: "POST", auth: true, body });
        if (!res.accepted) {
          safeAlert(res.reason === "late" || res.reason === "time_up"
            ? "Time for this section ran out before your answers reached us, so they were not counted. Moving on."
            : "Your answers for this section were not accepted.");
        }
        state.section = null;
        await loadSection();
        return;
      } catch (ex) {
        if (ex.code === "attempt_voided") {
          showVoided();
          return;
        }
        if (ex.code && ex.code !== "server_error" && ex.code !== "too_many_requests") {
          $("submit-error").textContent = ex.message;
          $("submit-error").hidden = false;
          state.submitting = false;
          $("submit-btn").disabled = false;
          return;
        }
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      }
    }
    $("submit-error").textContent = "Could not reach the server. Check your connection and press Submit again.";
    $("submit-error").hidden = false;
    state.submitting = false;
    $("submit-btn").disabled = false;
  }

  // ---------------------------------------------------------------- timer & telemetry

  function startTimer() {
    stopTimer();
    const t = $("timer");
    t.hidden = false;
    const tick = () => {
      const left = Math.max(0, Math.floor((state.deadline - (Date.now() + state.clockOffset)) / 1000));
      t.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} left`;
      t.classList.toggle("low", left <= 60);
      if (left <= 0) submitSection(true);
    };
    tick();
    state.timerId = setInterval(tick, 1000);
  }

  function stopTimer() {
    if (state.timerId) clearInterval(state.timerId);
    state.timerId = null;
  }

  const inSection = () => state.section !== null && !$("view-section").hidden;

  // Mobile browsers fire window.blur for the keyboard and URL bar. Void only on
  // document.hidden there; desktop also voids on blur (another window/app).
  function isCoarsePointerDevice() {
    try {
      return window.matchMedia("(pointer: coarse)").matches;
    } catch {
      return false;
    }
  }

  function armIntegrity() {
    state.integrityArmed = false;
    const tryArm = () => {
      if (!inSection() || state.voiding) return;
      if (document.visibilityState === "visible") state.integrityArmed = true;
    };
    requestAnimationFrame(() => requestAnimationFrame(tryArm));
  }

  function pauseIntegrityForDialog() {
    state.ignoreBlurUntil = Date.now() + 2500;
    const prev = state.integrityArmed;
    state.integrityArmed = false;
    return prev;
  }

  function resumeIntegrityAfterDialog(prev) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      state.ignoreBlurUntil = Date.now() + 400;
      state.integrityArmed = prev && inSection() && document.visibilityState === "visible";
    }));
  }

  function safeConfirm(text) {
    const prev = pauseIntegrityForDialog();
    const ok = confirm(text);
    resumeIntegrityAfterDialog(prev);
    return ok;
  }

  function safeAlert(text) {
    const prev = pauseIntegrityForDialog();
    alert(text);
    resumeIntegrityAfterDialog(prev);
  }

  function reportVoid(reason) {
    if (state.preview || !state.integrityArmed || state.voiding || !inSection() || !state.token) return;
    if (reason === "window_blur") {
      if (isCoarsePointerDevice()) return;
      if (Date.now() < state.ignoreBlurUntil) return;
      if (document.visibilityState !== "visible") reason = "visibility_hidden";
    }
    state.voiding = true;
    state.integrityArmed = false;
    stopTimer();
    lockSectionUi();
    sessionStorage.setItem(VOID_KEY, reason);
    const body = JSON.stringify({ reason });
    const headers = { "Content-Type": "application/json", Authorization: `Bearer ${state.token}`, Accept: "application/json" };
    fetch("/api/void", { method: "POST", headers, body, keepalive: true, credentials: "omit", cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (data.ignored) {
          sessionStorage.removeItem(VOID_KEY);
          if (data.reason === "not_started") {
            state.voiding = false;
            armIntegrity();
            $("submit-btn").disabled = false;
            return;
          }
          await loadSection();
          return;
        }
        showVoided();
      })
      .catch(() => {
        message("Test voided", VOID_COPY);
      });
  }

  window.addEventListener("blur", () => {
    if (inSection()) state.tel.blur++;
    reportVoid("window_blur");
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && inSection()) {
      state.tel.hidden++;
      reportVoid("visibility_hidden");
    }
  });
  window.addEventListener("pagehide", () => { reportVoid("pagehide"); });
  document.addEventListener("paste", () => { if (inSection()) state.tel.paste++; });
  document.addEventListener("copy", () => { if (inSection()) state.tel.copy++; });
  window.addEventListener("beforeunload", (e) => { if (inSection() && !state.preview) e.preventDefault(); });

  // ---------------------------------------------------------------- admin preview

  // Uses the admin's Supabase session from /admin (same tab). The Worker forwards the token and the
  // database checks the admin allow-list; no attempt is created and no answers are sent.
  async function startPreview() {
    $("preview-banner").hidden = false;
    document.title = `Preview (not recorded) · ${document.title}`;
    let session = null;
    try { session = JSON.parse(sessionStorage.getItem(ADMIN_SESSION_KEY) || "null"); } catch { session = null; }
    if (!session || !session.access_token || Number(session.expires_at) - 60 < Date.now() / 1000) {
      message("Admin preview", "Sign in on the admin page (/admin) in this tab, then press \"Preview test\" there.");
      return;
    }
    const sections = [];
    try {
      let total = 1;
      for (let ord = 1; ord <= total; ord++) {
        const data = await api(`/api/preview?ord=${ord}`, { bearer: session.access_token });
        total = data.section.total;
        sections.push(data);
      }
    } catch (ex) {
      message("Admin preview", ex.message);
      return;
    }
    state.previewSections = sections;
    renderSection(state.previewSections.shift());
  }

  // ---------------------------------------------------------------- boot

  $("start-form").addEventListener("submit", onStart);
  $("answers-form").addEventListener("submit", (e) => { e.preventDefault(); submitSection(false); });

  if (state.preview) {
    startPreview();
    return;
  }
  bindAppLogin();

  if (state.token) {
    const pendingVoid = sessionStorage.getItem(VOID_KEY);
    if (pendingVoid) {
      fetch("/api/void", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${state.token}`, Accept: "application/json" },
        body: JSON.stringify({ reason: pendingVoid }),
        keepalive: true, credentials: "omit", cache: "no-store",
      }).finally(loadSection);
    } else {
      loadSection();
    }
  } else {
    show("view-intro");
    api("/api/config").then((cfg) => { state.config = cfg; renderTurnstile(); })
      .catch(() => { $("start-error").textContent = "Could not load the test. Please refresh."; $("start-error").hidden = false; });
  }
})();

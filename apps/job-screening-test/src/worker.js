// Cloudflare Worker for job-screening-test.cognaitive.in.
// Serves the static candidate page (/) and dashboard (/admin), and proxies the candidate API to
// Supabase RPCs. Answer keys and scoring never leave the database; this Worker only adds
// Turnstile, rate limiting, input validation and the gate secret the RPCs require.

const MAX_START_BYTES = 4 * 1024;
const MAX_SUBMIT_BYTES = 64 * 1024;
const MAX_VOID_BYTES = 1024;
const TOKEN_RE = /^[0-9a-f]{64}$/;
const SECTION_RE = /^[a-z]{2,20}$/;
const LINKEDIN_RE = /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/in\/[A-Za-z0-9_%-]{2,100}\/?$/;
const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

const ERRORS = {
  already_attempted: [409, "This email or phone number has already been used for the test. Only one attempt is allowed."],
  invalid_input: [400, "Please check your details and try again."],
  invalid_answer: [400, "Your answers could not be read. Please reload the page."],
  invalid_token: [401, "Your test session was not found. If you closed the tab, contact the hiring team."],
  attempt_closed: [409, "This test attempt is already finished."],
  attempt_voided: [409, "This test was voided because you left the tab or switched screens. You cannot continue or submit."],
  no_application: [403, "This test is unique to each applicant. Open the private link from your application page and use the same email you applied with."],
  link_expired: [403, "This screening link has expired. Links are valid for 5 days after you apply. If you already started the test, open your private application page to continue or view results. Questions: enquiry@cognaitive.in."],
  test_closed: [403, "The test is not open right now."],
  rate_limited: [429, "Too many attempts from your network. Please try again later."],
  forbidden: [503, "The test is temporarily unavailable."],
  turnstile_failed: [403, "Verification failed. Please refresh the page and try again."],
  not_ready: [503, "The test is not open yet. Please try again later."],
  bad_request: [400, "Bad request."],
  bad_origin: [403, "Requests must come from the test page."],
  too_large: [413, "Request too large."],
  too_many_requests: [429, "Too many requests. Please slow down."],
  admin_required: [401, "Your admin session has expired. Sign in again on the admin page."],
  not_admin: [403, "This account is not on the admin list."],
  not_found: [404, "Not found."],
  method_not_allowed: [405, "Method not allowed."],
  server_error: [500, "Something went wrong. Please try again."],
};

export default {
  async fetch(request, env, ctx) {
    let response;
    try {
      response = await route(request, env, ctx);
    } catch (err) {
      console.error("unhandled", err && err.stack ? err.stack : err);
      response = errorResponse("server_error");
    }
    return withSecurityHeaders(response, env, new URL(request.url).pathname);
  },
};

async function route(request, env, ctx) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/")) {
    if (request.method !== "GET" && request.method !== "HEAD") return errorResponse("method_not_allowed");
    return env.ASSETS.fetch(request);
  }

  const ip = request.headers.get("CF-Connecting-IP") || "local";
  if (!(await allow(env.RL_API, ip))) return errorResponse("too_many_requests");

  const key = `${request.method} ${url.pathname}`;
  switch (key) {
    case "GET /api/config":
      return json({
        turnstileSiteKey: env.TURNSTILE_SITE_KEY,
        supabaseUrl: env.SUPABASE_URL,
        supabaseKey: env.SUPABASE_PUBLISHABLE_KEY,
      });
    case "POST /api/start":
      if (!(await allow(env.RL_START, ip))) return errorResponse("too_many_requests");
      return start(request, env, ip);
    case "GET /api/section":
      return section(request, env);
    case "POST /api/submit":
      return submit(request, env, ctx);
    case "POST /api/void":
      return voidAttempt(request, env);
    case "GET /api/preview":
      return preview(request, env, url);
    default:
      return errorResponse(url.pathname.match(/^\/api\/(config|start|section|submit|void|preview)$/) ? "method_not_allowed" : "not_found");
  }
}

async function allow(limiter, ip) {
  if (!limiter) return true;
  const { success } = await limiter.limit({ key: ip });
  return success;
}

function sameOrigin(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = env.ALLOWED_ORIGINS.split(",").map((s) => s.trim());  return origin !== null && allowed.includes(origin);
}

async function readJson(request, maxBytes) {
  if (!(request.headers.get("Content-Type") || "").startsWith("application/json")) return { error: "bad_request" };
  const declared = Number(request.headers.get("Content-Length") || 0);
  if (declared > maxBytes) return { error: "too_large" };
  const text = await request.text();
  if (text.length > maxBytes) return { error: "too_large" };
  try {
    const body = JSON.parse(text);
    if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "bad_request" };
    return { body };
  } catch {
    return { error: "bad_request" };
  }
}

function bearerToken(request) {
  const m = (request.headers.get("Authorization") || "").match(/^Bearer ([0-9a-f]{64})$/);
  return m ? m[1] : null;
}

const str = (v, max) => (typeof v === "string" && v.length <= max ? v.trim() : null);

function cleanLinkedIn(raw) {
  if (!raw) return null;
  let u;
  try {
    u = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const out = `https://${u.hostname.toLowerCase()}${u.pathname}`;
  return LINKEDIN_RE.test(out) ? out : null;
}

function parseAppToken(raw) {
  if (!raw || typeof raw !== "string") return null;
  const m = raw.trim().toLowerCase().match(/[0-9a-f]{64}/);
  return m && TOKEN_RE.test(m[0]) ? m[0] : null;
}

async function start(request, env, ip) {
  if (!sameOrigin(request, env)) return errorResponse("bad_origin");
  const { body, error } = await readJson(request, MAX_START_BYTES);
  if (error) return errorResponse(error);

  const email = str(body.email, 254)?.toLowerCase();
  const linkedin = cleanLinkedIn(str(body.linkedin, 200)) || str(body.linkedin, 200);
  const turnstileToken = str(body.turnstileToken, 2048);
  const appToken = parseAppToken(body.appToken);
  const legacy = env.ALLOW_LEGACY_START === "true";
  if (!email || !EMAIL_RE.test(email) || body.consent !== true || !turnstileToken) {
    return errorResponse("invalid_input");
  }
  if (!appToken && !legacy) return errorResponse("no_application");

  let name = str(body.name, 100);
  let phone = str(body.phone, 25);
  if (!appToken) {
    if (!name || name.length < 2 || !phone || !/^\+?[0-9 ()-]{10,25}$/.test(phone) || !linkedin) {
      return errorResponse("invalid_input");
    }
  }

  if (!(await verifyTurnstile(env, turnstileToken, ip))) return errorResponse("turnstile_failed");

  const { data, error: rpcError } = await rpc(env, "js_start", {
    p_gate: env.GATE_SECRET,
    p_name: name || "Applicant",
    p_email: email,
    p_phone: phone || "00000000000",
    p_linkedin: linkedin || "",
    p_consent: true,
    p_ip_hash: await sha256Hex(`${env.GATE_SECRET}:${ip}`),
    p_user_agent: (request.headers.get("User-Agent") || "").slice(0, 300),
    p_app_token: appToken,
  });
  if (rpcError) return errorResponse(rpcError);
  return json({ token: data.token, resumed: !!data.resumed });
}

async function section(request, env) {
  const token = bearerToken(request);
  if (!token) return errorResponse("invalid_token");
  const { data, error } = await rpc(env, "js_current", { p_gate: env.GATE_SECRET, p_token: token });
  if (error) return errorResponse(error);
  return json(data);
}

async function submit(request, env, ctx) {
  if (!sameOrigin(request, env)) return errorResponse("bad_origin");
  const token = bearerToken(request);
  if (!token) return errorResponse("invalid_token");
  const { body, error } = await readJson(request, MAX_SUBMIT_BYTES);
  if (error) return errorResponse(error);
  if (typeof body.section !== "string" || !SECTION_RE.test(body.section) ||
      !body.answers || typeof body.answers !== "object" || Array.isArray(body.answers)) {
    return errorResponse("bad_request");
  }
  const telemetry = body.telemetry && typeof body.telemetry === "object" && !Array.isArray(body.telemetry) ? body.telemetry : {};
  const { data, error: rpcError } = await rpc(env, "js_submit", {
    p_gate: env.GATE_SECRET,
    p_token: token,
    p_section: body.section,
    p_answers: body.answers,
    p_telemetry: telemetry,
  });
  if (rpcError) return errorResponse(rpcError);
  // Best-effort: ask www to email a failed attempt. Skipped when EMAIL_HOOK_SECRET is unset
  // (live-e2e / local) so tests never mail real people. Cron on www covers misses.
  const rejectId = data && typeof data.rejectionApplicationId === "string" ? data.rejectionApplicationId : null;
  if (rejectId && ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(notifyRejection(env, rejectId));
  }
  return json(data);
}

/** Fire-and-forget hook to www. Never throws into the candidate response path. */
async function notifyRejection(env, applicationId) {
  try {
    const secret = env.EMAIL_HOOK_SECRET;
    const origin = (env.WWW_ORIGIN || "https://www.cognaitive.in").replace(/\/$/, "");
    if (!secret) return;
    await fetch(`${origin}/api/email/rejection`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
      body: JSON.stringify({ id: applicationId }),
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    console.error("rejection notify failed", err && err.message ? err.message : "unknown");
  }
}

const VOID_REASONS = new Set(["visibility_hidden", "window_blur", "pagehide"]);

async function voidAttempt(request, env) {
  if (!sameOrigin(request, env)) return errorResponse("bad_origin");
  const token = bearerToken(request);
  if (!token) return errorResponse("invalid_token");
  const { body, error } = await readJson(request, MAX_VOID_BYTES);
  if (error) return errorResponse(error);
  const reason = str(body.reason, 40);
  if (!reason || !VOID_REASONS.has(reason)) return errorResponse("invalid_input");
  const { data, error: rpcError } = await rpc(env, "js_void", {
    p_gate: env.GATE_SECRET,
    p_token: token,
    p_reason: reason,
  });
  if (rpcError) return errorResponse(rpcError);
  return json(data);
}

// Admin preview: the admin's Supabase access token is forwarded to the database, which verifies
// the JWT and the allow-list (js_admin_preview). Nothing is stored; no answer keys are returned.
async function preview(request, env, url) {
  const m = (request.headers.get("Authorization") || "").match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/);
  if (!m || m[1].length > 4096) return errorResponse("admin_required");
  const ord = Number(url.searchParams.get("ord"));
  if (!Number.isInteger(ord) || ord < 1 || ord > 20) return errorResponse("bad_request");
  const { data, error } = await rpc(env, "js_admin_preview", { p_ord: ord }, m[1]);
  if (error) return errorResponse(error);
  return json(data);
}

async function verifyTurnstile(env, token, ip) {
  const form = new FormData();
  form.append("secret", env.TURNSTILE_SECRET);
  form.append("response", token);
  if (ip !== "local") form.append("remoteip", ip);
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
  if (!res.ok) return false;
  const out = await res.json();
  if (!out.success) return false;
  const expectedHost = env.TURNSTILE_HOSTNAME;
  if (expectedHost && out.hostname !== expectedHost) return false;
  return !out.action || out.action === "start";
}

async function rpc(env, fn, args, userJwt) {
  const base = env.SUPABASE_REST_URL || `${env.SUPABASE_URL}/rest/v1`;
  const headers = { apikey: env.SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json", Accept: "application/json" };
  if (userJwt) headers.Authorization = `Bearer ${userJwt}`;
  const res = await fetch(`${base}/rpc/${fn}`, { method: "POST", headers, body: JSON.stringify(args) });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    // non-JSON error body
  }
  if (!res.ok) {
    const message = data && typeof data.message === "string" ? data.message : "";
    if (ERRORS[message]) return { error: message };
    if (data && (data.code === "PGRST202" || data.code === "42883")) return { error: "not_ready" };
    if (userJwt && (res.status === 401 || (data && /^PGRST30/.test(data.code || "")))) return { error: "admin_required" };
    console.error("rpc error", fn, res.status, data && data.code, message.slice(0, 200));
    return { error: "server_error" };
  }
  return { data };
}

async function sha256Hex(s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function errorResponse(code) {
  const [status, message] = ERRORS[code] || ERRORS.server_error;
  return json({ error: code, message }, status);
}

function withSecurityHeaders(response, env, pathname) {
  const res = new Response(response.body, response);
  const h = res.headers;
  const supabase = env.SUPABASE_URL || "";
  h.set(
    "Content-Security-Policy",
    [
      "default-src 'none'",
      "script-src 'self' https://challenges.cloudflare.com",
      "style-src 'self'",
      "img-src 'self' data:",
      "font-src 'self'",
      `connect-src 'self' ${supabase}`,
      "frame-src https://challenges.cloudflare.com",
      "frame-ancestors 'none'",
      "base-uri 'none'",
      "form-action 'self'",
    ].join("; "),
  );
  h.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
  h.set("X-Frame-Options", "DENY");
  h.set("X-Content-Type-Options", "nosniff");
  h.set("Referrer-Policy", "no-referrer");
  h.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  h.set("Cross-Origin-Opener-Policy", "same-origin");
  h.set("Cross-Origin-Resource-Policy", "same-origin");
  h.set("X-Robots-Tag", "noindex, nofollow");
  if (pathname.startsWith("/api/") || pathname.startsWith("/admin")) h.set("Cache-Control", "no-store");
  return res;
}

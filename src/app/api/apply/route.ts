import { after, NextResponse } from "next/server";
import { sendWelcomeEmail, storeEncryptedTrackingToken } from "@/lib/candidate-mail";
import { getGateSecret, getSupabaseServer } from "@/lib/supabase";
import { clientIp, ipHash, sameOrigin, verifyTurnstile } from "@/lib/request-guard";
import { INCOME_RANGES, RELATIONSHIPS, SCORE_TYPES } from "@/lib/candidate-forms";
import { screeningExpiresAt } from "@/lib/candidate-emails";

// Vercel caps request bodies at 4.5 MB, so resumes are limited to 4 MB.
const MAX_RESUME_BYTES = 4 * 1024 * 1024;

const RESUME_TYPES: Record<string, { mime: string; magic: number[] }> = {
  pdf: { mime: "application/pdf", magic: [0x25, 0x50, 0x44, 0x46] },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", magic: [0x50, 0x4b, 0x03, 0x04] },
  doc: { mime: "application/msword", magic: [0xd0, 0xcf, 0x11, 0xe0] },
};

const OS_VALUES = new Set(["windows", "macos", "linux", "no_preference"]);

const ERRORS: Record<string, [string, number]> = {
  invalid_input: ["Please check your details and try again.", 400],
  already_applied: ["You have already applied for this role with this email.", 409],
  rate_limited: ["Too many applications from your network. Please try again later.", 429],
  job_not_found: ["This role is no longer open.", 404],
};

function text(form: FormData, key: string, max: number) {
  const v = form.get(key);
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

const has = (options: readonly (readonly [string, string])[], v: string) => options.some(([o]) => o === v);

/** Stage 1 background fields (all required). Returns an error message for the candidate, or the profile. */
function readProfile(form: FormData) {
  const p = {
    degree: text(form, "qualDegree", 160),
    university: text(form, "qualUniversity", 160),
    college: text(form, "qualCollege", 160),
    year: Number(text(form, "qualYear", 4)),
    scoreType: text(form, "qualScoreType", 10),
    score: Number(text(form, "qualScore", 6)),
    city: text(form, "currentCity", 80),
    joinDate: text(form, "joinDate", 10),
    delhiOffice: text(form, "delhiOffice", 3),
    income: text(form, "householdIncome", 20),
  };
  const rel = form.getAll("familyRelationship").map((v) => String(v).trim());
  const occ = form.getAll("familyOccupation").map((v) => String(v).trim().slice(0, 100));
  const thisYear = new Date().getFullYear();
  const today = new Date().toISOString().slice(0, 10);

  if (p.degree.length < 2 || p.university.length < 2 || p.college.length < 2) {
    return "Please fill in your highest qualification, university / board and college.";
  }
  if (!Number.isInteger(p.year) || p.year < 1950 || p.year > thisYear + 6) return "Please enter a valid year of passing.";
  if (!has(SCORE_TYPES, p.scoreType) || !Number.isFinite(p.score) || p.score < 0 || p.score > (p.scoreType === "cgpa" ? 10 : 100)) {
    return "Please enter your percentage (0–100) or CGPA (0–10).";
  }
  if (p.city.length < 2) return "Please enter your current city.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.joinDate) || p.joinDate < today) return "Please choose the earliest date you can join (today or later).";
  if (p.delhiOffice !== "yes" && p.delhiOffice !== "no") return "Please tell us whether you can work from our New Delhi office for at least 3 months.";
  if (!has(INCOME_RANGES, p.income)) return "Please choose your household annual income range.";
  if (rel.length < 1 || rel.length > 12 || rel.length !== occ.length) return "Please add at least one family member.";
  if (rel.some((r) => !has(RELATIONSHIPS, r)) || occ.some((o) => o.length < 2)) {
    return "Please choose a relationship and enter an occupation for each family member.";
  }
  return {
    ...p,
    delhiOffice: p.delhiOffice === "yes",
    family: rel.map((relationship, i) => ({ relationship, occupation: occ[i] })),
  };
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  if (Number(req.headers.get("content-length") || 0) > MAX_RESUME_BYTES + 64_000) {
    return NextResponse.json({ error: "Resume must be 4 MB or smaller." }, { status: 413 });
  }

  const supabase = getSupabaseServer();
  const gate = getGateSecret();
  if (!supabase || !gate) {
    return NextResponse.json({ error: "Applications are temporarily unavailable. Please email us." }, { status: 503 });
  }

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Invalid submission." }, { status: 400 });
  if (text(form, "website", 200)) return NextResponse.json({ ok: true, screeningUrl: null });

  const job = text(form, "job", 80);
  const name = text(form, "name", 120);
  const email = text(form, "email", 320);
  const phone = text(form, "phone", 20);
  const linkedin = text(form, "linkedin", 300);
  const resumeUrl = text(form, "resumeUrl", 500);
  const note = text(form, "note", 2000);
  const os = text(form, "os", 20);
  const consent = form.get("consent") === "on" || form.get("consent") === "true";
  const declared = form.get("declaration") === "on" || form.get("declaration") === "true";

  if (!job || name.length < 2 || !/^[^\s@<>",;:]+@[^\s@<>",;:]+\.[^\s@<>",;:]+$/.test(email) || !phone || !consent) {
    return NextResponse.json({ error: "Please fill in your name, email, phone and consent." }, { status: 400 });
  }
  if (!OS_VALUES.has(os)) {
    return NextResponse.json({ error: "Please choose your preferred operating system." }, { status: 400 });
  }
  const profile = readProfile(form);
  if (typeof profile === "string") return NextResponse.json({ error: profile }, { status: 400 });
  if (!declared) return NextResponse.json({ error: "Please confirm that your details are true." }, { status: 400 });
  if (linkedin && !/^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/\S+$/i.test(linkedin)) {
    return NextResponse.json({ error: "LinkedIn must be a https://linkedin.com/... link." }, { status: 400 });
  }
  if (resumeUrl && !/^https:\/\/\S+$/.test(resumeUrl)) {
    return NextResponse.json({ error: "Resume link must start with https://." }, { status: 400 });
  }

  const file = form.get("resume");
  let resume: { ext: string; bytes: Uint8Array } | null = null;
  if (file instanceof File && file.size > 0) {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const type = RESUME_TYPES[ext];
    if (!type) return NextResponse.json({ error: "Resume must be a PDF, DOC or DOCX file." }, { status: 400 });
    if (file.size > MAX_RESUME_BYTES) return NextResponse.json({ error: "Resume must be 4 MB or smaller." }, { status: 413 });
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!type.magic.every((b, i) => bytes[i] === b)) {
      return NextResponse.json({ error: "That file doesn't look like a valid PDF, DOC or DOCX." }, { status: 400 });
    }
    resume = { ext, bytes };
  }
  if (!resume && !resumeUrl) {
    return NextResponse.json({ error: "Please upload your resume or share a link to it." }, { status: 400 });
  }

  const ip = clientIp(req);
  if (!(await verifyTurnstile(text(form, "turnstileToken", 2048), ip, "apply"))) {
    return NextResponse.json({ error: "Please complete the verification and try again." }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("site_submit_application", {
    p_gate: gate,
    p_job_slug: job,
    p_name: name,
    p_email: email,
    p_phone: phone,
    p_linkedin: linkedin || null,
    p_resume_url: resumeUrl || null,
    p_resume_ext: resume?.ext ?? null,
    p_note: note || null,
    p_consent: consent,
    p_ip_hash: ipHash(ip, gate),
    p_user_agent: req.headers.get("user-agent")?.slice(0, 300) ?? null,
    p_os: os,
    p_profile: profile,
    p_declared: declared,
  });
  if (error) {
    const known = ERRORS[error.message];
    if (known) return NextResponse.json({ error: known[0] }, { status: known[1] });
    console.error("[apply] rpc failed:", error.code, error.message);
    return NextResponse.json({ error: "Something went wrong. Please try again or email us." }, { status: 500 });
  }

  const result = data as { id: string; resumePath: string | null; screeningUrl: string | null; trackingToken: string | null };
  let warning: string | undefined;
  if (resume && result.resumePath) {
    const { error: upErr } = await supabase.storage
      .from("job-resumes")
      .upload(result.resumePath, resume.bytes, { contentType: RESUME_TYPES[resume.ext].mime, upsert: false });
    if (upErr) {
      console.error("[apply] resume upload failed:", upErr.message);
      warning = "Your application was saved, but the resume upload failed. Please email your resume to enquiry@cognaitive.in.";
    }
  }

  const { id, trackingToken, screeningUrl } = result;
  const expiresAt = screeningExpiresAt().toISOString();
  // Store encrypted token before the response returns; welcome email runs after so it never delays apply.
  if (trackingToken) {
    after(async () => {
      await storeEncryptedTrackingToken(supabase, gate, id, trackingToken);
      await sendWelcomeEmail(supabase, gate, id, trackingToken, screeningUrl);
    });
  }

  const trackingPath = result.trackingToken ? `/applications/${result.trackingToken}` : null;
  return NextResponse.json({
    ok: true,
    screeningUrl: result.screeningUrl,
    trackingPath,
    expiresAt,
    warning,
  });
}

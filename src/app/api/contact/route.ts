import { NextResponse } from "next/server";
import { getGateSecret, getSupabaseServer } from "@/lib/supabase";
import { sendEnquiryAlert } from "@/lib/mailer";
import { isEnquiryType } from "@/lib/enquiries";
import { clientIp, ipHash, sameOrigin, verifyTurnstile } from "@/lib/request-guard";

function clean(value: unknown, max = 5000) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }
  if (Number(req.headers.get("content-length") || 0) > 20_000) {
    return NextResponse.json({ error: "Message is too long." }, { status: 413 });
  }
  const raw = await req.json().catch(() => ({}));

  // Honeypot: real users never see or fill this field.
  if (clean(raw.website)) return NextResponse.json({ ok: true });

  const name = clean(raw.name, 200);
  const email = clean(raw.email, 320);
  const company = clean(raw.company, 200);
  const message = clean(raw.message, 5000);
  const enquiryType = clean(raw.enquiryType, 20);

  if (!name || !email || !message) {
    return NextResponse.json({ error: "Please fill in your name, email and message." }, { status: 400 });
  }
  if (!isEnquiryType(enquiryType)) {
    return NextResponse.json({ error: "Please choose what your message is about." }, { status: 400 });
  }
  if (!/^[^\s@<>",;:]+@[^\s@<>",;:]+\.[^\s@<>",;:]+$/.test(email)) {
    return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
  }

  const ip = clientIp(req);
  if (!(await verifyTurnstile(clean(raw.turnstileToken, 2048), ip, "contact"))) {
    return NextResponse.json({ error: "Please complete the verification and try again." }, { status: 400 });
  }

  // 1) Persist the enquiry in Supabase (gated RPC; rate-limited per IP in the database).
  const supabase = getSupabaseServer();
  const gate = getGateSecret();
  if (supabase && gate) {
    const { error } = await supabase.rpc("site_submit_enquiry", {
      p_gate: gate,
      p_name: name,
      p_email: email,
      p_company: company,
      p_message: message,
      p_enquiry_type: enquiryType,
      p_ip_hash: ipHash(ip, gate),
    });
    if (error) {
      if (error.message === "rate_limited") {
        return NextResponse.json({ error: "Too many messages from your network. Please try again later." }, { status: 429 });
      }
      if (error.message === "invalid_input") {
        return NextResponse.json({ error: "Please check your details and try again." }, { status: 400 });
      }
      console.error("[contact] supabase insert failed:", error.code, error.message);
      return NextResponse.json(
        { error: "Something went wrong saving your message. Please email us directly." },
        { status: 500 },
      );
    }
  } else {
    // No DB configured yet: log so the form still works during setup.
    console.info("[contact] new lead (Supabase not configured):", { name, email, company });
  }

  // 2) Best-effort email notification (never blocks a saved lead).
  await sendEnquiryAlert({ name, email, company, message, type: enquiryType });

  return NextResponse.json({ ok: true });
}

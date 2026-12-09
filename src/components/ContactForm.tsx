"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { CheckCircle2, Loader2, Send } from "lucide-react";
import { NeonButton } from "@/components/ui";
import { Turnstile } from "@/components/Turnstile";
import { ENQUIRY_TYPES } from "@/lib/enquiries";

type State = "idle" | "loading" | "success" | "error";

const field =
  "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder-white/35 outline-none transition-colors focus:border-cyan/60";

export function ContactForm() {
  const [state, setState] = useState<State>("idle");
  const [error, setError] = useState("");
  const [token, setToken] = useState("");
  const [resetKey, setResetKey] = useState(0);
  const [enquiryType, setEnquiryType] = useState("");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) {
      setError("Please complete the verification.");
      setState("error");
      return;
    }
    setState("loading");
    setError("");
    const data = { ...Object.fromEntries(new FormData(e.currentTarget)), turnstileToken: token };
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Failed to send.");
      setState("success");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send.");
      setState("error");
      setResetKey((k) => k + 1);
    }
  }

  if (state === "success") {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        className="flex flex-col items-center justify-center gap-3 rounded-2xl glass p-12 text-center"
      >
        <CheckCircle2 className="text-emerald-400" size={40} />
        <h3 className="font-display text-xl font-semibold">Message sent</h3>
        <p className="text-sm text-white/60">Thanks for reaching out. We&apos;ll get back to you shortly.</p>
      </motion.div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <input name="name" required placeholder="Your name" className={field} />
        <input name="email" type="email" required placeholder="Email" className={field} />
      </div>
      <input name="company" placeholder="Company (optional)" className={field} />
      <div>
        <select
          name="enquiryType" required defaultValue="" aria-label="What is this about?"
          onChange={(e) => setEnquiryType(e.target.value)} className={field}
        >
          <option value="" disabled>What is this about?</option>
          {ENQUIRY_TYPES.map((t) => (
            <option key={t.value} value={t.value} className="bg-neutral-900">{t.label}</option>
          ))}
        </select>
        {enquiryType === "careers" && (
          <p className="mt-2 text-xs text-white/55">
            Applying for a role? Use the <Link href="/jobs" className="text-cyan hover:underline">Jobs page</Link>.
          </p>
        )}
      </div>
      <textarea name="message" required rows={5} maxLength={5000} placeholder="What are you looking to build?" className={field} />
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      <Turnstile action="contact" onToken={setToken} resetKey={resetKey} />
      {state === "error" && <p className="text-sm text-red-400">{error}</p>}
      <NeonButton type="submit" className="w-full sm:w-auto">
        {state === "loading" ? (
          <>
            <Loader2 size={16} className="animate-spin" /> Sending
          </>
        ) : (
          <>
            Send message <Send size={15} />
          </>
        )}
      </NeonButton>
    </form>
  );
}

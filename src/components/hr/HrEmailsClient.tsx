"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, LogOut, Mail, RefreshCw } from "lucide-react";
import { AdminAuth } from "@/components/admin/AdminAuth";
import { GlassCard, NeonButton } from "@/components/ui";
import { HrShell } from "@/components/hr/HrShell";
import { HrStatusBadge } from "@/components/hr/HrStatusBadge";
import { OFFER_STATUSES, parseAdminApplications, type HrAppRow } from "@/lib/hr/applications";
import { getSupabaseBrowser } from "@/lib/supabase-browser";

export function HrEmailsClient() {
  return <AdminAuth>{(email) => <Page email={email} />}</AdminAuth>;
}

function Page({ email }: { email: string }) {
  const supabase = getSupabaseBrowser()!;
  const [rows, setRows] = useState<HrAppRow[]>([]);
  const [busyId, setBusyId] = useState<string>("");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error: e } = await supabase.rpc("site_admin_data");
    if (e) {
      setError(e.message);
      setRows([]);
    } else {
      setRows(parseAdminApplications(data).filter((a) => OFFER_STATUSES.has(a.status) || a.status === "rejected"));
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    void load();
  }, [load]);

  async function authHeader() {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ? { Authorization: `Bearer ${data.session.access_token}` } : null;
  }

  async function sendPortalInvite(id: string) {
    setBusyId(id);
    setMsg("");
    setError("");
    const h = await authHeader();
    if (!h) {
      setError("Session expired.");
      setBusyId("");
      return;
    }
    const res = await fetch("/api/hr/portal-invite", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...h },
      body: JSON.stringify({ applicationId: id }),
    });
    const json = (await res.json().catch(() => ({}))) as { sent?: boolean; error?: string };
    setBusyId("");
    if (!res.ok) setError(json.error || "Failed.");
    else {
      setMsg(json.sent ? "Portal invite emailed." : "Invite created; email not sent (mailer).");
      await load();
    }
  }

  async function sendOffer(id: string) {
    setBusyId(id);
    setMsg("");
    setError("");
    const h = await authHeader();
    if (!h) {
      setError("Session expired.");
      setBusyId("");
      return;
    }
    const res = await fetch("/api/hr/offer-email", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...h },
      body: JSON.stringify({ applicationId: id, includePortalInvite: true }),
    });
    const json = (await res.json().catch(() => ({}))) as { sent?: boolean; error?: string };
    setBusyId("");
    if (!res.ok) setError(json.error || "Failed.");
    else setMsg(json.sent ? "Offer + invite emailed." : "Request ok; email not sent (mailer).");
  }

  async function sendRejection(id: string) {
    setBusyId(id);
    setMsg("");
    setError("");
    const h = await authHeader();
    if (!h) {
      setError("Session expired.");
      setBusyId("");
      return;
    }
    const res = await fetch("/api/email/rejection", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...h },
      body: JSON.stringify({ id }),
    });
    const json = (await res.json().catch(() => ({}))) as { sent?: boolean; error?: string };
    setBusyId("");
    if (!res.ok) setError(json.error || "Failed.");
    else setMsg(json.sent ? "Rejection email sent." : "No rejection email sent (not eligible or mailer).");
  }

  async function sendLoginReady(id: string) {
    setBusyId(id);
    setMsg("");
    setError("");
    const h = await authHeader();
    if (!h) {
      setError("Session expired.");
      setBusyId("");
      return;
    }
    const res = await fetch("/api/hr/portal-login-ready", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...h },
      body: JSON.stringify({ applicationId: id }),
    });
    const json = (await res.json().catch(() => ({}))) as { sent?: boolean; error?: string };
    setBusyId("");
    if (!res.ok) setError(json.error || "Failed.");
    else setMsg(json.sent ? "Employee login email sent." : "Request ok; email not sent (mailer).");
  }

  async function linkPortalUser(id: string) {
    setBusyId(id);
    setMsg("");
    setError("");
    const { error: e } = await supabase.rpc("site_admin_link_portal_user", { p_id: id });
    setBusyId("");
    if (e) {
      const m = e.message || "";
      setError(
        m.includes("no_auth_user") || m.includes("P0002")
          ? "No Auth user with that email. Create email/password user in Supabase Auth first."
          : m || "Could not link.",
      );
      return;
    }
    setMsg("Portal Auth user linked to this application.");
    await load();
  }

  return (
    <HrShell
      title="Emails"
      lede="Send portal password invites, offer notices, and rejection updates from one place."
      actions={
        <div className="flex items-center gap-2 text-sm text-white/50">
          <span className="hidden sm:inline">{email}</span>
          <button type="button" onClick={() => void load()} className="rounded-full p-2 hover:bg-white/10" aria-label="Refresh">
            <RefreshCw size={16} />
          </button>
          <button type="button" onClick={() => void supabase.auth.signOut()} className="rounded-full p-2 hover:bg-white/10" aria-label="Sign out">
            <LogOut size={16} />
          </button>
        </div>
      }
    >
      {(error || msg) && (
        <p role="alert" className={`mb-4 text-sm ${error ? "text-red-400" : "text-emerald-300"}`}>
          {error || msg}
        </p>
      )}
      <GlassCard className="overflow-hidden p-0">
        {loading ? (
          <div className="flex justify-center p-10">
            <Loader2 className="animate-spin text-white/50" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[800px] text-left text-sm text-white/75">
              <thead>
                <tr className="border-b border-white/10 text-xs uppercase tracking-wide text-white/40">
                  <th className="px-4 py-3 font-medium">Candidate</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Portal</th>
                  <th className="px-4 py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-white/5">
                    <td className="px-4 py-3">
                      <div className="text-white">{r.name}</div>
                      <div className="text-xs text-white/40">{r.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <HrStatusBadge status={r.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-white/55">
                      {r.authUserId ? "account linked" : r.portalInviteSentAt ? "invite sent" : "no invite"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        <NeonButton
                          type="button"
                          className="px-3 py-1.5 text-xs"
                          disabled={busyId === r.id || !["offered", "offer_accepted", "joined"].includes(r.status)}
                          onClick={() => void sendPortalInvite(r.id)}
                        >
                          {busyId === r.id ? <Loader2 size={12} className="animate-spin" /> : <Mail size={12} />} Portal invite
                        </NeonButton>
                        <NeonButton
                          type="button"
                          variant="ghost"
                          className="px-3 py-1.5 text-xs"
                          disabled={busyId === r.id || !["offered", "offer_accepted", "joined"].includes(r.status)}
                          onClick={() => void linkPortalUser(r.id)}
                        >
                          Link account
                        </NeonButton>
                        <NeonButton
                          type="button"
                          variant="ghost"
                          className="px-3 py-1.5 text-xs"
                          disabled={busyId === r.id || !r.authUserId}
                          onClick={() => void sendLoginReady(r.id)}
                        >
                          Employee login
                        </NeonButton>
                        <NeonButton
                          type="button"
                          variant="ghost"
                          className="px-3 py-1.5 text-xs"
                          disabled={busyId === r.id || r.stipendInr == null}
                          onClick={() => void sendOffer(r.id)}
                        >
                          Offer email
                        </NeonButton>
                        <NeonButton
                          type="button"
                          variant="ghost"
                          className="px-3 py-1.5 text-xs"
                          disabled={busyId === r.id}
                          onClick={() => void sendRejection(r.id)}
                        >
                          Rejection
                        </NeonButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>
    </HrShell>
  );
}

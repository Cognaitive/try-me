/** Map site_admin_data applications into Cognaitive HR people views (live, no demo seed). */

export type HrAppRow = {
  id: string;
  name: string;
  email: string;
  jobTitle: string;
  status: string;
  offerAcceptedAt: string | null;
  documentCount: number;
  verification: { submittedAt: string; locked: boolean } | null;
  employmentEndedAt: string | null;
  createdAt?: string;
  statusChangedAt?: string | null;
  stipendInr?: number | null;
  offerHtml?: string | null;
  offerUpdatedAt?: string | null;
  workspaceEmail?: string | null;
  workspaceStatus?: string | null;
  workspaceNotes?: string | null;
  authUserId?: string | null;
  portalInviteSentAt?: string | null;
  portalInviteExpiresAt?: string | null;
  hasPortalInvite?: boolean;
};

export const PEOPLE_STATUSES = new Set(["offered", "offer_accepted", "joined", "offer_declined"]);
export const ONBOARDING_STATUSES = new Set(["offered", "offer_accepted"]);
export const OFFER_STATUSES = new Set(["shortlisted", "offered", "offer_accepted", "joined"]);
export const ACTIVE_JOINED = (a: HrAppRow) => a.status === "joined" && !a.employmentEndedAt;

export function todayIsoIst() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function parseAdminApplications(data: unknown): HrAppRow[] {
  return ((data as { applications?: HrAppRow[] })?.applications ?? []) as HrAppRow[];
}

export function suggestWorkspaceLocal(name: string, email: string) {
  const base = (name || email.split("@")[0] || "team").toLowerCase();
  const local = base
    .replace(/[^a-z0-9.]+/g, ".")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 40);
  return `${local || "team"}@cognaitive.in`;
}

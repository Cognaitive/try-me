import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { CheckCircle2, Circle, CircleDot, CircleMinus, ExternalLink } from "lucide-react";
import type { ReactNode } from "react";
import { GlassCard, GradientText, NeonButton } from "@/components/ui";
import { AcceptOffer, CandidateLogin, Documents, SessionBar, StageForm } from "@/components/CandidateStages";
import { OfferLetterPreview } from "@/components/hr/OfferLetterPreview";
import { getApplicationStatus, type ApplicationStatus } from "@/lib/applications";
import { SESSION_COOKIE, getCandidateData, type CandidateData } from "@/lib/candidate";
import { clientIp } from "@/lib/request-guard";
import { siteConfig } from "@/lib/site-config";
import { formatInr } from "@/lib/hr/money";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your application",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type StepState = "done" | "current" | "upcoming" | "closed";
type Step = { title: string; state: StepState; detail: ReactNode };

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(
    new Date(iso),
  );

const ORDER = ["review", "shortlisted", "offered", "offer_accepted", "joined"] as const;

function buildSteps(s: ApplicationStatus): Step[] {
  const open = s.stage !== "closed" && s.stage !== "declined";
  const at = s.stage === "closed" ? -1 : s.stage === "declined" ? ORDER.indexOf("offered") : ORDER.indexOf(s.stage);
  const scr = s.screening;
  const screening: Step =
    scr.state === "completed"
      ? { title: "Screening test", state: "done", detail: `Completed on ${formatDate(scr.completedAt)}` }
      : scr.state === "not_required"
        ? { title: "Screening test", state: "done", detail: "Not required for this role" }
        : at > 0
          ? { title: "Screening test", state: "done", detail: "No longer needed - you've moved to the next step" }
          : {
            title: "Screening test",
            state: open ? "current" : "upcoming",
            detail: (
              <>
                {scr.state === "in_progress" ? "In progress - continue from your unique login." : "Not started"}
                {open && s.screeningUrl && (
                  <span className="mt-3 block">
                    <span className="block text-white/55">
                      This login is unique to your application. Confirm the email you applied with. Leaving the test tab voids the attempt.
                      This screening link expires on {formatDate(s.expiresAt)}.
                    </span>
                    <NeonButton href={s.screeningUrl} external className="mt-3 px-5 py-2.5">
                      {scr.state === "in_progress" ? "Continue the screening test" : "Log in and take the screening test"}{" "}
                      <ExternalLink size={15} />
                    </NeonButton>
                  </span>
                )}
                {open && !s.screeningUrl && scr.state === "not_started" && (
                  <span className="mt-3 block text-white/55">
                    The screening link for this application has expired (valid for 5 days after you applied).
                  </span>
                )}
              </>
            ),
          };

  const pending = open ? "Pending" : "-";
  return [
    { title: "Applied", state: "done", detail: `Applied on ${formatDate(s.appliedAt)}` },
    screening,
    s.stage === "review"
      ? { title: "Under review", state: "current", detail: "Our team is reviewing your application." }
      : { title: "Under review", state: "done", detail: "Reviewed" },
    s.stage === "shortlisted"
      ? {
          title: "Shortlisted for interview",
          state: "current",
          detail: "You've been shortlisted. We'll contact you to arrange an interview. Meanwhile, please add your references below.",
        }
      : at > 1
        ? { title: "Shortlisted for interview", state: "done", detail: "Shortlisted" }
        : { title: "Shortlisted for interview", state: "upcoming", detail: pending },
    s.stage === "offered"
      ? { title: "Offer", state: "current", detail: "We've made you an offer. Accept it below once you've read it." }
      : s.stage === "offer_accepted" || s.stage === "joined"
        ? { title: "Offer", state: "done", detail: "You accepted the offer." }
        : s.stage === "declined"
          ? { title: "Offer", state: "closed", detail: "You declined the offer." }
          : { title: "Offer", state: "upcoming", detail: pending },
    s.stage === "closed"
      ? {
          title: "Not moving forward",
          state: "closed",
          detail:
            "Thank you for your interest in Cogn'AI'tive and for the time you put into your application. We won't be taking it further this time, but we'd be glad to see you apply for future roles.",
        }
      : s.stage === "offer_accepted"
        ? { title: "Background verification", state: "current", detail: "Please complete the verification form and upload your documents below." }
        : s.stage === "joined"
          ? { title: "Joined", state: "done", detail: "Welcome to Cogn'AI'tive." }
          : s.stage === "declined"
            ? { title: "Decision", state: "closed", detail: "Application closed. Thank you for considering us." }
            : { title: "Decision", state: "upcoming", detail: "Pending" },
  ];
}

const icons: Record<StepState, ReactNode> = {
  done: <CheckCircle2 size={22} className="text-emerald-400" aria-label="Done" />,
  current: <CircleDot size={22} className="text-cyan" aria-label="Current step" />,
  upcoming: <Circle size={22} className="text-white/25" aria-label="Upcoming" />,
  closed: <CircleMinus size={22} className="text-white/60" aria-label="Closed" />,
};

function NextSteps({ token, data }: { token: string; data: CandidateData }) {
  const refs = data.references ?? null;
  const ver = data.verification ?? null;
  return (
    <div className="mt-8 space-y-6">
      <SessionBar />
      {data.stage === "offered" && (
        <GlassCard className="p-6 sm:p-8">
          <h2 className="font-display text-xl font-semibold">Your offer</h2>
          <p className="mt-2 text-sm text-white/60">
            Read the letter below. Accept only when you are ready. You have not accepted yet.
            {data.stipendInr != null ? ` Monthly stipend: ${formatInr(data.stipendInr)}.` : ""}
          </p>
          {data.offerHtml ? (
            <div className="mt-5">
              <OfferLetterPreview html={data.offerHtml} />
            </div>
          ) : (
            <p className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-100/90">
              Your offer letter is being prepared. If this stays empty, email {siteConfig.email}.
            </p>
          )}
          <div className="mt-6">
            <AcceptOffer token={token} />
          </div>
        </GlassCard>
      )}
      {(data.stage === "offer_accepted" || data.stage === "joined") && (
        <>
          <GlassCard className="p-6 sm:p-8">
            <h2 className="font-display text-xl font-semibold">HR joining pack &amp; background verification</h2>
            <p className="mt-2 text-sm leading-relaxed text-white/60">
              Complete personal, identity, address and bank details for joining and background checks. We use them through our hiring / HR
              team and, where needed, a background verification agency or the police. Aadhaar: last 4 digits only.
              {ver ? ` Submitted on ${formatDate(ver.submittedAt)}.` : ""}
            </p>
            <div className="mt-6">
              <StageForm
                stage={3} token={token} endpoint="/api/applications/verification" withConsent
                saved={ver ? { ...ver.details, identity: { ...(ver.details.identity as object), aadhaarLast4: ver.aadhaarLast4 } } : null}
                onFile={ver ? {
                  "identity.pan": ver.has.pan, "identity.passportNo": ver.has.passport,
                  "identity.voterId": ver.has.voterId, "identity.drivingLicence": ver.has.dl,
                } : {}}
                locked={Boolean(ver?.locked)} submitted={Boolean(ver)} submitLabel="Submit verification details"
              />
            </div>
          </GlassCard>
          <GlassCard className="p-6 sm:p-8">
            <h2 className="font-display text-xl font-semibold">Joining documents</h2>
            <p className="mt-2 text-sm text-white/60">
              Private uploads for HR review (photo, address, masked Aadhaar, PAN, education, bank proof, and related files).
            </p>
            <div className="mt-4">
              <Documents token={token} docs={data.documents ?? []} details={ver?.details ?? null} locked={Boolean(ver?.locked)} />
            </div>
          </GlassCard>
        </>
      )}
      <GlassCard className="p-6 sm:p-8">
        <h2 className="font-display text-xl font-semibold">References &amp; previous employment</h2>
        <p className="mt-2 text-sm text-white/60">
          {refs ? `Submitted on ${formatDate(refs.submittedAt)}. You can edit until our team reviews it.` : "Submit once; you can edit until our team reviews it."}
        </p>
        <div className="mt-6">
          <StageForm
            stage={2} token={token} endpoint="/api/applications/references"
            saved={refs?.details ?? null} onFile={{ "employment.uan": Boolean(refs?.hasUan) }}
            locked={Boolean(refs?.locked)} submitted={Boolean(refs)} submitLabel="Submit references"
          />
        </div>
      </GlassCard>
    </div>
  );
}

export default async function ApplicationStatusPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ip = clientIp({ headers: await headers() });
  const lookup = await getApplicationStatus(token, ip);
  if (lookup.kind === "not_found") notFound();

  const later =
    lookup.kind === "found" &&
    !lookup.status.expired &&
    ["shortlisted", "offered", "offer_accepted", "joined"].includes(lookup.status.stage);
  const session = later ? (await cookies()).get(SESSION_COOKIE)?.value ?? null : null;
  const data = later ? await getCandidateData(token, session, ip) : null;

  return (
    <div className="mx-auto max-w-3xl px-5 py-16 sm:px-6">
      <p className="text-sm uppercase tracking-wider text-white/45">Application progress</p>
      {lookup.kind === "rate_limited" ? (
        <GlassCard className="mt-6 p-6 sm:p-8">
          <p className="text-white/75">Too many requests from your network. Please try again in a little while.</p>
        </GlassCard>
      ) : lookup.status.expired ? (
        <>
          <h1 className="mt-3 break-words font-display text-3xl font-semibold tracking-tight sm:text-4xl">
            <GradientText>{lookup.status.jobTitle}</GradientText>
          </h1>
          <p className="mt-3 text-sm text-white/60">Applied on {formatDate(lookup.status.appliedAt)}</p>
          <GlassCard className="mt-8 p-6 sm:p-8">
            <h2 className="font-display text-xl font-semibold">This link has expired</h2>
            <p className="mt-3 text-sm leading-relaxed text-white/65">
              Your private application link and screening login were valid for 5 full days after you applied
              (until {formatDate(lookup.status.expiresAt)}). After that you cannot start a new screening attempt.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-white/65">
              If you already started or submitted the test before the deadline, or if our team has moved your
              application forward, contact us and we can help you continue.
            </p>
            <p className="mt-3 text-sm text-white/55">
              Questions? Email{" "}
              <a href={`mailto:${siteConfig.email}`} className="text-cyan hover:underline">
                {siteConfig.email}
              </a>{" "}
              from the address you applied with.
            </p>
          </GlassCard>
        </>
      ) : (
        <>
          <h1 className="mt-3 break-words font-display text-3xl font-semibold tracking-tight sm:text-4xl">
            <GradientText>{lookup.status.jobTitle}</GradientText>
          </h1>
          <p className="mt-3 text-sm text-white/60">Applied on {formatDate(lookup.status.appliedAt)}</p>
          {lookup.status.screening.state !== "not_required" && lookup.status.screening.state !== "completed" && (
            <p className="mt-2 text-sm text-white/55">
              This screening link expires on {formatDate(lookup.status.expiresAt)}.
            </p>
          )}

          <GlassCard className="mt-8 p-6 sm:p-8">
            <ol className="space-y-0">
              {buildSteps(lookup.status).map((step, i, all) => (
                <li key={step.title} className="relative flex gap-4 pb-7 last:pb-0">
                  {i < all.length - 1 && (
                    <span aria-hidden className="absolute left-[10px] top-7 bottom-1 w-px bg-white/10" />
                  )}
                  <span className="relative shrink-0">{icons[step.state]}</span>
                  <div className="min-w-0">
                    <h2
                      className={
                        step.state === "upcoming" ? "font-medium text-white/45" : "font-medium text-white"
                      }
                    >
                      {step.title}
                    </h2>
                    <div className="mt-1 text-sm leading-relaxed text-white/65">{step.detail}</div>
                  </div>
                </li>
              ))}
            </ol>
          </GlassCard>

          {later && !data && (
            <GlassCard className="mt-8 p-6 sm:p-8">
              <CandidateLogin token={token} />
            </GlassCard>
          )}
          {data && <NextSteps token={token} data={data} />}
        </>
      )}

      <div className="mt-8 space-y-2 text-sm text-white/50">
        <p>Keep this link private. Personal details you add after shortlisting are shown only after you confirm your email.</p>
        <p>
          Lost your link or have a question? Email{" "}
          <a href={`mailto:${siteConfig.email}`} className="text-white/75 underline underline-offset-2 hover:text-white">
            {siteConfig.email}
          </a>
          .{" "}
          Privacy requests:{" "}
          <a href={`mailto:${siteConfig.grievanceEmail}`} className="text-white/75 underline underline-offset-2 hover:text-white">
            {siteConfig.grievanceEmail}
          </a>
          .
        </p>
      </div>
    </div>
  );
}

import { getVercelOidcToken } from "@vercel/oidc";
import { buildCandidateMime, unsubscribeUrls, type RenderedEmail } from "@/lib/candidate-emails";
import { signUnsubscribe, unsubscribeSecret } from "@/lib/email-unsubscribe";
import { ENQUIRY_TYPES } from "@/lib/enquiries";
import { singleLine } from "@/lib/request-guard";

// Keyless Gmail sending: Vercel OIDC -> Google STS (workload identity federation) -> signJwt as the
// site-mailer service account -> domain-wide-delegated token for SENDER -> Gmail API.
// Sender and From are fixed here. Recipients are the enquiry inbox, or a candidate's address as stored on their
// application (looked up by id on the server), so no route can email an address taken from a request.
// See docs/email-sending.md.
const SENDER = "parthsagar@cognaitive.in";
const FROM = "Cognaitive <enquiry@cognaitive.in>";
const ENQUIRY_INBOX = "enquiry@cognaitive.in";
// ENQUIRY_INBOX is an alias of SENDER, so messages.send would be a self-send that Gmail files under
// Sent only. Inserting with INBOX/UNREAD puts the alert in the inbox and needs no send permission.
const GMAIL_INSERT_SCOPE = "https://www.googleapis.com/auth/gmail.insert";
// Candidate emails go to external addresses, so they need a real send.
const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
const TIMEOUT_MS = 8000;

async function post(step: string, url: string, init: RequestInit): Promise<Record<string, string>> {
  const res = await fetch(url, { method: "POST", ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) {
    throw new Error(`${step} failed: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  }
  return res.json();
}

// Reused within one warm function instance (e.g. a reminder batch); tokens live 1 hour.
const tokenCache = new Map<string, { token: string; until: number }>();

async function gmailAccessToken(scope: string): Promise<string | null> {
  const cached = tokenCache.get(scope);
  if (cached && cached.until > Date.now()) return cached.token;

  const projectNumber = process.env.GCP_PROJECT_NUMBER;
  const pool = process.env.GCP_WIF_POOL_ID;
  const provider = process.env.GCP_WIF_PROVIDER_ID;
  const serviceAccount = process.env.GCP_MAILER_SA_EMAIL;
  if (!projectNumber || !pool || !provider || !serviceAccount) return null;

  const federated = await post("sts", "https://sts.googleapis.com/v1/token", {
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      grantType: "urn:ietf:params:oauth:grant-type:token-exchange",
      audience: `//iam.googleapis.com/projects/${projectNumber}/locations/global/workloadIdentityPools/${pool}/providers/${provider}`,
      scope: "https://www.googleapis.com/auth/cloud-platform",
      requestedTokenType: "urn:ietf:params:oauth:token-type:access_token",
      subjectTokenType: "urn:ietf:params:oauth:token-type:jwt",
      subjectToken: await getVercelOidcToken(),
    }),
  });

  const iat = Math.floor(Date.now() / 1000);
  const signed = await post(
    "signJwt",
    `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(serviceAccount)}:signJwt`,
    {
      headers: { "content-type": "application/json", authorization: `Bearer ${federated.access_token}` },
      body: JSON.stringify({
        payload: JSON.stringify({
          iss: serviceAccount,
          sub: SENDER,
          scope,
          aud: "https://oauth2.googleapis.com/token",
          iat,
          exp: iat + 600,
        }),
      }),
    },
  );

  const delegated = await post("oauth token", "https://oauth2.googleapis.com/token", {
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: signed.signedJwt,
    }),
  });
  tokenCache.set(scope, { token: delegated.access_token, until: Date.now() + 5 * 60_000 });
  return delegated.access_token;
}

/**
 * Sends a fixed-template email to a candidate's stored application address, with one-click unsubscribe
 * bound to that application. Never throws; returns whether it was sent. Logs carry no address or token.
 */
export async function sendCandidateEmail(applicationId: string, to: string, email: (unsubscribeUrl: string) => RenderedEmail): Promise<boolean> {
  try {
    const secret = unsubscribeSecret();
    if (!secret) {
      console.info("[mail] EMAIL_UNSUBSCRIBE_SECRET not configured; skipping candidate email.");
      return false;
    }
    const urls = unsubscribeUrls(signUnsubscribe(applicationId, secret));
    const mime = buildCandidateMime(to, email(urls.page), urls.oneClick);
    if (!mime) {
      console.error("[mail] candidate email skipped: stored address failed validation.");
      return false;
    }
    const token = await gmailAccessToken(GMAIL_SEND_SCOPE);
    if (!token) {
      console.info("[mail] Gmail sending not configured; skipping candidate email.");
      return false;
    }
    await post("gmail send", "https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ raw: Buffer.from(mime, "utf8").toString("base64url") }),
    });
    return true;
  } catch (err) {
    const msg = (err instanceof Error ? err.message : String(err)).replace(/[^\s"'<>@]+@[^\s"'<>@]+/g, "<address>");
    console.error("[mail] candidate email failed:", msg);
    return false;
  }
}

/** Emails a new-enquiry alert to the enquiry inbox. Never throws; returns whether it was sent. */
export async function sendEnquiryAlert(enquiry: {
  name: string;
  email: string;
  company: string;
  message: string;
  type?: string;
}): Promise<boolean> {
  try {
    const token = await gmailAccessToken(GMAIL_INSERT_SCOPE);
    if (!token) {
      console.info("[mail] Gmail sending not configured; skipping enquiry alert.");
      return false;
    }

    const replyTo = singleLine(enquiry.email);
    // Only labels from the fixed map reach the Subject header, never raw input.
    const typeLabel = ENQUIRY_TYPES.find((t) => t.value === enquiry.type)?.label;
    const subject = typeLabel ? `New website enquiry - ${typeLabel}` : "New website enquiry";
    const body = `${typeLabel ? `Type: ${typeLabel}\n` : ""}Name: ${enquiry.name}\nEmail: ${enquiry.email}\nCompany: ${enquiry.company || "-"}\n\n${enquiry.message}\n`;
    const mime = [
      `From: ${FROM}`,
      `To: ${ENQUIRY_INBOX}`,
      ...(/^[^\s@<>",;:]+@[^\s@<>",;:]+\.[^\s@<>",;:]+$/.test(replyTo) ? [`Reply-To: ${replyTo}`] : []),
      `Subject: ${subject}`,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      Buffer.from(body, "utf8").toString("base64").replace(/.{76}/g, "$&\r\n"),
    ].join("\r\n");

    await post("gmail insert", "https://gmail.googleapis.com/gmail/v1/users/me/messages", {
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        raw: Buffer.from(mime, "utf8").toString("base64url"),
        labelIds: ["INBOX", "UNREAD"],
      }),
    });
    return true;
  } catch (err) {
    console.error("[mail] enquiry alert failed (lead was still saved):", err instanceof Error ? err.message : String(err));
    return false;
  }
}

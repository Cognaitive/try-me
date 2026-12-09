/** Default internship offer HTML. Placeholders filled in the admin Offers editor. */

export function defaultOfferHtml(v: {
  name: string;
  email: string;
  jobTitle: string;
  stipendInr: number;
  offerDate?: string;
  joiningDate?: string;
  reportingManager?: string;
}) {
  const stipend = new Intl.NumberFormat("en-IN").format(v.stipendInr);
  const offerDate = v.offerDate || new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  const manager = v.reportingManager || "Parth Sagar, Founder";
  const joining = v.joiningDate || "[JOINING_DATE]";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Offer - Cogn'AI'tive - ${escape(v.name)}</title>
  <style>
    body { font-family: Georgia, "Times New Roman", serif; max-width: 720px; margin: 2rem auto; padding: 0 1.25rem 3rem; color: #111; line-height: 1.45; font-size: 15px; }
    h1 { font-size: 1.45rem; margin: 0 0 0.25rem; }
    h2 { font-size: 1.05rem; margin: 1.6rem 0 0.5rem; border-bottom: 1px solid #ccc; padding-bottom: 0.2rem; }
    .meta { color: #333; margin-bottom: 1.25rem; }
    table { width: 100%; border-collapse: collapse; margin: 0.75rem 0; }
    th, td { text-align: left; vertical-align: top; padding: 0.35rem 0.5rem; border-bottom: 1px solid #e2e2e2; }
    th { width: 32%; color: #444; font-weight: 600; }
    ul { padding-left: 1.2rem; }
    .note { font-size: 0.9rem; color: #444; }
  </style>
</head>
<body>
  <h1>Internship Offer Letter</h1>
  <p class="meta">
    <strong>Date:</strong> ${escape(offerDate)}<br />
    Cogn'AI'tive (cognaitive.in), New Delhi, India<br />
    enquiry@cognaitive.in · complain@cognaitive.in
  </p>
  <p>
    <strong>To:</strong> ${escape(v.name)}<br />
    <strong>Email:</strong> ${escape(v.email)}
  </p>
  <p>We are pleased to offer you an internship with Cogn'AI'tive on the terms below.</p>
  <h2>1. Role and stipend</h2>
  <table>
    <tr><th>Role</th><td>${escape(v.jobTitle)}</td></tr>
    <tr><th>Engagement</th><td>Full-time internship (on-site)</td></tr>
    <tr><th>Stipend</th><td>Rs. ${escape(stipend)} per month</td></tr>
    <tr><th>Location</th><td>New Delhi office (on-site)</td></tr>
    <tr><th>Joining date</th><td>${escape(joining)}</td></tr>
    <tr><th>Reporting to</th><td>${escape(manager)}</td></tr>
  </table>
  <p class="note">This is an internship offer, not a permanent employment contract. Stipend is paid monthly for time worked, subject to applicable tax deductions and joining formalities.</p>
  <h2>2. Confidentiality, non-compete, and client work</h2>
  <ul>
    <li><strong>Non-disclosure.</strong> During and after the internship you must not disclose Cogn'AI'tive confidential information (client data, source code, credentials, internal documents, unpublished product plans) to anyone outside Cogn'AI'tive without written permission.</li>
    <li><strong>Secrets and personal data.</strong> Do not commit secrets, API keys, passwords, or personal data of clients or candidates into git or any public channel. Use environment variables and approved secret stores only.</li>
    <li><strong>Non-compete (during the internship).</strong> While you are engaged with Cogn'AI'tive you will not, without written permission, work for or advise another business that competes with Cogn'AI'tive products or services you are working on.</li>
    <li><strong>Non-compete (after the internship).</strong> For three (3) months after your last day, you will not start or join a venture that copies Cogn'AI'tive products you worked on by using confidential knowledge from this internship. Ordinary employment elsewhere in the industry is allowed.</li>
    <li><strong>No work for Cogn'AI'tive clients.</strong> During the internship and for six (6) months after your last day, you will not provide services (paid or unpaid) to Cogn'AI'tive clients you learned about through this internship, or solicit those clients away from Cogn'AI'tive, without written permission.</li>
    <li><strong>Outside work.</strong> Tell your reporting manager before taking other paid work that could conflict with Cogn'AI'tive duties, clients, or confidential information.</li>
    <li><strong>Company property.</strong> Devices, accounts, and repositories remain Cogn'AI'tive property. Return access and materials on your last day.</li>
  </ul>
  <h2>3. Documents</h2>
  <p>After you accept, open your private application link, complete background verification, and upload the required joining documents.</p>
  <h2>4. Acceptance</h2>
  <p>Accept or decline from your application page. Portal login (set password) will be sent separately so you can view onboarding and payslips.</p>
  <p class="sign">For Cogn'AI'tive<br /><br />Parth Sagar<br />Founder</p>
</body>
</html>`;
}

function escape(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

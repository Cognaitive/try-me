import type { Metadata } from "next";
import { Reveal } from "@/components/Reveal";
import { GlassCard, GradientText, SectionHeading } from "@/components/ui";
import { createPageMetadata } from "@/lib/seo";
import { siteConfig } from "@/lib/site-config";
import { FAMILY_PURPOSE } from "@/lib/candidate-forms";

export const metadata: Metadata = createPageMetadata({
  title: "Privacy notice",
  description:
    "How Cogn'AI'tive collects, uses, stores and deletes personal data from job applications, the screening test and the contact form.",
  path: "/privacy",
});

// Must match site.config.retention_months in the database.
const RETENTION_MONTHS = 12;

const sections: { title: string; items: string[] }[] = [
  {
    title: "Who we are",
    items: [
      `Cogn'AI'tive (cognaitive.in), New Delhi, India, decides why and how the personal data described here is used. Grievance officer (privacy requests and complaints): ${siteConfig.grievanceEmail}. General enquiries: ${siteConfig.email}.`,
    ],
  },
  {
    title: "What we collect",
    items: [
      "Job applications (everyone who applies): your name, email, phone number, LinkedIn link (optional), resume (file or link), any note you add, your preferred operating system for work, your highest qualification (degree, university / board, college, year of passing and percentage or CGPA), current city, the earliest date you can join, whether you can work from our New Delhi office for at least 3 months, your household annual income range, the relationship and occupation of your family members (no names, ages or individual incomes), and your declaration that these details are true.",
      "Screening test: the email you log in with, your answers, scores, time taken, test activity (leaving the tab or window, paste and copy counts) and the reason if an attempt was voided.",
      "After you are shortlisted (only then): two professional references (name, designation, organisation, phone or email, how they know you, years known) and your most recent employment (employer and location, designation, employee ID, dates, reason for leaving, reporting manager / HR contact, and optionally your EPFO UAN), or that you are a fresher.",
      "After you accept an offer (only then), for background and police verification and joining: your full legal and any previous name, parents' and spouse's names, date of birth, gender, marital status, nationality, place of birth, phone numbers and personal email; the last 4 digits of your Aadhaar (never the full number), PAN, and passport, voter ID and driving licence numbers if you have them; your current, permanent and previous (last 5 years) addresses with the nearest police station and a landlord / neighbour or local contact; whether immediate family members hold government, defence, police, judiciary or politically exposed roles; your qualification's roll / registration number; identification marks, height, weight and blood group; any arrests, convictions, pending FIRs or court cases; two local non-relative references; bank account holder name, bank name, account type, account number, IFSC and optional branch (for stipend or salary); and copies of your photo, address proofs, masked Aadhaar, PAN, education certificates, passport (optional), past employment proofs and cancelled cheque or bank passbook.",
      "Contact form: your name, email, company (optional), enquiry type (what your message is about) and message.",
      "Security data: your IP address is stored only as a keyed one-way hash (used for rate limiting), plus your browser's user-agent string. Private application links and sign-in sessions are stored only as one-way hashes.",
    ],
  },
  {
    title: "Why we use it",
    items: [
      "To assess your application for the role you applied for, contact you about it, and run a fair, one-attempt screening test.",
      `Family income range and family members' occupations: ${FAMILY_PURPOSE}. They are not used for any other purpose.`,
      "References and previous employment (after shortlisting), and the verification details and documents (after you accept an offer): background and police verification for employment.",
      "To reply to your enquiry.",
      "To keep the forms safe from spam and abuse.",
      "We process this data on the basis of the consent you give on each form, including a separate declaration and authorisation for background and police verification. We do not sell it or share it for advertising.",
    ],
  },
  {
    title: "Who can see it",
    items: [
      "Only our hiring team, signed in to admin dashboards restricted to an allow-list of named accounts.",
      "Background and police verification details and documents are shared only with our designated background verification agencies or law enforcement authorities, as you authorise in the verification declaration, and only to verify them.",
      "Service providers who host it for us under their own security terms: Supabase (database and file storage), Vercel (website hosting), Cloudflare (screening-test hosting and the Turnstile bot check) and Google Workspace (our email). They may process data outside India.",
      "Nothing is shown publicly. Your private application page shows your role, dates and a coarse stage, never scores. The details you add after shortlisting appear there only after you confirm the email you applied with.",
    ],
  },
  {
    title: "How long we keep it",
    items: [
      `Job applications (including the background details on the application form), resumes and screening-test results are deleted automatically ${RETENTION_MONTHS} months after you apply, or earlier if you ask us to.`,
      "References, previous employment, background and police verification details and uploaded documents: if you are not hired (your application is not taken forward at any stage, you decline or withdraw from an offer, or you do not join), they are deleted 90 days after that decision.",
      `If you join us, your application, references, verification details and documents are kept for as long as you work with us and deleted ${RETENTION_MONTHS} months after your employment ends.`,
      "Contact-form enquiries are kept only as long as needed to respond and follow up, and are deleted on request.",
    ],
  },
  {
    title: "Emails we send",
    items: [
      `Application confirmation: right after you apply, an email to the address you applied with, containing your private application link and, where the role has one, your screening-test login. Those links expire 5 full days after you apply (created_at + 5 days). After that you cannot start a new screening attempt; if you already started or submitted before then, you can still view your progress on your application page.`,
      "Screening reminder: if the role has a screening test and you have not started it about 3 days after applying, one reminder email. It includes your private links when we can reconstruct them securely, otherwise it asks you to open the confirmation email or write to enquiry@cognaitive.in.",
      "Application update: if we are not moving forward (including after a screening test that does not meet the pass mark, or when your application is marked rejected), one polite email saying so, with a link to future openings. It does not include your score or test details.",
      "Deletion reminder: about 30 days before we delete your application, or your references and verification details and documents, one email with the date. We send it from enquiry@cognaitive.in and do not add tracking pixels.",
      `To opt out, use the unsubscribe link in any of these emails or write to ${siteConfig.email} with the subject "unsubscribe". Opting out stops these emails only; your data is still deleted on the schedule above.`,
    ],
  },
  {
    title: "Your rights",
    items: [
      "Access a summary of the personal data we hold about you and how it is used.",
      "Correct, complete or update it.",
      "Erase it. We delete your application, resume, test results, references, verification details and documents from our systems.",
      "Withdraw consent at any time. This stops further processing; it does not affect processing already done. Withdrawing during hiring means we can no longer consider your application.",
      "Nominate another person to exercise these rights on your behalf in case of death or incapacity.",
      `To use any of these rights, email ${siteConfig.grievanceEmail} from the address you used. If you are not satisfied with our response, you may complain to the Data Protection Board of India.`,
    ],
  },
  {
    title: "Security",
    items: [
      "Data is encrypted in transit (HTTPS). Database tables are not reachable with public keys; every read or write goes through checked server functions.",
      "PAN, passport, voter ID, driving licence and UAN numbers are additionally encrypted before storage with a key held only by our web server; each time the hiring team views one, it is logged. Uploaded documents are stored in a private bucket and opened only through links that expire after 60 seconds.",
      "Private links are random 256-bit tokens; we store only their hashes and never send them to analytics or third parties.",
      "This service is meant for people aged 18 or over.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-4xl px-5 py-16 sm:px-6">
      <Reveal>
        <SectionHeading
          eyebrow="Privacy"
          title={<>Privacy <GradientText>notice</GradientText></>}
          subtitle="Written to align with India's Digital Personal Data Protection Act, 2023. Last updated 13 November 2026."
        />
      </Reveal>
      <div className="mt-10 space-y-5">
        {sections.map((s) => (
          <Reveal key={s.title}>
            <GlassCard className="p-6 sm:p-8">
              <h2 className="font-display text-xl font-semibold">{s.title}</h2>
              <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-relaxed text-white/70">
                {s.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </GlassCard>
          </Reveal>
        ))}
      </div>
    </div>
  );
}

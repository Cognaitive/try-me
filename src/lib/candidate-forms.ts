// Field definitions for the staged candidate flow. Shared by the candidate forms (rendering), the API
// routes (validation) and the admin dashboard (labels). Values are plain strings; yes/no is "yes" | "no".

export type Row = Record<string, string>;
export type FormValues = Record<string, Row | Row[]>;
type When = (all: FormValues, row: Row) => boolean;

export type Field = {
  key: string;
  label: string;
  type: "text" | "textarea" | "email" | "tel" | "contact" | "date" | "month" | "number" | "select" | "yesno";
  optional?: boolean;
  showWhen?: When;
  options?: readonly (readonly [string, string])[];
  min?: number;
  max?: number;
  pattern?: RegExp;
  patternHint?: string;
  hint?: string;
  /** Encrypted on the server; never sent back to the browser. */
  sensitive?: boolean;
  upper?: boolean;
};

export type Group = {
  key: string;
  title: string;
  note?: string;
  fields: Field[];
  repeat?: { min: number; max: number; item: string };
  showWhen?: (all: FormValues) => boolean;
};

export type FormSpec = { groups: Group[]; check?: (all: FormValues) => string | null };

// ---------------------------------------------------------------- stage 1 (application form)

export const INCOME_RANGES = [
  ["below_5l", "Below ₹5,00,000"],
  ["5l_10l", "₹5,00,000 – ₹10,00,000"],
  ["10l_25l", "₹10,00,001 – ₹25,00,000"],
  ["above_25l", "Above ₹25,00,000"],
] as const;

export const RELATIONSHIPS = [
  ["father", "Father"],
  ["mother", "Mother"],
  ["spouse", "Spouse"],
  ["brother", "Brother"],
  ["sister", "Sister"],
  ["son", "Son"],
  ["daughter", "Daughter"],
  ["guardian", "Guardian"],
  ["grandparent", "Grandparent"],
  ["other", "Other"],
] as const;

export const SCORE_TYPES = [
  ["percent", "Percentage"],
  ["cgpa", "CGPA (out of 10)"],
] as const;

export const FAMILY_PURPOSE = "to understand the candidate's background as part of hiring";

export type Profile = {
  degree: string;
  university: string;
  college: string;
  year: number;
  scoreType: "percent" | "cgpa";
  score: number;
  city: string;
  joinDate: string;
  delhiOffice: boolean;
  income: string;
  family: { relationship: string; occupation: string }[];
  declaredAt: string;
};

export const label = (options: readonly (readonly [string, string])[], value: string | null | undefined) =>
  options.find(([v]) => v === value)?.[1] ?? value ?? "";

// ---------------------------------------------------------------- shared option lists

const YES = (key: string): When => (_all, row) => row[key] === "yes";
const NO = (key: string): When => (_all, row) => row[key] === "no";

const GENDERS = [["male", "Male"], ["female", "Female"], ["other", "Other"]] as const;
const MARITAL = [["single", "Single"], ["married", "Married"], ["other", "Other"]] as const;
const OWNERSHIP = [
  ["owned", "Self / family owned"],
  ["rented", "Rented"],
  ["pg", "Paying guest (PG) / hostel"],
  ["company", "Company provided"],
] as const;
const BLOOD_GROUPS = [
  ["A+", "A+"], ["A-", "A−"], ["B+", "B+"], ["B-", "B−"], ["AB+", "AB+"], ["AB-", "AB−"], ["O+", "O+"], ["O-", "O−"],
  ["unknown", "Don't know"],
] as const;

const PIN = { pattern: /^[1-9][0-9]{5}$/, patternHint: "a 6-digit PIN code" };

// ---------------------------------------------------------------- stage 2 (after shortlisting)

const notFresher = (all: FormValues) => (all.employment as Row | undefined)?.fresher === "no";

export const STAGE2: FormSpec = {
  groups: [
    {
      key: "references",
      title: "Professional references",
      note: "Two people who know your work (a manager, professor or colleague), not relatives.",
      repeat: { min: 2, max: 2, item: "Reference" },
      fields: [
        { key: "name", label: "Full name", type: "text", max: 120 },
        { key: "designation", label: "Designation", type: "text", max: 120 },
        { key: "organisation", label: "Organisation", type: "text", max: 160 },
        { key: "contact", label: "Phone or email", type: "contact", max: 320 },
        { key: "relationship", label: "How they know you", type: "text", max: 120, hint: "e.g. former manager, project guide" },
        { key: "yearsKnown", label: "Years known", type: "number", min: 0, max: 60 },
      ],
    },
    {
      key: "employment",
      title: "Previous employment",
      note: "Your most recent employer. Choose “Yes, I'm a fresher” if you have not worked before.",
      fields: [
        { key: "fresher", label: "Are you a fresher (no previous employment)?", type: "yesno",
          options: [["yes", "Yes, I'm a fresher"], ["no", "No, I have worked before"]] },
        { key: "employer", label: "Last employer", type: "text", max: 160, showWhen: NO("fresher") },
        { key: "location", label: "Location", type: "text", max: 120, showWhen: NO("fresher") },
        { key: "designation", label: "Designation", type: "text", max: 120, showWhen: NO("fresher") },
        { key: "employeeId", label: "Employee ID", type: "text", max: 60, showWhen: NO("fresher"), optional: true },
        { key: "from", label: "From", type: "date", showWhen: NO("fresher") },
        { key: "to", label: "To", type: "date", showWhen: NO("fresher") },
        { key: "reason", label: "Reason for leaving", type: "textarea", max: 500, showWhen: NO("fresher") },
        { key: "managerName", label: "Reporting manager / HR name", type: "text", max: 120, showWhen: NO("fresher") },
        { key: "managerDesignation", label: "Their designation", type: "text", max: 120, showWhen: NO("fresher") },
        { key: "managerContact", label: "Their phone or email", type: "contact", max: 320, showWhen: NO("fresher") },
        { key: "uan", label: "EPFO UAN (optional)", type: "text", optional: true, sensitive: true, showWhen: NO("fresher"),
          pattern: /^[0-9]{12}$/, patternHint: "12 digits", hint: "Stored encrypted." },
      ],
    },
  ],
  check: (all) => {
    const e = all.employment as Row | undefined;
    if (notFresher(all) && e?.from && e?.to && e.from > e.to) return "Previous employment: “From” must be before “To”.";
    return null;
  },
};

// ---------------------------------------------------------------- stage 3 (after offer acceptance)

const permanentDiffers = (_all: FormValues, row: Row) => row.sameAsCurrent === "no";

export const STAGE3: FormSpec = {
  groups: [
    {
      key: "personal",
      title: "Personal details",
      fields: [
        { key: "legalName", label: "Full legal name (as on PAN / passport)", type: "text", max: 120 },
        { key: "previousName", label: "Any previous / maiden name", type: "text", max: 120, optional: true },
        { key: "fatherName", label: "Father's full name", type: "text", max: 120 },
        { key: "motherName", label: "Mother's full name", type: "text", max: 120 },
        { key: "maritalStatus", label: "Marital status", type: "select", options: MARITAL },
        { key: "spouseName", label: "Spouse's full name", type: "text", max: 120, showWhen: (_a, r) => r.maritalStatus === "married" },
        { key: "dob", label: "Date of birth", type: "date" },
        { key: "gender", label: "Gender", type: "select", options: GENDERS },
        { key: "nationality", label: "Nationality", type: "text", max: 60 },
        { key: "placeOfBirth", label: "Place of birth (city, state)", type: "text", max: 120 },
        { key: "mobile", label: "Mobile number", type: "tel" },
        { key: "altMobile", label: "Alternate / emergency contact number", type: "tel" },
        { key: "personalEmail", label: "Personal email", type: "email", max: 320 },
      ],
    },
    {
      key: "identity",
      title: "Identity details",
      note: "PAN, passport, voter ID and driving licence numbers are encrypted before they are stored. For Aadhaar, give only the last 4 digits — never the full number.",
      fields: [
        { key: "aadhaarLast4", label: "Aadhaar — last 4 digits only", type: "text", pattern: /^[0-9]{4}$/,
          patternHint: "exactly the last 4 digits (never the full 12-digit number)" },
        { key: "pan", label: "PAN", type: "text", sensitive: true, upper: true, pattern: /^[A-Z]{5}[0-9]{4}[A-Z]$/,
          patternHint: "10 characters, e.g. ABCDE1234F" },
        { key: "passportNo", label: "Passport number (if any)", type: "text", optional: true, sensitive: true, upper: true,
          pattern: /^[A-Z0-9]{6,12}$/, patternHint: "6–12 letters/digits" },
        { key: "passportExpiry", label: "Passport valid until", type: "date", optional: true },
        { key: "voterId", label: "Voter ID (EPIC) number (if any)", type: "text", optional: true, sensitive: true, upper: true,
          pattern: /^[A-Z0-9]{6,20}$/, patternHint: "6–20 letters/digits" },
        { key: "drivingLicence", label: "Driving licence number (if any)", type: "text", optional: true, sensitive: true, upper: true,
          pattern: /^[A-Z0-9 -]{6,20}$/, patternHint: "6–20 letters/digits" },
      ],
    },
    {
      key: "currentAddress",
      title: "Current residential address",
      fields: [
        { key: "address", label: "House / flat no., building, street, area, landmark", type: "textarea", max: 400 },
        { key: "cityDistrict", label: "City / district", type: "text", max: 80 },
        { key: "state", label: "State", type: "text", max: 60 },
        { key: "pin", label: "PIN code", type: "text", ...PIN },
        { key: "policeStation", label: "Nearest police station", type: "text", max: 120 },
        { key: "from", label: "Living here since", type: "month" },
        { key: "ownership", label: "Residence type", type: "select", options: OWNERSHIP },
        { key: "contactName", label: "Landlord / neighbour name", type: "text", max: 120,
          hint: "Needed for local police field verification." },
        { key: "contactPhone", label: "Landlord / neighbour mobile", type: "tel" },
      ],
    },
    {
      key: "permanentAddress",
      title: "Permanent address",
      fields: [
        { key: "sameAsCurrent", label: "Is your permanent address the same as your current address?", type: "yesno" },
        { key: "address", label: "House / flat no., street, village / town, area", type: "textarea", max: 400, showWhen: permanentDiffers },
        { key: "cityDistrict", label: "City / district", type: "text", max: 80, showWhen: permanentDiffers },
        { key: "state", label: "State", type: "text", max: 60, showWhen: permanentDiffers },
        { key: "pin", label: "PIN code", type: "text", ...PIN, showWhen: permanentDiffers },
        { key: "policeStation", label: "Nearest police station", type: "text", max: 120, showWhen: permanentDiffers },
        { key: "years", label: "Years at this address", type: "number", min: 0, max: 100, showWhen: permanentDiffers },
        { key: "contactName", label: "Local contact person", type: "text", max: 120, showWhen: permanentDiffers },
        { key: "contactPhone", label: "Local contact phone", type: "tel", showWhen: permanentDiffers },
      ],
    },
    {
      key: "previousAddresses",
      title: "Previous addresses (last 5 years)",
      note: "Required if you have lived at your current address for less than 5 years.",
      repeat: { min: 0, max: 5, item: "Previous address" },
      fields: [
        { key: "address", label: "Complete address with city, state and PIN", type: "textarea", max: 400 },
        { key: "policeStation", label: "Nearest police station", type: "text", max: 120 },
        { key: "from", label: "From", type: "month" },
        { key: "to", label: "To", type: "month" },
      ],
    },
    {
      key: "family",
      title: "Family affiliations",
      fields: [
        { key: "govtAffiliation", type: "yesno",
          label: "Are any immediate family members employed in Government, Defence, Police, Judiciary, or politically exposed roles?" },
        { key: "details", label: "Name, relation, department and designation", type: "textarea", max: 800, showWhen: YES("govtAffiliation") },
      ],
    },
    {
      key: "education",
      title: "Education",
      fields: [
        { key: "rollNumber", label: "Roll / registration number of your highest qualification", type: "text", max: 60 },
      ],
    },
    {
      key: "physical",
      title: "Identification marks (for the police verification record)",
      fields: [
        { key: "mark1", label: "Visible identification mark 1", type: "text", max: 200, hint: "e.g. mole, scar or birthmark on face, neck or hands" },
        { key: "mark2", label: "Visible identification mark 2", type: "text", max: 200, optional: true },
        { key: "heightCm", label: "Height (cm)", type: "number", min: 50, max: 250 },
        { key: "weightKg", label: "Weight (kg)", type: "number", min: 20, max: 300 },
        { key: "bloodGroup", label: "Blood group", type: "select", options: BLOOD_GROUPS },
      ],
    },
    {
      key: "legal",
      title: "Criminal, civil and litigation history",
      fields: [
        { key: "arrested", type: "yesno",
          label: "Have you ever been arrested, prosecuted, kept under detention, bound down, or fined/convicted by any court of law in India or abroad?" },
        { key: "pending", type: "yesno",
          label: "Is any FIR, police investigation, criminal case, or civil litigation currently pending against you in any police station or court?" },
        { key: "caseDetails", label: "FIR / case no., police station / court, sections and current status", type: "textarea", max: 1500,
          showWhen: (_a, r) => r.arrested === "yes" || r.pending === "yes" },
      ],
    },
    {
      key: "localReferences",
      title: "Local references",
      note: "Two people who are not relatives and live in your current city (for the police field inquiry).",
      repeat: { min: 2, max: 2, item: "Local reference" },
      fields: [
        { key: "name", label: "Full name", type: "text", max: 120 },
        { key: "occupation", label: "Occupation", type: "text", max: 120 },
        { key: "address", label: "Complete residential address", type: "textarea", max: 400 },
        { key: "mobile", label: "Mobile number", type: "tel" },
        { key: "yearsKnown", label: "Years known", type: "number", min: 0, max: 80 },
      ],
    },
    {
      key: "bank",
      title: "Bank details for stipend / salary",
      note: "Used only to pay your stipend or salary. Upload a cancelled cheque or first page of the passbook under Documents.",
      fields: [
        { key: "accountHolder", label: "Account holder name (as on bank records)", type: "text", max: 120 },
        { key: "bankName", label: "Bank name", type: "text", max: 120 },
        { key: "accountType", label: "Account type", type: "select", options: [
          ["savings", "Savings"],
          ["current", "Current"],
        ] },
        { key: "accountNumber", label: "Account number", type: "text", max: 30, pattern: /^[0-9]{9,18}$/,
          patternHint: "9–18 digits, no spaces" },
        { key: "ifsc", label: "IFSC", type: "text", upper: true, pattern: /^[A-Z]{4}0[A-Z0-9]{6}$/,
          patternHint: "11 characters, e.g. HDFC0001234" },
        { key: "branch", label: "Branch (city / locality)", type: "text", max: 120, optional: true },
      ],
    },
  ],
  check: (all) => {
    const cur = all.currentAddress as Row;
    const perm = all.permanentAddress as Row;
    const prev = (all.previousAddresses as Row[]) ?? [];
    const fiveYearsAgo = new Date();
    fiveYearsAgo.setFullYear(fiveYearsAgo.getFullYear() - 5);
    if (cur?.from && cur.from > fiveYearsAgo.toISOString().slice(0, 7) && prev.length === 0 && perm?.sameAsCurrent === "yes") {
      return "You have lived at your current address for less than 5 years: add your previous address(es).";
    }
    if (prev.some((p) => p.from > p.to)) return "Previous addresses: “From” must be before “To”.";
    return null;
  },
};

export const BGV_DECLARATION =
  "I hereby solemnly declare that all statements, personal details and supporting documents provided in this form are true, complete and accurate to the best of my knowledge and belief. In accordance with applicable data protection laws, I voluntarily authorise Cogn'AI'tive, its hiring / human resources team, and its designated third-party background verification agencies or law enforcement authorities to verify my identity, residential addresses, educational credentials, employment history, and criminal / court records. I understand that any falsification, misrepresentation or deliberate omission of facts may result in the immediate withdrawal of my employment offer or termination of my services without notice.";

// ---------------------------------------------------------------- stage 3 documents

export const DOCUMENT_KINDS: { kind: string; label: string; hint: string; required: (v: FormValues | null) => boolean }[] = [
  { kind: "photo", label: "Recent passport-size colour photograph", hint: "White background, taken within the last 6 months.", required: () => true },
  { kind: "address_current", label: "Current address proof", hint: "Registered rent agreement, or an electricity / water / gas bill less than 3 months old.", required: () => true },
  { kind: "aadhaar_masked", label: "Masked Aadhaar copy", hint: "Must show only the last 4 digits. Download it from the UIDAI website (“masked Aadhaar”). Do not upload an unmasked copy.", required: () => true },
  { kind: "address_permanent", label: "Permanent address proof", hint: "Only if different from your current address.",
    required: (v) => (v?.permanentAddress as Row | undefined)?.sameAsCurrent === "no" },
  { kind: "pan", label: "PAN card copy", hint: "Clear, legible, self-attested copy.", required: () => true },
  { kind: "education", label: "Highest education marksheet and degree / provisional certificate", hint: "", required: () => true },
  { kind: "passport", label: "Passport copy (first and last pages)", hint: "Optional — only if you have a passport.", required: () => false },
  { kind: "employment", label: "Past employment proofs", hint: "Relieving letter, experience letter and last 3 payslips. Not needed for freshers.",
    required: (v) => (v?.employment as Row | undefined)?.fresher === "no" },
  { kind: "bank_passbook", label: "Cancelled cheque or bank passbook (first page)", hint: "Must show account holder name, account number and IFSC.", required: () => true },
];

export const DOCUMENT_TYPES: Record<string, { mime: string; magic: number[] }> = {
  pdf: { mime: "application/pdf", magic: [0x25, 0x50, 0x44, 0x46] },
  jpg: { mime: "image/jpeg", magic: [0xff, 0xd8, 0xff] },
  png: { mime: "image/png", magic: [0x89, 0x50, 0x4e, 0x47] },
};
export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;

// ---------------------------------------------------------------- validation

const AADHAAR_LIKE = /(^|[^0-9])[0-9]{4}[\s-]?[0-9]{4}[\s-]?[0-9]{4}([^0-9]|$)/;

function validDate(s: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function checkField(f: Field, raw: string): string | null {
  const v = raw;
  const max = f.max ?? (f.type === "textarea" ? 1000 : 200);
  if (v.length > max && f.type !== "number") return `must be at most ${max} characters`;
  switch (f.type) {
    case "email":
      if (!/^[^\s@<>",;:]+@[^\s@<>",;:]+\.[^\s@<>",;:]+$/.test(v)) return "must be a valid email";
      break;
    case "tel":
      if (!/^\+?[0-9 ()-]{8,20}$/.test(v) || v.replace(/\D/g, "").length < 8) return "must be a valid phone number";
      break;
    case "contact":
      if (!/^[^\s@<>",;:]+@[^\s@<>",;:]+\.[^\s@<>",;:]+$/.test(v) && !(/^\+?[0-9 ()-]{8,20}$/.test(v) && v.replace(/\D/g, "").length >= 8)) {
        return "must be a phone number or email";
      }
      break;
    case "date":
      if (!validDate(v)) return "must be a valid date";
      break;
    case "month":
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) return "must be a month (YYYY-MM)";
      break;
    case "number": {
      const n = Number(v);
      if (!/^\d+(\.\d+)?$/.test(v) || (f.min != null && n < f.min) || (f.max != null && n > f.max)) {
        return `must be a number between ${f.min ?? 0} and ${f.max}`;
      }
      break;
    }
    case "select":
    case "yesno": {
      const opts = f.options ?? [["yes", "Yes"], ["no", "No"]];
      if (!opts.some(([o]) => o === v)) return "has an invalid choice";
      break;
    }
  }
  if (f.pattern && !f.pattern.test(v)) return `must be ${f.patternHint ?? "in the right format"}`;
  if (!f.sensitive && !f.pattern && f.type !== "tel" && f.type !== "contact" && AADHAAR_LIKE.test(v)) {
    return "looks like it contains a 12-digit Aadhaar number; please remove it";
  }
  return null;
}

export const yesNoOptions = (f: Field) => f.options ?? ([["yes", "Yes"], ["no", "No"]] as const);

/**
 * Validates untrusted input against a spec. Hidden fields are dropped; sensitive fields are returned
 * separately (keyed "group.field") and never kept in `values`. Blank optional / sensitive fields are omitted.
 */
export function validateForm(
  spec: FormSpec,
  input: unknown,
  opts: { sensitiveOnFile?: Record<string, boolean> } = {},
): { ok: true; values: FormValues; sensitive: Record<string, string> } | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "Invalid form." };
  const src = input as Record<string, unknown>;
  const values: FormValues = {};
  const sensitive: Record<string, string> = {};

  const readRow = (obj: unknown): Row => {
    const out: Row = {};
    if (obj && typeof obj === "object" && !Array.isArray(obj)) {
      for (const [k, v] of Object.entries(obj as Record<string, unknown>)) if (typeof v === "string") out[k] = v.trim();
    }
    return out;
  };

  // First pass: raw rows, so showWhen/requiredWhen can look across groups.
  for (const g of spec.groups) {
    const raw = src[g.key];
    values[g.key] = g.repeat ? (Array.isArray(raw) ? raw.slice(0, g.repeat.max + 1).map(readRow) : []) : readRow(raw);
  }

  for (const g of spec.groups) {
    if (g.showWhen && !g.showWhen(values)) {
      delete values[g.key];
      continue;
    }
    const rows = g.repeat ? (values[g.key] as Row[]) : [values[g.key] as Row];
    if (g.repeat && (rows.length < g.repeat.min || rows.length > g.repeat.max)) {
      return { ok: false, error: `${g.title}: add ${g.repeat.min === g.repeat.max ? g.repeat.min : `${g.repeat.min}–${g.repeat.max}`} entries.` };
    }
    const cleaned: Row[] = [];
    for (const [i, row] of rows.entries()) {
      const out: Row = {};
      const where = g.repeat ? `${g.title} (${g.repeat.item} ${i + 1})` : g.title;
      for (const f of g.fields) {
        if (f.showWhen && !f.showWhen(values, row)) continue;
        let v = (row[f.key] ?? "").slice(0, 2000);
        if (f.upper) v = v.toUpperCase().replace(/\s+/g, "");
        const onFile = f.sensitive && opts.sensitiveOnFile?.[`${g.key}.${f.key}`];
        const required = !f.optional && !onFile;
        if (!v) {
          if (required) return { ok: false, error: `${where}: ${f.label} is required.` };
          continue;
        }
        const problem = checkField(f, v);
        if (problem) return { ok: false, error: `${where}: ${f.label} ${problem}.` };
        if (f.sensitive) sensitive[`${g.key}.${f.key}`] = v;
        else out[f.key] = v;
      }
      cleaned.push(out);
    }
    values[g.key] = g.repeat ? cleaned : cleaned[0];
  }
  const err = spec.check?.(values);
  if (err) return { ok: false, error: err };
  return { ok: true, values, sensitive };
}

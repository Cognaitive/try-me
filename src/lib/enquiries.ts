// Must match the checks in supabase/migrations/20261113100000_enquiry_pipeline.sql.
export const ENQUIRY_TYPES = [
  { value: "project", label: "Project / service enquiry" },
  { value: "partnership", label: "Partnership" },
  { value: "careers", label: "Careers question" },
  { value: "other", label: "Other" },
] as const;
export type EnquiryType = (typeof ENQUIRY_TYPES)[number]["value"];

export const ENQUIRY_STATUSES = [
  { value: "new", label: "New" },
  { value: "contacted", label: "Contacted" },
  { value: "in_discussion", label: "In discussion" },
  { value: "proposal_sent", label: "Proposal sent" },
  { value: "won", label: "Won" },
  { value: "lost", label: "Lost" },
  { value: "spam", label: "Spam" },
] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number]["value"];

export function isEnquiryType(v: string): v is EnquiryType {
  return ENQUIRY_TYPES.some((t) => t.value === v);
}

export function enquiryTypeLabel(v: string | null) {
  return ENQUIRY_TYPES.find((t) => t.value === v)?.label ?? "Not specified";
}

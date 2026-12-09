import { test } from "node:test";
import assert from "node:assert/strict";
import { ENQUIRY_TYPES, enquiryTypeLabel, isEnquiryType } from "../src/lib/enquiries.ts";

test("only the four contact-form enquiry types are accepted", () => {
  for (const t of ["project", "partnership", "careers", "other"]) assert.equal(isEnquiryType(t), true);
  for (const t of ["", "Project", "job", "shortlisted", " project", "project "]) assert.equal(isEnquiryType(t), false);
});

test("enquiries sent before the field existed read as not specified", () => {
  assert.equal(enquiryTypeLabel(null), "Not specified");
  assert.equal(enquiryTypeLabel("project"), "Project / service enquiry");
});

test("enquiry type labels are safe to put in the alert's Subject header", () => {
  for (const { label } of ENQUIRY_TYPES) assert.match(label, /^[ -~]+$/);
});

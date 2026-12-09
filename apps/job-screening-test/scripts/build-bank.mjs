// Generates (1) the question-bank seed migration and (2) the synthetic invoice SVGs.
// Run: node apps/job-screening-test/scripts/build-bank.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { invoices } from "../bank/invoices.mjs";
import { questions, sections, sqlContext } from "../bank/questions.mjs";

const appDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoDir = join(appDir, "..", "..");
const migrationPath = join(repoDir, "supabase", "migrations", "20261028100100_job_screening_bank.sql");
const invoiceDir = join(appDir, "public", "invoices");

// Money in integer paise so rounding is exact (half up, as on GST invoices).
const paise = (rupees) => Math.round(rupees * 100);
const pct = (p, rate) => Math.round((p * rate) / 100);
const fmt = (p) => (p / 100).toFixed(2);
const fmtIn = (p) => {
  const [int, dec] = fmt(p).split(".");
  const last3 = int.slice(-3);
  const rest = int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${rest ? rest + "," : ""}${last3}.${dec}`;
};
const fmtQty = (q) => String(q);

function computeInvoice(inv) {
  const lines = inv.lines.map((l) => ({ ...l, amount: paise(l.qty * l.rate) }));
  const taxable = lines.reduce((s, l) => s + l.amount, 0);
  let taxes;
  if (inv.tax.type === "intra") {
    const half = pct(taxable, inv.tax.rate / 2);
    taxes = [
      { key: "cgst", label: `CGST @ ${inv.tax.rate / 2}%`, amount: half },
      { key: "sgst", label: `SGST @ ${inv.tax.rate / 2}%`, amount: half },
    ];
  } else {
    taxes = [{ key: "igst", label: `IGST @ ${inv.tax.rate}%`, amount: pct(taxable, inv.tax.rate) }];
  }
  const total = taxable + taxes.reduce((s, t) => s + t.amount, 0);
  const check = (name, got, want) => {
    if (got !== paise(want)) throw new Error(`${inv.id}: ${name} computed ${fmt(got)} but expected ${want}`);
  };
  check("taxable", taxable, inv.expect.taxable);
  check("tax1", taxes[0].amount, inv.expect.tax1);
  check("total", total, inv.expect.total);
  return { lines, taxable, taxes, total };
}

function verifyFields(inv, c) {
  const unit = (l) => (inv.unit ? ` (${inv.unit})` : "");
  const f = [
    { key: "inv_no", label: "Invoice number", truth: inv.invoiceNo },
    { key: "inv_date", label: "Invoice date", truth: inv.date },
    { key: "seller_gstin", label: "Seller GSTIN", truth: inv.seller.gstin },
    { key: "buyer_name", label: "Buyer name", truth: inv.buyer.name },
  ];
  c.lines.forEach((l, i) => {
    const n = i + 1;
    f.push({ key: `l${n}_qty`, label: `Line ${n} quantity${unit(l)}`, truth: fmtQty(l.qty) });
    f.push({ key: `l${n}_rate`, label: `Line ${n} rate (₹)`, truth: l.rate.toFixed(2) });
    f.push({ key: `l${n}_amount`, label: `Line ${n} amount (₹)`, truth: fmt(l.amount) });
  });
  f.push({ key: "taxable", label: "Taxable value (₹)", truth: fmt(c.taxable) });
  c.taxes.forEach((t) => f.push({ key: t.key, label: `${t.key.toUpperCase()} (₹)`, truth: fmt(t.amount) }));
  f.push({ key: "total", label: "Grand total (₹)", truth: fmt(c.total) });
  for (const field of f) {
    field.wrong = inv.wrong[field.key];
    if (!field.wrong || field.wrong.length === 0) throw new Error(`${inv.id}: no wrong options for ${field.key}`);
    if (field.wrong.includes(field.truth)) throw new Error(`${inv.id}: wrong option equals truth for ${field.key}`);
  }
  const extra = Object.keys(inv.wrong).filter((k) => !f.some((x) => x.key === k));
  if (extra.length) throw new Error(`${inv.id}: unknown wrong keys ${extra}`);
  return f;
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function invoiceSvg(inv, c) {
  const W = 820, H = 1060;
  const t = (x, y, s, { size = 13, weight = 400, anchor = "start", fill = "#2b2b2b", family = "Helvetica, Arial, sans-serif" } = {}) =>
    `<text x="${x}" y="${y}" font-family="${family}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${fill}">${esc(s)}</text>`;
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`);
  out.push(`<rect width="${W}" height="${H}" fill="#e9e6de"/>`);
  out.push(`<g transform="rotate(-0.7 410 530)">`);
  out.push(`<rect x="22" y="18" width="776" height="1024" fill="#fbf9f2" stroke="#d8d3c4"/>`);
  out.push(`<text x="410" y="560" font-family="Helvetica, Arial, sans-serif" font-size="46" font-weight="700" fill="#000" fill-opacity="0.045" text-anchor="middle" transform="rotate(-28 410 560)">SYNTHETIC SAMPLE · ASSESSMENT ONLY</text>`);
  out.push(t(410, 70, "TAX INVOICE", { size: 22, weight: 700, anchor: "middle" }));
  out.push(t(60, 115, inv.seller.name, { size: 17, weight: 700 }));
  inv.seller.address.forEach((a, i) => out.push(t(60, 137 + i * 18, a)));
  out.push(t(60, 137 + inv.seller.address.length * 18, `GSTIN: ${inv.seller.gstin}`, { weight: 700 }));
  out.push(t(760, 115, `Invoice No: ${inv.invoiceNo}`, { anchor: "end", weight: 700 }));
  out.push(t(760, 137, `Date: ${inv.date}`, { anchor: "end" }));
  out.push(t(760, 159, inv.tax.type === "intra" ? "Supply: Intra-state" : "Supply: Inter-state", { anchor: "end" }));
  out.push(`<line x1="50" y1="210" x2="770" y2="210" stroke="#888"/>`);
  out.push(t(60, 236, "Bill to:", { weight: 700, size: 12, fill: "#555" }));
  out.push(t(60, 258, inv.buyer.name, { size: 15, weight: 700 }));
  inv.buyer.address.forEach((a, i) => out.push(t(60, 278 + i * 18, a)));
  out.push(t(60, 278 + inv.buyer.address.length * 18, `GSTIN: ${inv.buyer.gstin}`));
  // Line-item table
  const top = 360, rowH = 38;
  const cols = [50, 90, 400, 480, 560, 660, 770];
  out.push(`<rect x="50" y="${top}" width="720" height="${rowH}" fill="#ece8dc" stroke="#999"/>`);
  const heads = ["#", "Description", "HSN", "Qty", "Rate (₹)", "Amount (₹)"];
  heads.forEach((h, i) => {
    const right = i >= 3;
    out.push(t(right ? cols[i + 1] - 8 : cols[i] + 8, top + 24, h, { weight: 700, size: 12, anchor: right ? "end" : "start" }));
  });
  c.lines.forEach((l, i) => {
    const y = top + rowH * (i + 1);
    out.push(`<rect x="50" y="${y}" width="720" height="${rowH}" fill="none" stroke="#bbb"/>`);
    out.push(t(cols[0] + 8, y + 24, String(i + 1)));
    out.push(t(cols[1] + 8, y + 24, l.desc));
    out.push(t(cols[2] + 8, y + 24, l.hsn));
    out.push(t(cols[4] - 8, y + 24, fmtQty(l.qty) + (inv.unit ? ` ${inv.unit}` : ""), { anchor: "end" }));
    out.push(t(cols[5] - 8, y + 24, fmtIn(paise(l.rate)), { anchor: "end" }));
    out.push(t(cols[6] - 8, y + 24, fmtIn(l.amount), { anchor: "end" }));
  });
  cols.slice(1, -1).forEach((x) => out.push(`<line x1="${x}" y1="${top}" x2="${x}" y2="${top + rowH * (c.lines.length + 1)}" stroke="#bbb"/>`));
  // Totals
  let y = top + rowH * (c.lines.length + 1) + 40;
  const totalRow = (label, value, bold = false) => {
    out.push(t(600, y, label, { anchor: "end", weight: bold ? 700 : 400 }));
    out.push(t(762, y, value, { anchor: "end", weight: bold ? 700 : 400, size: bold ? 15 : 13 }));
    y += 28;
  };
  totalRow("Taxable value", fmtIn(c.taxable));
  c.taxes.forEach((tx) => totalRow(tx.label, fmtIn(tx.amount)));
  out.push(`<line x1="440" y1="${y - 18}" x2="770" y2="${y - 18}" stroke="#888"/>`);
  y += 6;
  totalRow("Grand total (₹)", fmtIn(c.total), true);
  out.push(t(60, 940, "Declaration: This is a synthetic document created for a hiring assessment.", { size: 11, fill: "#666" }));
  out.push(t(60, 958, "All names, addresses and GSTINs are fictitious.", { size: 11, fill: "#666" }));
  out.push(t(760, 990, `For ${inv.seller.name}`, { anchor: "end", size: 12 }));
  out.push(t(760, 1020, "Authorised Signatory", { anchor: "end", size: 11, fill: "#555" }));
  out.push(`</g></svg>`);
  return out.join("\n");
}

const sq = (s) => `'${String(s).replace(/'/g, "''")}'`;
const js = (o) => `${sq(JSON.stringify(o))}::jsonb`;

const sql = [];
sql.push("-- Generated by apps/job-screening-test/scripts/build-bank.mjs. Do not edit by hand.");
sql.push("-- Contains answer keys: lives only in the private screening schema.");
sql.push("");
for (const s of sections) {
  const context = s.code === "sql" ? sqlContext : null;
  sql.push(
    `insert into screening.sections (code, ord, title, instructions, context, time_limit_s, auto_scored) values (${sq(s.code)}, ${s.ord}, ${sq(s.title)}, ${sq(s.instructions)}, ${context ? sq(context) : "null"}, ${s.timeLimitS}, ${s.autoScored})\n` +
      `  on conflict (code) do update set ord = excluded.ord, title = excluded.title, instructions = excluded.instructions, context = excluded.context, time_limit_s = excluded.time_limit_s, auto_scored = excluded.auto_scored;`,
  );
}
sql.push("");

const ERRORS_PER_INVOICE = 4;
mkdirSync(invoiceDir, { recursive: true });
const rows = [...questions];
for (const inv of invoices) {
  const c = computeInvoice(inv);
  writeFileSync(join(invoiceDir, `${inv.id}.svg`), invoiceSvg(inv, c));
  rows.push({
    id: `verify.${inv.id}`, section: "verify", slot: "verify1", kind: "verify", points: ERRORS_PER_INVOICE * 2,
    prompt: "Compare the extraction table with the invoice image.",
    payload: { image: `/invoices/${inv.id}.svg`, alt: "Synthetic tax invoice" },
    answer: { errors: ERRORS_PER_INVOICE, fields: verifyFields(inv, c) },
  });
}

const ids = new Set();
for (const q of rows) {
  if (ids.has(q.id)) throw new Error(`duplicate id ${q.id}`);
  ids.add(q.id);
  if (!sections.some((s) => s.code === q.section)) throw new Error(`bad section ${q.section}`);
  if (q.kind === "mcq" && !(q.answer.correct >= 0 && q.answer.correct < q.payload.options.length)) throw new Error(`bad key ${q.id}`);
  sql.push(
    `insert into screening.questions (id, section_code, slot, kind, points, prompt, payload, answer) values (${sq(q.id)}, ${sq(q.section)}, ${sq(q.slot)}, ${sq(q.kind)}, ${q.points}, ${sq(q.prompt)}, ${js(q.payload)}, ${js(q.answer)})\n` +
      `  on conflict (id) do update set section_code = excluded.section_code, slot = excluded.slot, kind = excluded.kind, points = excluded.points, prompt = excluded.prompt, payload = excluded.payload, answer = excluded.answer, active = true;`,
  );
}
sql.push("");
sql.push(`update screening.questions set active = false where id not in (${[...ids].map(sq).join(", ")});`);
sql.push("");

mkdirSync(dirname(migrationPath), { recursive: true });
writeFileSync(migrationPath, sql.join("\n"));
console.log(`Wrote ${rows.length} questions to ${migrationPath}`);
console.log(`Wrote ${invoices.length} invoice SVGs to ${invoiceDir}`);

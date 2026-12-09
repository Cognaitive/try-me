// Local-only: completes attempts with a chosen accuracy so the dashboard has data to show.
import { execFileSync } from "node:child_process";
const BASE = "http://127.0.0.1:8787", ORIGIN = "http://localhost:8787";
const sql = (q) => execFileSync("docker", ["exec", "-e", "PGPASSWORD=localpw", "jst-db", "psql", "-U", "postgres", "-h", "localhost", "-At", "-c", q]).toString().trim();
const call = async (path, { method = "GET", token, body } = {}) => {
  const h = { "Content-Type": "application/json", Origin: ORIGIN };
  if (token) h.Authorization = `Bearer ${token}`;
  const r = await fetch(BASE + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  return r.json();
};
async function run(token, accuracy, stopAfter = 99) {
  for (let n = 0; n < stopAfter; n++) {
    const cur = await call("/api/section", { token });
    if (cur.done) return;
    const rows = JSON.parse(sql(`select json_agg(json_build_object('pos',i.pos,'kind',i.kind,'key',i.key,'display',i.display)) from screening.attempt_items i join screening.attempts a on a.id=i.attempt_id where a.token_hash=screening.sha256_hex('${token}') and i.section_code='${cur.section.code}'`));
    const ans = {};
    for (const r of rows) {
      const ok = Math.random() < accuracy;
      if (r.kind === "mcq") ans[r.pos] = ok ? r.key.correct : (r.key.correct + 1) % r.display.options.length;
      else if (r.kind === "short") ans[r.pos] = ok ? r.key.accepted[0] : "7";
      else if (r.kind === "numeric") ans[r.pos] = ok ? String(r.key.answer) : String(Number(r.key.answer) + 10);
      else if (r.kind === "free") ans[r.pos] = "I compared each field against the source, logged mismatches in a sheet with the likely cause, and re-checked totals with qty x rate.";
      else if (r.kind === "verify") ans[r.pos] = Object.fromEntries(Object.entries(r.key.errors).filter(() => Math.random() < accuracy).map(([k, v]) => [k, v]));
    }
    await call("/api/submit", { method: "POST", token, body: { section: cur.section.code, answers: ans, telemetry: { blur: Math.floor(Math.random() * 3), hidden: Math.floor(Math.random() * 3), paste: 0, copy: 0 } } });
  }
}
const [mode, ...rest] = process.argv.slice(2);
if (mode === "token") await run(rest[0], Number(rest[1]));
else {
  const people = [["Aarav Sample", 0.95], ["Meera Example", 0.8], ["Kabir Placeholder", 0.45], ["Ishita Demo", 0.9, 3]];
  for (const [i, [name, acc, stop]] of people.entries()) {
    const slug = name.toLowerCase().replace(/ /g, "-");
    const s = await call("/api/start", { method: "POST", body: { name, email: `${slug}@example.com`, phone: `+91 98765000${10 + i}`, linkedin: `https://www.linkedin.com/in/${slug}`, consent: true, turnstileToken: "XXXX.DUMMY.TOKEN.XXXX" } });
    await run(s.token, acc, stop ?? 99);
  }
}
console.log("seeded");

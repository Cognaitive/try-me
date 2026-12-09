// Fake-data screenshots of ranked admin applications list + candidate detail.
// Usage: node scripts/render-admin-screening-screenshots.mjs
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(__dirname, "../docs/screenshots");
mkdirSync(outDir, { recursive: true });

const css = `
  :root { color-scheme: dark; --bg:#070b16; --card:#0d1528; --cyan:#4f8cff; --muted:#8b93a7; --text:#e8ecf5; }
  * { box-sizing: border-box; }
  body { margin:0; font-family: ui-sans-serif, system-ui, sans-serif; background: linear-gradient(160deg,#070b16,#101a33 50%,#0a1020); color:var(--text); }
  .wrap { max-width: 960px; margin: 0 auto; padding: 32px 20px 48px; }
  h1 { font-size: 28px; margin: 0 0 8px; }
  .hint { color: var(--muted); font-size: 12px; margin-bottom: 16px; }
  .card { background: rgba(13,21,40,.92); border: 1px solid rgba(255,255,255,.08); border-radius: 16px; padding: 18px 20px; margin-bottom: 12px; display:grid; grid-template-columns: 1fr 200px; gap: 16px; }
  .name { font-size: 18px; font-weight: 650; color: #fff; text-decoration: underline; text-decoration-color: transparent; }
  .name:hover { color: var(--cyan); }
  .meta { color: var(--muted); font-size: 12px; }
  .rank { display:inline-block; border:1px solid rgba(255,255,255,.15); border-radius:999px; padding:2px 8px; font-size:11px; color:#b7bfd0; margin-right:8px; }
  .pill { display:inline-block; border-radius:999px; padding:2px 8px; font-size:11px; margin-left:6px; }
  .pass { border:1px solid rgba(52,211,153,.4); color:#6ee7b7; }
  .fail { border:1px solid rgba(251,191,36,.4); color:#fcd34d; }
  .void { border:1px solid rgba(248,113,113,.4); color:#fca5a5; }
  .row { font-size:12px; color:var(--muted); margin-top:6px; }
  .chips { color:#9aa3b8; }
  .bad { color:#fca5a5; }
  .side select, .side textarea { width:100%; background:rgba(255,255,255,.05); border:1px solid rgba(255,255,255,.1); border-radius:10px; color:#fff; padding:8px; font-size:13px; }
  .side textarea { min-height: 56px; margin-top:8px; }
  .filters { display:flex; gap:8px; flex-wrap:wrap; margin: 18px 0 8px; }
  .filters input, .filters select { background:rgba(255,255,255,.05); border:1px solid rgba(255,255,255,.1); border-radius:10px; color:#fff; padding:8px 10px; font-size:13px; }
  table { width:100%; border-collapse: collapse; font-size:12px; margin-top:12px; }
  th, td { text-align:left; padding:8px 6px; border-bottom:1px solid rgba(255,255,255,.08); }
  th { color: var(--muted); font-weight:500; }
  a { color: var(--cyan); }
`;

const listHtml = `<!doctype html><html><head><meta charset="utf-8"><title>Admin applications (fake)</title><style>${css}</style></head>
<body><div class="wrap">
  <h1>Admin dashboard</h1>
  <p class="hint">Ranked by screening score; voided attempts below others · pass mark 70% · fake data only</p>
  <div class="filters">
    <input value="" placeholder="Search name, email, text" />
    <select><option>All statuses</option></select>
    <select><option>All jobs</option></select>
    <select><option selected>Rank</option><option>Newest</option><option>Status</option></select>
  </div>
  ${[
    { rank: 1, name: "Asha Verma", job: "Data Engineering Intern", when: "16 Nov 2026 at 02:10 PM", os: "Linux",
      screen: "Screening: passed · 90% · 90/100 · 18m 02s", pill: '<span class="pill pass">Passed</span>', chips: "Verify 8/8 · Numbers 8/8 · SQL 7/7 · Python 5/5 · Data —/5" },
    { rank: 2, name: "Rohan Mehta", job: "Data Engineering Intern", when: "17 Nov 2026 at 11:22 AM", os: "Windows",
      screen: "Screening: failed · 66.67% · 22/33 · 25m 13s", pill: '<span class="pill fail">Failed</span>', chips: "Verify 8/8 · Numbers 6/8 · SQL 5/7 · Python 3/5 · Data —/5" },
    { rank: 3, name: "Neha Kapoor", job: "Data Engineering Intern", when: "18 Nov 2026 at 09:01 AM", os: "No preference",
      screen: "Screening: not taken", pill: "", chips: "" },
    { rank: 4, name: "Vikram Singh", job: "Data Engineering Intern", when: "17 Nov 2026 at 06:03 PM", os: "Linux",
      screen: "Screening: voided (window blur) · 95% · 95/100 · 12m 40s", pill: '<span class="pill void">Voided</span>', chips: "Verify 8/8 · Numbers 8/8 · SQL 7/7 · Python 5/5 · Data —/5", voidLine: "VOIDED (window blur)" },
  ].map((c) => `
  <div class="card">
    <div>
      <div><span class="rank">Rank #${c.rank}</span><a class="name" href="#">${c.name}</a>
        <span class="meta"> · ${c.job} · ${c.when}</span></div>
      <div class="row"><a href="#">asha.fake.${c.rank}@example.com</a> · +91 90000 0000${c.rank} · Resume file</div>
      <div class="row">Preferred OS: ${c.os}</div>
      <div class="row">${c.screen}${c.pill}</div>
      ${c.chips ? `<div class="row chips">${c.chips}</div>` : ""}
      ${c.voidLine ? `<div class="row bad">${c.voidLine}</div>` : ""}
      <div class="row">Qualification: B.Tech CSE · Example University · 2027 · 8.1 CGPA</div>
    </div>
    <div class="side"><select><option>new</option></select><textarea placeholder="Notes"></textarea></div>
  </div>`).join("")}
</div></body></html>`;

const detailHtml = `<!doctype html><html><head><meta charset="utf-8"><title>Candidate detail (fake)</title><style>${css}</style></head>
<body><div class="wrap">
  <p class="meta">← Applications</p>
  <h1>Candidate detail</h1>
  <div class="card" style="grid-template-columns:1fr">
    <div>
      <div><span class="name" style="text-decoration:none">Rohan Mehta</span>
        <span class="meta"> · Data Engineering Intern · 17 Nov 2026 at 11:22 AM</span></div>
      <div class="row"><a href="#">rohan.fake@example.com</a> · +91 90000 00002 · Resume file</div>
      <div class="row">Preferred OS: Windows</div>
      <div class="row">Qualification: B.Tech CSE · Example University · Example College · 2027 · 8.1 CGPA</div>
      <div class="row">City / joining: New Delhi · can join 2026-11-24 · New Delhi office 3 months: yes</div>
    </div>
  </div>
  <div class="card" style="grid-template-columns:1fr">
    <div>
      <h2 style="margin:0 0 4px;font-size:18px">Screening performance</h2>
      <p class="meta">Admin only · pass mark 70%</p>
      <div class="row">failed <strong style="color:#fff;margin-left:8px">66.67% · 22/33</strong>
        <span class="pill fail">Failed (&lt;70%)</span></div>
      <div class="row">Started: 17 Nov 2026 at 4:14 PM</div>
      <div class="row">Finished: 17 Nov 2026 at 4:39 PM · submitted</div>
      <div class="row">Duration: 25m 13s</div>
      <div class="row">Signals: tab hidden 1 · blur 2 · paste 0 · copy 0</div>
      <table>
        <thead><tr><th>Section</th><th>Score</th><th>Time</th><th>Late</th></tr></thead>
        <tbody>
          <tr><td>Verify</td><td>8 / 8</td><td>2m 10s</td><td></td></tr>
          <tr><td>Numbers</td><td>6 / 8</td><td>5m 01s</td><td></td></tr>
          <tr><td>SQL</td><td>5 / 7</td><td>7m 20s</td><td></td></tr>
          <tr><td>Python</td><td>3 / 5</td><td>6m 12s</td><td></td></tr>
          <tr><td>Data</td><td>manual review</td><td>4m 30s</td><td></td></tr>
        </tbody>
      </table>
      <p style="margin-top:16px;font-weight:600">Written answers</p>
      <div class="row" style="background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);border-radius:12px;padding:12px;margin-top:8px">
        <div class="meta">Describe a pipeline you would build for daily sales facts.</div>
        <div style="margin-top:6px;color:#e8ecf5">I would land CSVs in object storage, validate schema, then load into a warehouse fact table partitioned by date.</div>
      </div>
    </div>
  </div>
</div></body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
await page.setContent(listHtml, { waitUntil: "load" });
await page.screenshot({ path: resolve(outDir, "admin-applications-ranked.png"), fullPage: true });
await page.setContent(detailHtml, { waitUntil: "load" });
await page.screenshot({ path: resolve(outDir, "admin-application-detail.png"), fullPage: true });
await browser.close();
console.log("wrote docs/screenshots/admin-applications-ranked.png");
console.log("wrote docs/screenshots/admin-application-detail.png");

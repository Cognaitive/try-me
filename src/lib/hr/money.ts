export function formatInr(n: number | null | undefined) {
  if (n == null || Number.isNaN(n)) return "-";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n);
}

function istNow(now = new Date()) {
  return new Date(now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
}

export function currentMonthIso(now = new Date()) {
  const d = istNow(now);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/** Default payroll month: last completed calendar month (IST). */
export function previousMonthIso(now = new Date()) {
  const d = istNow(now);
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/** True when YYYY-MM is strictly before the current IST calendar month. */
export function isMonthEnded(ym: string, now = new Date()) {
  if (!/^\d{4}-\d{2}$/.test(ym)) return false;
  return ym < currentMonthIso(now);
}

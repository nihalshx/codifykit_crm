const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inrWhole = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

/** paise -> "₹22,032.58" (drops .00 when whole if `compact`) */
export function money(paise: number, opts: { compact?: boolean; sign?: boolean } = {}) {
  const v = paise / 100;
  const abs = Math.abs(v);
  const s = opts.compact && Number.isInteger(abs) ? inrWhole.format(abs) : inr.format(abs);
  if (v < 0) return "−" + s;
  if (opts.sign && v > 0) return "+" + s;
  return s;
}

/** For axis ticks: ₹12k, ₹1.2L */
export function moneyShort(paise: number) {
  const v = Math.abs(paise / 100);
  const sign = paise < 0 ? "−" : "";
  if (v >= 100000) return `${sign}₹${(v / 100000).toFixed(v >= 1000000 ? 0 : 1).replace(/\.0$/, "")}L`;
  if (v >= 1000) return `${sign}₹${(v / 1000).toFixed(v >= 10000 ? 0 : 1).replace(/\.0$/, "")}k`;
  return `${sign}₹${v.toFixed(0)}`;
}

export function paiseToInput(paise: number) {
  return (paise / 100).toFixed(2).replace(/\.00$/, "");
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function monthName(key: string, style: "long" | "short" | "full" = "long") {
  const [y, m] = key.split("-").map(Number);
  const name = MONTHS[m - 1];
  if (style === "short") return name.slice(0, 3);
  if (style === "full") return `${name} ${y}`;
  return name;
}

export function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function shiftMonth(key: string, delta: number) {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Months to offer in the picker: from the earliest entry (or a year back) to 3 months ahead. */
export function monthOptions(existing: string[]) {
  const now = currentMonth();
  let start = shiftMonth(now, -12);
  for (const m of existing) if (m < start) start = m;
  const end = shiftMonth(now, 3);
  const out: string[] = [];
  for (let m = end; m >= start; m = shiftMonth(m, -1)) out.push(m);
  return out;
}

export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function dateTime(iso: string) {
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

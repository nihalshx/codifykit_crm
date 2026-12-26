// Shared between the Worker and the app. Amounts are integers in paise.

export const ENTRY_TYPES = ["expense", "earning", "repayment", "pending"] as const;
export type EntryType = (typeof ENTRY_TYPES)[number];

/** Spent from the company's own bank account rather than by a partner. */
export const COMPANY = "Company";

export interface Entry {
  id: string;
  month: string; // YYYY-MM
  type: EntryType;
  details: string;
  amount: number; // paise
  party: string | null; // partner name, "Company", or null (earnings)
  note: string | null;
  created_at: string;
  created_by: string;
  updated_at: string;
  updated_by: string;
  deleted_at?: string | null;
}

export interface Person {
  id: string;
  name: string;
  active: number;
}

export interface EntryInput {
  month: string;
  type: EntryType;
  details: string;
  amount: number;
  party: string | null;
  note: string | null;
}

export const TYPE_LABEL: Record<EntryType, string> = {
  expense: "Expense",
  earning: "Earning",
  repayment: "Repayment",
  pending: "Not received yet",
};

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const MAX_AMOUNT = 100_000_000_000; // ₹1,000,000,000.00 in paise

function cleanText(v: unknown, max: number): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") throw new Error("Text fields must be text.");
  // Strip control characters; keep normal whitespace.
  const s = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  if (s.length > max) throw new Error(`Keep this under ${max} characters.`);
  return s.length ? s : null;
}

/** Validates untrusted input. Throws an Error with a message fit to show the user. */
export function parseEntryInput(raw: unknown, partyNames: string[]): EntryInput {
  if (!raw || typeof raw !== "object") throw new Error("Send the entry as an object.");
  const r = raw as Record<string, unknown>;
  const month = typeof r.month === "string" ? r.month : "";
  if (!MONTH_RE.test(month)) throw new Error("Pick a month.");
  const type = r.type as EntryType;
  if (!ENTRY_TYPES.includes(type)) throw new Error("Pick an entry type.");
  const details = cleanText(r.details, 200);
  if (!details) throw new Error("Add a short description.");
  const amount = r.amount;
  if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_AMOUNT)
    throw new Error("Enter an amount above zero.");
  let party = cleanText(r.party, 80);
  if (type === "earning" || type === "pending") party = null;
  else {
    if (!party) throw new Error(type === "expense" ? "Choose who paid." : "Choose who was repaid.");
    const allowed = type === "expense" ? [...partyNames, COMPANY] : partyNames;
    const match = allowed.find((n) => n.toLowerCase() === party!.toLowerCase());
    if (!match) throw new Error("Choose someone from the list.");
    party = match;
  }
  const note = cleanText(r.note, 1000);
  return { month, type, details, amount, party, note };
}

export function parseName(raw: unknown): string {
  const n = cleanText(raw, 40);
  if (!n) throw new Error("Enter a name.");
  if (n.toLowerCase() === COMPANY.toLowerCase()) throw new Error(`"${COMPANY}" is reserved.`);
  return n;
}

// ---------- calculations (mirror the original spreadsheet) ----------

export interface PersonBalance {
  name: string;
  spent: number;
  repaid: number;
  owed: number;
  fairShare: number; // share of the bank balance, in proportion to what is owed
}

export interface MonthRow {
  month: string;
  earnings: number;
  expenses: number;
  profit: number;
  running: number;
}

export interface Summary {
  people: PersonBalance[];
  totalSpent: number;
  totalRepaid: number;
  totalOwed: number;
  months: MonthRow[];
  totalEarnings: number;
  totalExpenses: number;
  profit: number;
  pending: number;
  companyExpenses: number;
  bankShouldHave: number;
  short: number;
  coverage: number; // 0..1, share of what is owed that the bank could pay today
}

const sum = (xs: Entry[]) => xs.reduce((a, e) => a + e.amount, 0);

export function summarize(entries: Entry[], people: Person[]): Summary {
  const live = entries.filter((e) => !e.deleted_at);
  const of = (t: EntryType) => live.filter((e) => e.type === t);
  const expenses = of("expense");
  const repayments = of("repayment");

  const totalEarnings = sum(of("earning"));
  const pending = sum(of("pending"));
  const companyExpenses = sum(expenses.filter((e) => e.party === COMPANY));
  const totalRepaid = sum(repayments);
  // Bank should have = earnings - not received - paid from company funds - repaid to people
  const bankShouldHave = totalEarnings - pending - companyExpenses - totalRepaid;

  const names = people.map((p) => p.name);
  // Anyone named on an entry but no longer in the people list still counts.
  for (const e of live) {
    if (e.party && e.party !== COMPANY && !names.includes(e.party) && (e.type === "expense" || e.type === "repayment"))
      names.push(e.party);
  }
  const base = names.map((name) => {
    const spent = sum(expenses.filter((e) => e.party === name));
    const repaid = sum(repayments.filter((e) => e.party === name));
    return { name, spent, repaid, owed: spent - repaid };
  });
  const totalOwed = base.reduce((a, p) => a + p.owed, 0);
  const pool = Math.max(0, Math.min(bankShouldHave, totalOwed));
  const balances: PersonBalance[] = base.map((p) => ({
    ...p,
    fairShare: totalOwed <= 0 ? 0 : Math.round((p.owed / totalOwed) * pool),
  }));

  const monthKeys = [...new Set(live.filter((e) => e.type === "earning" || e.type === "expense").map((e) => e.month))].sort();
  let running = 0;
  const months: MonthRow[] = monthKeys.map((month) => {
    const earnings = sum(of("earning").filter((e) => e.month === month));
    const exp = sum(expenses.filter((e) => e.month === month));
    running += earnings - exp;
    return { month, earnings, expenses: exp, profit: earnings - exp, running };
  });
  const totalExpenses = sum(expenses);

  return {
    people: balances,
    totalSpent: sum(expenses.filter((e) => e.party !== COMPANY)),
    totalRepaid,
    totalOwed,
    months,
    totalEarnings,
    totalExpenses,
    profit: totalEarnings - totalExpenses,
    pending,
    companyExpenses,
    bankShouldHave,
    short: Math.max(0, totalOwed - bankShouldHave),
    coverage: totalOwed <= 0 ? 1 : Math.max(0, Math.min(1, bankShouldHave / totalOwed)),
  };
}

// ---------- amount entry: "11000+353", "5% of 3000", "3000*5%" ----------

/** Evaluates a small arithmetic expression to paise. No eval; digits and + - * / ( ) % only. */
export function parseAmount(input: string): number | null {
  let s = input.replace(/[₹,\s]/g, "").toLowerCase();
  if (!s) return null;
  s = s.replace(/(\d+(?:\.\d+)?)%of/g, "($1/100)*");
  if (!/^[\d.+\-*/()%]+$/.test(s)) return null;
  let i = 0;
  const peek = () => s[i];
  const num = (): number => {
    if (peek() === "(") {
      i++;
      const v = expr();
      if (s[i++] !== ")") throw new Error();
      return post(v);
    }
    if (peek() === "-") { i++; return -num(); }
    const m = /^\d+(\.\d+)?/.exec(s.slice(i));
    if (!m) throw new Error();
    i += m[0].length;
    return post(parseFloat(m[0]));
  };
  const post = (v: number) => {
    while (peek() === "%") { i++; v = v / 100; }
    return v;
  };
  const term = (): number => {
    let v = num();
    while (peek() === "*" || peek() === "/") {
      const op = s[i++];
      const r = num();
      v = op === "*" ? v * r : v / r;
    }
    return v;
  };
  const expr = (): number => {
    let v = term();
    while (peek() === "+" || peek() === "-") {
      const op = s[i++];
      const r = term();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  };
  try {
    const v = expr();
    if (i !== s.length || !Number.isFinite(v)) return null;
    return Math.round(v * 100);
  } catch {
    return null;
  }
}

export function isExpression(input: string) {
  return /[+\-*/%(]/.test(input.replace(/^\s*-/, ""));
}

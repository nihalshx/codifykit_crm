// Shared between the Worker and the app. Amounts are integers in paise.

export const ENTRY_TYPES = ["expense", "earning", "commission", "repayment", "pending"] as const;
export type EntryType = (typeof ENTRY_TYPES)[number];

export const ROLES = ["partner", "sales"] as const;
export type Role = (typeof ROLES)[number];

/** Spent from the company's own bank account rather than by a person. */
export const COMPANY = "Company";

export const CATEGORIES = ["tools", "domains", "ads", "design", "other"] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_LABEL: Record<Category, string> = {
  tools: "Tools and subscriptions",
  domains: "Domains and hosting",
  ads: "Ads and marketing",
  design: "Design and content",
  other: "Other",
};

export interface Entry {
  id: string;
  month: string; // YYYY-MM
  type: EntryType;
  details: string;
  amount: number; // paise
  party: string | null; // person name, "Company", or null
  client_id: string | null;
  category: Category | null;
  link_id: string | null; // commission -> the earning it came from
  rate: number | null; // commission percent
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
  role: Role;
  commission_rate: number | null;
}

export interface Client {
  id: string;
  name: string;
  owner_name: string | null;
  phone: string | null;
  email: string | null;
  sold_by: string | null; // person id
  commission_rate: number | null;
  note: string | null;
  active: number;
}

export interface SalesInput {
  party: string; // sales person's name
  rate: number; // percent
}

export interface EntryInput {
  month: string;
  type: EntryType;
  details: string;
  amount: number;
  party: string | null;
  client_id: string | null;
  category: Category | null;
  note: string | null;
  /** Earnings only: who brought the work in, and their cut. Creates the linked commission. */
  sales?: SalesInput | null;
}

export const TYPE_LABEL: Record<EntryType, string> = {
  expense: "Expense",
  earning: "Earning",
  commission: "Sales commission",
  repayment: "Repayment",
  pending: "Not received yet",
};

export const commissionFor = (amount: number, rate: number) => Math.round((amount * rate) / 100);

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const MAX_AMOUNT = 100_000_000_000; // ₹1,000,000,000.00 in paise

export function cleanText(v: unknown, max: number): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") throw new Error("Text fields must be text.");
  const s = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  if (s.length > max) throw new Error(`Keep this under ${max} characters.`);
  return s.length ? s : null;
}

function parseRate(v: unknown, required: boolean): number | null {
  if (v === null || v === undefined || v === "") {
    if (required) throw new Error("Enter the commission percent.");
    return null;
  }
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > 100) throw new Error("Commission must be between 0 and 100%.");
  return Math.round(v * 100) / 100;
}

const findName = (names: string[], v: string) => names.find((n) => n.toLowerCase() === v.toLowerCase());

/** Validates untrusted input. Throws an Error with a message fit to show the user. */
export function parseEntryInput(raw: unknown, ctx: { people: Person[]; clients: Client[] }): EntryInput {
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

  const names = ctx.people.map((p) => p.name);
  let party = cleanText(r.party, 80);
  if (type === "earning" || type === "pending") party = null;
  else {
    if (!party) throw new Error(type === "expense" ? "Choose who paid." : type === "commission" ? "Choose the sales person." : "Choose who was paid.");
    const match = findName(type === "expense" ? [...names, COMPANY] : names, party);
    if (!match) throw new Error("Choose someone from the list.");
    party = match;
  }

  let client_id = cleanText(r.client_id, 64);
  if (client_id && !ctx.clients.some((c) => c.id === client_id)) throw new Error("That client no longer exists.");
  if (type === "repayment") client_id = null;

  let category = (r.category ?? null) as Category | null;
  if (type === "expense") {
    if (!category) category = "other";
    if (!CATEGORIES.includes(category)) throw new Error("Pick a category.");
  } else category = null;

  let sales: SalesInput | null = null;
  if (type === "earning" && r.sales && typeof r.sales === "object") {
    const s = r.sales as Record<string, unknown>;
    const who = cleanText(s.party, 80);
    if (who) {
      const match = findName(names, who);
      if (!match) throw new Error("Choose the sales person from the list.");
      sales = { party: match, rate: parseRate(s.rate, true)! };
    }
  }

  const note = cleanText(r.note, 1000);
  return { month, type, details, amount, party, client_id, category, note, sales };
}

export function parseName(raw: unknown): string {
  const n = cleanText(raw, 40);
  if (!n) throw new Error("Enter a name.");
  if (n.toLowerCase() === COMPANY.toLowerCase()) throw new Error(`"${COMPANY}" is reserved.`);
  return n;
}

export function parsePersonInput(raw: unknown) {
  const r = (raw ?? {}) as Record<string, unknown>;
  const role = (r.role ?? "partner") as Role;
  if (!ROLES.includes(role)) throw new Error("Pick a role.");
  return { name: parseName(r.name), role, commission_rate: role === "sales" ? parseRate(r.commission_rate, false) : null };
}

export function parseClientInput(raw: unknown, people: Person[]) {
  const r = (raw ?? {}) as Record<string, unknown>;
  const name = cleanText(r.name, 80);
  if (!name) throw new Error("Enter the company name.");
  const email = cleanText(r.email, 120);
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Check the email address.");
  const phone = cleanText(r.phone, 30);
  if (phone && !/^[0-9+()\-.\s]{5,30}$/.test(phone)) throw new Error("Check the phone number.");
  const sold_by = cleanText(r.sold_by, 64);
  if (sold_by && !people.some((p) => p.id === sold_by)) throw new Error("Choose the sales person from the list.");
  return {
    name,
    owner_name: cleanText(r.owner_name, 80),
    phone,
    email,
    sold_by,
    commission_rate: sold_by ? parseRate(r.commission_rate, false) : null,
    note: cleanText(r.note, 1000),
  };
}

// ---------- calculations (mirror the original spreadsheet) ----------

export interface PersonBalance {
  name: string;
  role: Role;
  paid: number; // expenses they paid from their own pocket
  commission: number; // commission earned
  spent: number; // paid + commission: what the company took on for them
  repaid: number; // paid back to them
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

export interface Slice {
  key: string;
  label: string;
  amount: number;
}

export interface ClientTotals {
  id: string;
  name: string;
  earned: number;
  pending: number;
  commission: number;
  jobs: number;
}

export interface Summary {
  people: PersonBalance[];
  totalOwed: number;
  totalRepaid: number;
  months: MonthRow[];
  totalEarnings: number;
  totalExpenses: number; // includes commission
  totalCommission: number;
  profit: number;
  pending: number;
  companyExpenses: number;
  bankShouldHave: number;
  short: number;
  coverage: number; // 0..1
  byCategory: Slice[]; // where the money went (commission is its own slice)
  byPayer: Slice[]; // who paid for expenses
  byClient: ClientTotals[];
}

const sum = (xs: Entry[]) => xs.reduce((a, e) => a + e.amount, 0);
/** Anything the company takes on as a cost: expenses and sales commission. */
const isCost = (e: Entry) => e.type === "expense" || e.type === "commission";

export function summarize(entries: Entry[], people: Person[], clients: Client[] = []): Summary {
  const live = entries.filter((e) => !e.deleted_at);
  const of = (t: EntryType) => live.filter((e) => e.type === t);
  const expenses = of("expense");
  const commissions = of("commission");
  const repayments = of("repayment");
  const earnings = of("earning");

  const totalEarnings = sum(earnings);
  const pending = sum(of("pending"));
  const companyExpenses = sum(expenses.filter((e) => e.party === COMPANY));
  const totalRepaid = sum(repayments);
  // Bank should have = earnings - not received - paid from company funds - paid out to people
  const bankShouldHave = totalEarnings - pending - companyExpenses - totalRepaid;

  const roster = people.map((p) => ({ name: p.name, role: p.role }));
  for (const e of live) {
    if (e.party && e.party !== COMPANY && !roster.some((r) => r.name === e.party) && e.type !== "earning" && e.type !== "pending")
      roster.push({ name: e.party, role: e.type === "commission" ? "sales" : "partner" });
  }
  const base = roster.map(({ name, role }) => {
    const paid = sum(expenses.filter((e) => e.party === name));
    const commission = sum(commissions.filter((e) => e.party === name));
    const repaid = sum(repayments.filter((e) => e.party === name));
    return { name, role, paid, commission, spent: paid + commission, repaid, owed: paid + commission - repaid };
  });
  const totalOwed = base.reduce((a, p) => a + p.owed, 0);
  const pool = Math.max(0, Math.min(bankShouldHave, totalOwed));
  const balances: PersonBalance[] = base.map((p) => ({
    ...p,
    fairShare: totalOwed <= 0 || p.owed <= 0 ? 0 : Math.round((p.owed / totalOwed) * pool),
  }));

  const monthKeys = [...new Set(live.filter((e) => e.type === "earning" || isCost(e)).map((e) => e.month))].sort();
  let running = 0;
  const months: MonthRow[] = monthKeys.map((month) => {
    const earned = sum(earnings.filter((e) => e.month === month));
    const cost = sum(live.filter((e) => isCost(e) && e.month === month));
    running += earned - cost;
    return { month, earnings: earned, expenses: cost, profit: earned - cost, running };
  });

  const totalCommission = sum(commissions);
  const totalExpenses = sum(expenses) + totalCommission;

  const byCategory: Slice[] = CATEGORIES.map((c) => ({
    key: c,
    label: CATEGORY_LABEL[c],
    amount: sum(expenses.filter((e) => (e.category ?? "other") === c)),
  }));
  byCategory.push({ key: "commission", label: "Sales commission", amount: totalCommission });
  byCategory.sort((a, b) => b.amount - a.amount);

  const payers = [...new Set(expenses.map((e) => e.party ?? COMPANY))];
  const byPayer: Slice[] = payers
    .map((p) => ({ key: p, label: p === COMPANY ? "Company bank" : p, amount: sum(expenses.filter((e) => (e.party ?? COMPANY) === p)) }))
    .sort((a, b) => b.amount - a.amount);

  const byClient: ClientTotals[] = clients
    .map((c) => {
      const mine = live.filter((e) => e.client_id === c.id);
      return {
        id: c.id,
        name: c.name,
        earned: sum(mine.filter((e) => e.type === "earning")),
        pending: sum(mine.filter((e) => e.type === "pending")),
        commission: sum(mine.filter((e) => e.type === "commission")),
        jobs: mine.filter((e) => e.type === "earning").length,
      };
    })
    .sort((a, b) => b.earned - a.earned);

  return {
    people: balances,
    totalOwed,
    totalRepaid,
    months,
    totalEarnings,
    totalExpenses,
    totalCommission,
    profit: totalEarnings - totalExpenses,
    pending,
    companyExpenses,
    bankShouldHave,
    short: Math.max(0, totalOwed - bankShouldHave),
    coverage: totalOwed <= 0 ? 1 : Math.max(0, Math.min(1, bankShouldHave / totalOwed)),
    byCategory,
    byPayer,
    byClient,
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
  const post = (v: number) => {
    while (peek() === "%") { i++; v = v / 100; }
    return v;
  };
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

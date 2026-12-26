import { describe, expect, it } from "vitest";
import { parseAmount, parseEntryInput, summarize, type Entry, type EntryType } from "../shared/model";

let n = 0;
const e = (month: string, type: EntryType, amount: number, party: string | null = null): Entry => ({
  id: String(++n), month, type, details: "x", amount: Math.round(amount * 100), party, note: null,
  created_at: "", created_by: "", updated_at: "", updated_by: "",
});
const people = ["Asha", "Ben", "Cara"].map((name, i) => ({ id: String(i), name, active: 1 }));

describe("summarize", () => {
  const entries = [
    e("2026-01", "expense", 1000, "Asha"),
    e("2026-01", "earning", 500),
    e("2026-02", "expense", 300, "Ben"),
    e("2026-02", "expense", 200, "Company"),
    e("2026-02", "earning", 2000),
    e("2026-02", "pending", 400),
    e("2026-02", "repayment", 100, "Ben"),
    e("2026-02", "expense", 50, "Cara"),
    e("2026-02", "repayment", 50, "Cara"),
  ];
  const s = summarize(entries, people);

  it("works out what each partner is owed", () => {
    expect(s.people.map((p) => [p.name, p.spent, p.repaid, p.owed])).toEqual([
      ["Asha", 100000, 0, 100000],
      ["Ben", 30000, 10000, 20000],
      ["Cara", 5000, 5000, 0],
    ]);
    expect(s.totalOwed).toBe(120000);
  });

  it("checks the bank: earnings - not received - company spend - repayments", () => {
    // 2500 - 400 - 200 - 150 = 1750
    expect(s.bankShouldHave).toBe(175000);
    expect(s.short).toBe(0);
    expect(s.coverage).toBe(1);
  });

  it("splits the bank between partners in proportion to what they are owed", () => {
    // pool = min(bank 1750, owed 1200) = 1200
    expect(s.people.map((p) => p.fairShare)).toEqual([100000, 20000, 0]);
  });

  it("builds months with a running total", () => {
    expect(s.months).toEqual([
      { month: "2026-01", earnings: 50000, expenses: 100000, profit: -50000, running: -50000 },
      { month: "2026-02", earnings: 200000, expenses: 55000, profit: 145000, running: 95000 },
    ]);
  });

  it("ignores deleted entries", () => {
    const d = { ...e("2026-03", "earning", 99999), deleted_at: "now" };
    expect(summarize([...entries, d], people).totalEarnings).toBe(s.totalEarnings);
  });
});

describe("parseAmount", () => {
  it.each([
    ["1,813.64", 181364],
    ["11000+353", 1135300],
    ["3000*5%", 15000],
    ["5% of 3000", 15000],
    ["₹ 2,215", 221500],
    ["(100+50)/2", 7500],
  ])("%s", (input, paise) => expect(parseAmount(input)).toBe(paise));
  it("rejects anything else", () => {
    expect(parseAmount("alert(1)")).toBeNull();
    expect(parseAmount("1+")).toBeNull();
    expect(parseAmount("")).toBeNull();
  });
});

describe("parseEntryInput", () => {
  const names = ["Asha"];
  it("matches partner names case-insensitively and drops party on earnings", () => {
    expect(parseEntryInput({ month: "2026-01", type: "expense", details: "Domain", amount: 100, party: "asha" }, names).party).toBe("Asha");
    expect(parseEntryInput({ month: "2026-01", type: "earning", details: "Client", amount: 100, party: "asha" }, names).party).toBeNull();
  });
  it("rejects bad input", () => {
    expect(() => parseEntryInput({ month: "2026-13", type: "expense", details: "a", amount: 1, party: "Asha" }, names)).toThrow();
    expect(() => parseEntryInput({ month: "2026-01", type: "gift", details: "a", amount: 1 }, names)).toThrow();
    expect(() => parseEntryInput({ month: "2026-01", type: "expense", details: "a", amount: 1.5, party: "Asha" }, names)).toThrow();
    expect(() => parseEntryInput({ month: "2026-01", type: "repayment", details: "a", amount: 1, party: "Company" }, names)).toThrow();
    expect(() => parseEntryInput({ month: "2026-01", type: "expense", details: "a", amount: 1, party: "Mallory" }, names)).toThrow();
  });
});

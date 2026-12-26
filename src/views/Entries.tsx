import { useMemo, useState } from "react";
import { COMPANY, TYPE_LABEL, type Entry, type EntryType } from "../../shared/model";
import { useStore } from "../lib/store";
import { monthName } from "../lib/format";
import { Amt, Icon, PageHead } from "../components/ui";

const SIGN: Record<EntryType, 1 | -1 | 0> = { earning: 1, expense: -1, commission: -1, repayment: -1, pending: 0 };

function who(e: Entry, client: string | null, commission?: Entry) {
  const c = client ? ` for ${client}` : "";
  if (e.type === "expense") return (e.party === COMPANY ? "Paid from company bank" : `Paid by ${e.party}`) + c;
  if (e.type === "commission") return `${e.party}'s commission${e.rate != null ? ` at ${e.rate}%` : ""}${c}`;
  if (e.type === "repayment") return `Paid back to ${e.party}`;
  if (e.type === "pending") return `Not received yet${client ? ` from ${client}` : ""}`;
  return (client ? `From ${client}` : "Earning") + (commission ? `, brought in by ${commission.party}` : "");
}

export function EntryRow({ e, showMonth }: { e: Entry; showMonth?: boolean }) {
  const { openEditor, removeEntry, toast, clientName, live } = useStore();
  const commission = e.type === "earning" ? live.find((x) => x.link_id === e.id && x.type === "commission") : undefined;
  return (
    <li className={`entry t-${e.type}`}>
      <button className="entry-main" onClick={() => openEditor(e)}>
        <span className="entry-mark" aria-hidden />
        <span className="entry-text">
          <span className="entry-title">{e.details}</span>
          <span className="entry-meta">
            {who(e, clientName(e.client_id), commission)}
            {showMonth && <>, {monthName(e.month, "full")}</>}
          </span>
          {e.note && <span className="entry-note">{e.note}</span>}
        </span>
        <span className={`entry-amt s${SIGN[e.type]}`}>
          <Amt v={(SIGN[e.type] || 1) * e.amount} sign={SIGN[e.type] > 0} />
          <span className="sr-only">{TYPE_LABEL[e.type]}</span>
        </span>
      </button>
      {e.type === "pending" && (
        <button
          className="mini-btn"
          onClick={() => removeEntry(e, `${e.details} marked as received`).catch((err) => toast((err as Error).message))}
        >
          <Icon name="check" size={16} /> Received
        </button>
      )}
    </li>
  );
}

const FILTERS: { key: EntryType | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "expense", label: "Expenses" },
  { key: "earning", label: "Earnings" },
  { key: "commission", label: "Commission" },
  { key: "repayment", label: "Repayments" },
  { key: "pending", label: "Not received" },
];

export function Entries() {
  const { live, data, openEditor, clientName } = useStore();
  const [q, setQ] = useState("");
  const [type, setType] = useState<EntryType | "all">("all");
  const [person, setPerson] = useState("");

  const parties = useMemo(() => [...new Set(live.map((e) => e.party).filter(Boolean) as string[])].sort(), [live]);
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return live
      .filter((e) => type === "all" || e.type === type)
      .filter((e) => !person || e.party === person)
      .filter((e) => !needle || `${e.details} ${e.note ?? ""} ${e.party ?? ""} ${clientName(e.client_id) ?? ""}`.toLowerCase().includes(needle))
      .sort((a, b) => (a.month === b.month ? (b.created_at > a.created_at ? 1 : -1) : a.month < b.month ? 1 : -1));
  }, [live, q, type, person, clientName]);

  const groups = useMemo(() => {
    const m = new Map<string, Entry[]>();
    for (const e of filtered) m.set(e.month, [...(m.get(e.month) ?? []), e]);
    return [...m.entries()];
  }, [filtered]);

  if (!data) return null;
  return (
    <div>
      <PageHead title="Entries">
        <button className="btn primary desktop-only" onClick={() => openEditor()}><Icon name="plus" size={18} /> Add entry</button>
      </PageHead>
      <div className="filters">
        <label className="search">
          <Icon name="search" size={18} />
          <input type="search" placeholder="Search entries" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search entries" />
        </label>
        <div className="seg" role="group" aria-label="Filter by type">
          {FILTERS.map((f) => (
            <button key={f.key} aria-pressed={type === f.key} onClick={() => setType(f.key)}>{f.label}</button>
          ))}
        </div>
        <select value={person} onChange={(e) => setPerson(e.target.value)} aria-label="Filter by person">
          <option value="">Everyone</option>
          {parties.map((p) => <option key={p} value={p}>{p === COMPANY ? "Company bank" : p}</option>)}
        </select>
      </div>
      {groups.length === 0 ? (
        <div className="empty">
          <p>{live.length ? "No entries match. Clear the search or filters to see everything." : "No entries yet."}</p>
          {!live.length && <button className="btn primary" onClick={() => openEditor()}>Add entry</button>}
        </div>
      ) : (
        groups.map(([month, list]) => {
          const earned = list.filter((e) => e.type === "earning").reduce((a, e) => a + e.amount, 0);
          const spent = list.filter((e) => e.type === "expense" || e.type === "commission").reduce((a, e) => a + e.amount, 0);
          return (
            <section key={month} className="month-group">
              <header>
                <h2>{monthName(month, "full")}</h2>
                <span className="group-sum">
                  {earned > 0 && <>in <Amt v={earned} compact /></>} {spent > 0 && <>out <Amt v={spent} compact /></>}
                </span>
              </header>
              <ul className="entry-list">{list.map((e) => <EntryRow key={e.id} e={e} />)}</ul>
            </section>
          );
        })
      )}
    </div>
  );
}

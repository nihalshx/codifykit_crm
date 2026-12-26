import { useMemo, useState } from "react";
import { useStore } from "../lib/store";
import { Amt, Icon, PageHead } from "../components/ui";
import { EntryRow } from "./Entries";

export function Clients() {
  const { data, summary: s, live, openClientEditor, openEditor } = useStore();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const rows = useMemo(() => {
    if (!data || !s) return [];
    const needle = q.trim().toLowerCase();
    return data.clients
      .filter((c) => !needle || `${c.name} ${c.owner_name ?? ""}`.toLowerCase().includes(needle))
      .map((c) => ({ c, t: s.byClient.find((x) => x.id === c.id)! }))
      .sort((a, b) => b.t.earned - a.t.earned || a.c.name.localeCompare(b.c.name));
  }, [data, s, q]);

  if (!data || !s) return null;
  const max = Math.max(1, ...rows.map((r) => r.t.earned));
  const unlinked = live.filter((e) => (e.type === "earning" || e.type === "pending") && !e.client_id).length;

  return (
    <div>
      <PageHead title="Clients">
        <button className="btn primary" onClick={() => openClientEditor()}><Icon name="plus" size={18} /> Add client</button>
      </PageHead>
      <p className="lede">Companies you work for, what each has paid, and who brought them in.</p>
      {unlinked > 0 && (
        <p className="form-info">{unlinked} earning{unlinked > 1 ? "s aren't" : " isn't"} linked to a client yet. Open {unlinked > 1 ? "them" : "it"} under Entries and pick the client.</p>
      )}
      {data.clients.length > 4 && (
        <label className="search clients-search">
          <Icon name="search" size={18} />
          <input type="search" placeholder="Search clients or owners" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search clients" />
        </label>
      )}
      {rows.length === 0 ? (
        <div className="empty">
          <p>No clients yet. Add the companies you work for, and link each earning to one.</p>
          <button className="btn primary" onClick={() => openClientEditor()}>Add client</button>
        </div>
      ) : (
        <div className="client-list">
          {rows.map(({ c, t }) => {
            const seller = data.people.find((p) => p.id === c.sold_by);
            const isOpen = open === c.id;
            const theirs = live.filter((e) => e.client_id === c.id);
            return (
              <article key={c.id} className={`client ${c.active ? "" : "inactive"}`}>
                <div className="client-top">
                  <div className="client-id">
                    <span className="client-avatar" aria-hidden>{c.name.slice(0, 1).toUpperCase()}</span>
                    <div>
                      <h2>{c.name}</h2>
                      <p className="client-meta">
                        {c.owner_name ?? "No owner name yet"}
                        {seller && <>, brought in by {seller.name}{c.commission_rate != null ? ` at ${c.commission_rate}%` : ""}</>}
                      </p>
                    </div>
                  </div>
                  <div className="client-earned">
                    <Amt v={t.earned} />
                    <small>{t.jobs} {t.jobs === 1 ? "job" : "jobs"}</small>
                  </div>
                </div>
                <div className="bl-track"><div className="bl-bar bar-earn" style={{ width: `${Math.max(1.5, (t.earned / max) * 100)}%` }} /></div>
                <div className="client-facts">
                  {t.pending > 0 && <span className="fact-pending"><Amt v={t.pending} /> still to come</span>}
                  {t.commission > 0 && <span><Amt v={t.commission} /> commission</span>}
                  {c.phone && <a href={`tel:${c.phone}`}>{c.phone}</a>}
                  {c.email && <a href={`mailto:${c.email}`}>{c.email}</a>}
                </div>
                <div className="partner-actions">
                  <button className="btn" onClick={() => openEditor(undefined, { type: "earning", client_id: c.id })}>Add earning</button>
                  <button className="btn ghost" onClick={() => openClientEditor(c.id)}>Edit</button>
                  <button className="btn ghost" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : c.id)}>{isOpen ? "Hide entries" : `${theirs.length} ${theirs.length === 1 ? "entry" : "entries"}`}</button>
                </div>
                {isOpen && <ul className="entry-list">{theirs.map((e) => <EntryRow key={e.id} e={e} showMonth />)}</ul>}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

import { useState, type FormEvent } from "react";
import { useStore } from "../lib/store";
import { api } from "../lib/api";
import { Amt, Icon, PageHead } from "../components/ui";
import { EntryRow } from "./Entries";

export function Partners() {
  const { summary: s, data, live, openEditor, reload, toast } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (!s || !data) return null;

  async function add(ev: FormEvent) {
    ev.preventDefault();
    setErr(null);
    try {
      await api.addPerson(name);
      await reload();
      toast(`${name.trim()} added`);
      setName("");
      setAdding(false);
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  async function rename(ev: FormEvent) {
    ev.preventDefault();
    if (!renaming) return;
    setErr(null);
    try {
      await api.updatePerson(renaming.id, { name: renaming.name });
      await reload();
      toast("Name changed");
      setRenaming(null);
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  async function toggleActive(id: string, active: boolean, n: string) {
    try {
      await api.updatePerson(id, { active });
      await reload();
      toast(active ? `${n} is back in the lists` : `${n} hidden from new entries`);
    } catch (e) {
      toast((e as Error).message);
    }
  }

  return (
    <div>
      <PageHead title="Partners">
        <button className="btn" onClick={() => setAdding((v) => !v)}><Icon name="plus" size={18} /> Add partner</button>
      </PageHead>
      {adding && (
        <form className="inline-form" onSubmit={add}>
          <input autoFocus placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label="Partner name" />
          <button className="btn primary">Add partner</button>
          {err && <p className="form-error">{err}</p>}
        </form>
      )}
      <p className="lede">
        What the company owes each partner for money they spent, minus what's been repaid. The bank share splits today's balance in proportion to what each is owed.
      </p>
      <div className="partners">
        {s.people.map((p) => {
          const person = data.people.find((x) => x.name === p.name);
          const theirs = live.filter((e) => e.party === p.name);
          const repaidPct = p.spent ? Math.round((p.repaid / p.spent) * 100) : 0;
          const isOpen = open === p.name;
          return (
            <article key={p.name} className={`partner ${person && !person.active ? "inactive" : ""}`}>
              <header>
                {renaming && renaming.id === person?.id ? (
                  <form className="inline-form" onSubmit={rename}>
                    <input autoFocus value={renaming.name} onChange={(e) => setRenaming({ ...renaming, name: e.target.value })} aria-label="New name" />
                    <button className="btn primary">Save name</button>
                    <button type="button" className="btn ghost" onClick={() => setRenaming(null)}>Cancel</button>
                    {err && <p className="form-error">{err}</p>}
                  </form>
                ) : (
                  <div className="partner-name">
                    <h2>{p.name}{person && !person.active && <small> hidden</small>}</h2>
                {person && (
                      <details className="more-menu">
                        <summary aria-label={`More for ${p.name}`}><Icon name="more" /></summary>
                        <div onClick={(e) => ((e.currentTarget.closest("details") as HTMLDetailsElement).open = false)}>
                          <button onClick={() => setRenaming({ id: person.id, name: person.name })}>Rename</button>
                          <button onClick={() => toggleActive(person.id, !person.active, person.name)}>
                            {person.active ? "Hide from new entries" : "Show in new entries"}
                          </button>
                        </div>
                      </details>
                    )}
                  </div>
                )}
                <div className="partner-owed">
                  <span>Owed</span>
                  <Amt v={p.owed} />
                </div>
              </header>
              <div className="repaid-meter" role="img" aria-label={`${repaidPct}% repaid`}>
                <div style={{ width: `${Math.min(100, repaidPct)}%` }} />
              </div>
              <dl className="partner-stats">
                <div><dt>Spent</dt><dd><Amt v={p.spent} /></dd></div>
                <div><dt>Repaid</dt><dd><Amt v={p.repaid} /> <small>{repaidPct}%</small></dd></div>
                <div><dt>Bank share now</dt><dd><Amt v={p.fairShare} /></dd></div>
              </dl>
              <div className="partner-actions">
                {p.owed > 0 && (
                  <button className="btn primary" onClick={() => openEditor(undefined, { type: "repayment", party: p.name, details: `Repaid to ${p.name}`, amount: p.fairShare || undefined })}>
                    Record repayment
                  </button>
                )}
                <button className="btn" onClick={() => openEditor(undefined, { type: "expense", party: p.name })}>Add expense</button>
                <button className="btn ghost" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : p.name)}>
                  {isOpen ? "Hide entries" : `${theirs.length} entries`}
                </button>
              </div>
              {isOpen && <ul className="entry-list">{theirs.map((e) => <EntryRow key={e.id} e={e} showMonth />)}</ul>}
            </article>
          );
        })}
      </div>
    </div>
  );
}

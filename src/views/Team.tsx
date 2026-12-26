import { useState, type FormEvent } from "react";
import type { Person, PersonBalance, Role } from "../../shared/model";
import { useStore } from "../lib/store";
import { api } from "../lib/api";
import { Amt, Icon, PageHead } from "../components/ui";
import { EntryRow } from "./Entries";

function AddPerson({ onDone }: { onDone: () => void }) {
  const { reload, toast } = useStore();
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("partner");
  const [rate, setRate] = useState("5");
  const [err, setErr] = useState<string | null>(null);
  async function submit(ev: FormEvent) {
    ev.preventDefault();
    setErr(null);
    try {
      await api.addPerson({ name, role, commission_rate: role === "sales" && rate ? Number(rate) : null });
      await reload();
      toast(`${name.trim()} added`);
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  return (
    <form className="panel add-person" onSubmit={submit}>
      <div className="field">
        <span>Name</span>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label="Name" />
      </div>
      <fieldset className="field">
        <legend>Role</legend>
        <div className="chips">
          {(["partner", "sales"] as Role[]).map((r) => (
            <label key={r} className="chip" data-on={role === r || undefined}>
              <input type="radio" name="role" checked={role === r} onChange={() => setRole(r)} />
              {r === "partner" ? "Partner" : "Sales person"}
            </label>
          ))}
        </div>
      </fieldset>
      {role === "sales" && (
        <label className="field">
          <span>Commission on work they bring in</span>
          <span className="rate-input"><input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} aria-label="Commission percent" /><span>%</span></span>
        </label>
      )}
      {err && <p className="form-error">{err}</p>}
      <div className="btn-row">
        <button className="btn primary">Add {role === "sales" ? "sales person" : "partner"}</button>
        <button type="button" className="btn ghost" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

function PersonCard({ b, person }: { b: PersonBalance; person?: Person }) {
  const { live, data, openEditor, reload, toast, openClientEditor } = useStore();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(b.name);
  const [rate, setRate] = useState(person?.commission_rate != null ? String(person.commission_rate) : "");
  const [err, setErr] = useState<string | null>(null);
  const theirs = live.filter((e) => e.party === b.name);
  const sales = b.role === "sales";
  const paidPct = b.spent ? Math.round((b.repaid / b.spent) * 100) : 0;
  const theirClients = data?.clients.filter((c) => person && c.sold_by === person.id) ?? [];
  // The work behind each commission: its linked earning, or the amount the percentage was taken from.
  const workBrought = live
    .filter((c) => c.type === "commission" && c.party === b.name)
    .reduce((a, c) => {
      const earning = c.link_id ? live.find((e) => e.id === c.link_id) : undefined;
      return a + (earning ? earning.amount : c.rate ? Math.round((c.amount * 100) / c.rate) : 0);
    }, 0);

  async function save(ev: FormEvent) {
    ev.preventDefault();
    if (!person) return;
    setErr(null);
    try {
      await api.updatePerson(person.id, { name, ...(sales ? { commission_rate: rate ? Number(rate) : null } : {}) });
      await reload();
      toast("Saved");
      setEditing(false);
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  async function patch(p: { active?: boolean; role?: Role }, msg: string) {
    if (!person) return;
    try {
      await api.updatePerson(person.id, p);
      await reload();
      toast(msg);
    } catch (e) {
      toast((e as Error).message);
    }
  }

  return (
    <article className={`partner ${person && !person.active ? "inactive" : ""}`}>
      <header>
        {editing ? (
          <form className="inline-form" onSubmit={save}>
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" />
            {sales && <span className="rate-input"><input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} aria-label="Commission percent" /><span>%</span></span>}
            <button className="btn primary">Save</button>
            <button type="button" className="btn ghost" onClick={() => setEditing(false)}>Cancel</button>
            {err && <p className="form-error">{err}</p>}
          </form>
        ) : (
          <div className="partner-name">
            <h2>{b.name}{person && !person.active && <small> hidden</small>}</h2>
            {person && (
              <details className="more-menu">
                <summary aria-label={`More for ${b.name}`}><Icon name="more" /></summary>
                <div onClick={(e) => ((e.currentTarget.closest("details") as HTMLDetailsElement).open = false)}>
                  <button onClick={() => setEditing(true)}>{sales ? "Edit name or %" : "Rename"}</button>
                  <button onClick={() => patch({ role: sales ? "partner" : "sales" }, sales ? `${b.name} is now a partner` : `${b.name} is now in sales`)}>
                    {sales ? "Make a partner" : "Move to sales"}
                  </button>
                  <button onClick={() => patch({ active: !person.active }, person.active ? `${b.name} hidden from new entries` : `${b.name} is back in the lists`)}>
                    {person.active ? "Hide from new entries" : "Show in new entries"}
                  </button>
                </div>
              </details>
            )}
          </div>
        )}
        <div className="partner-owed">
          <span>{sales ? "Commission owed" : "Owed"}</span>
          <Amt v={b.owed} />
        </div>
      </header>

      <div className="repaid-meter" role="img" aria-label={`${paidPct}% ${sales ? "paid" : "repaid"}`}>
        <div style={{ width: `${Math.min(100, paidPct)}%` }} />
      </div>

      {sales ? (
        <dl className="partner-stats">
          <div><dt>Commission</dt><dd>{person?.commission_rate != null ? `${person.commission_rate}%` : "Not set"}</dd></div>
          <div><dt>Earned</dt><dd><Amt v={b.commission} /></dd></div>
          <div><dt>Paid</dt><dd><Amt v={b.repaid} /> <small>{paidPct}%</small></dd></div>
          <div><dt>Work brought in</dt><dd><Amt v={workBrought} /></dd></div>
        </dl>
      ) : (
        <dl className="partner-stats">
          <div><dt>Spent</dt><dd><Amt v={b.spent} /></dd></div>
          <div><dt>Repaid</dt><dd><Amt v={b.repaid} /> <small>{paidPct}%</small></dd></div>
          <div><dt>Bank share now</dt><dd><Amt v={b.fairShare} /></dd></div>
        </dl>
      )}

      {sales && theirClients.length > 0 && (
        <p className="their-clients">
          Clients: {theirClients.map((c, i) => (
            <span key={c.id}>{i > 0 && ", "}<button className="link-btn" onClick={() => openClientEditor(c.id)}>{c.name}</button></span>
          ))}
        </p>
      )}

      <div className="partner-actions">
        {b.owed > 0 && (
          <button
            className="btn primary"
            onClick={() => openEditor(undefined, { type: "repayment", party: b.name, details: sales ? `Commission paid to ${b.name}` : `Repaid to ${b.name}`, amount: sales ? b.owed : b.fairShare || undefined })}
          >
            {sales ? "Pay commission" : "Record repayment"}
          </button>
        )}
        {!sales && <button className="btn" onClick={() => openEditor(undefined, { type: "expense", party: b.name })}>Add expense</button>}
        <button className="btn ghost" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide entries" : `${theirs.length} ${theirs.length === 1 ? "entry" : "entries"}`}</button>
      </div>
      {open && <ul className="entry-list">{theirs.map((e) => <EntryRow key={e.id} e={e} showMonth />)}</ul>}
    </article>
  );
}

export function Team() {
  const { summary: s, data } = useStore();
  const [adding, setAdding] = useState(false);
  if (!s || !data) return null;
  const find = (n: string) => data.people.find((p) => p.name === n);
  const partners = s.people.filter((p) => p.role === "partner");
  const sales = s.people.filter((p) => p.role === "sales");

  return (
    <div>
      <PageHead title="Team">
        <button className="btn" onClick={() => setAdding((v) => !v)}><Icon name="plus" size={18} /> Add person</button>
      </PageHead>
      {adding && <AddPerson onDone={() => setAdding(false)} />}

      <section className="team-section">
        <h2>Partners</h2>
        <p className="lede">What the company owes each partner for money they spent, minus what's been repaid. Bank share splits today's balance by what each is owed.</p>
        <div className="partners">{partners.map((b) => <PersonCard key={b.name} b={b} person={find(b.name)} />)}</div>
      </section>

      <section className="team-section">
        <h2>Sales</h2>
        <p className="lede">Sales people earn a percentage of the work they bring in. It's worked out automatically when you add an earning and pick who brought it in.</p>
        {sales.length ? (
          <div className="partners">{sales.map((b) => <PersonCard key={b.name} b={b} person={find(b.name)} />)}</div>
        ) : (
          <p className="muted">No sales people yet. Use Add person and choose Sales person.</p>
        )}
      </section>
    </div>
  );
}

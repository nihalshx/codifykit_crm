import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  CATEGORIES,
  CATEGORY_LABEL,
  COMPANY,
  commissionFor,
  isExpression,
  parseAmount,
  TYPE_LABEL,
  type Category,
  type EntryType,
} from "../../shared/model";
import { useStore } from "../lib/store";
import { currentMonth, money, monthName, monthOptions, paiseToInput } from "../lib/format";
import { Sheet } from "./ui";

const TYPES: { type: EntryType; hint: string }[] = [
  { type: "earning", hint: "A client paid for work" },
  { type: "expense", hint: "Money spent for the company" },
  { type: "commission", hint: "A sales person's cut, added by hand" },
  { type: "repayment", hint: "Company paid someone back" },
  { type: "pending", hint: "Billed, not in the bank yet" },
];

export function EntryEditor() {
  const { editor, closeEditor, saveEntry, removeEntry, partners, salesPeople, data, openClientEditor } = useStore();
  const editing = editor.entry;

  const [type, setType] = useState<EntryType>("earning");
  const [amount, setAmount] = useState("");
  const [details, setDetails] = useState("");
  const [party, setParty] = useState<string>("");
  const [clientId, setClientId] = useState<string>("");
  const [category, setCategory] = useState<Category>("tools");
  const [seller, setSeller] = useState<string>("");
  const [rate, setRate] = useState<string>("");
  const [month, setMonth] = useState(currentMonth());
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const people = data?.people ?? [];
  const clients = data?.clients ?? [];

  useEffect(() => {
    if (!editor.open) return;
    const src = editor.entry ?? editor.preset ?? {};
    setType(src.type ?? "earning");
    setAmount(src.amount ? paiseToInput(src.amount) : "");
    setDetails(src.details ?? "");
    setParty(src.party ?? "");
    setClientId(src.client_id ?? "");
    setCategory((src.category as Category) ?? "tools");
    setMonth(src.month ?? currentMonth());
    setNote(src.note ?? "");
    // An existing earning shows the commission linked to it.
    const linked = editor.entry ? data?.entries.find((e) => e.link_id === editor.entry!.id && e.type === "commission" && !e.deleted_at) : undefined;
    setSeller(linked?.party ?? "");
    setRate(linked?.rate != null ? String(linked.rate) : "");
    // A new earning started from a client page brings that client's sales person along.
    if (!editor.entry && src.client_id && (src.type ?? "earning") === "earning") {
      const c = data?.clients.find((x) => x.id === src.client_id);
      const p = data?.people.find((x) => x.id === c?.sold_by);
      if (p) {
        setSeller(p.name);
        const r = c?.commission_rate ?? p.commission_rate;
        setRate(r != null ? String(r) : "");
      }
    }
    setError(null);
  }, [editor, data]);

  /** Choosing a client fills in who brought them in and at what rate. */
  function pickClient(id: string) {
    setClientId(id);
    const c = clients.find((x) => x.id === id);
    if (type !== "earning" && type !== "commission") return;
    if (c?.sold_by) {
      const p = people.find((x) => x.id === c.sold_by);
      if (p) {
        if (type === "earning") setSeller(p.name);
        else setParty(p.name);
        const r = c.commission_rate ?? p.commission_rate;
        if (r != null) setRate(String(r));
      }
    }
  }
  function pickSeller(name: string) {
    setSeller(name);
    if (!name) return;
    const c = clients.find((x) => x.id === clientId);
    const p = people.find((x) => x.name === name);
    const r = (c?.sold_by === p?.id ? c?.commission_rate : null) ?? p?.commission_rate;
    if (r != null) setRate(String(r));
  }

  const parsed = parseAmount(amount);
  const rateNum = rate.trim() ? Number(rate) : NaN;
  const commission = type === "earning" && seller && parsed && rateNum > 0 && rateNum <= 100 ? commissionFor(parsed, rateNum) : null;
  const months = useMemo(() => monthOptions(data?.entries.map((e) => e.month) ?? []), [data]);

  const everyone = people.filter((p) => p.active).map((p) => p.name);
  const partyOptions =
    type === "expense" ? [...partners, COMPANY] : type === "commission" ? (salesPeople.length ? salesPeople : everyone) : type === "repayment" ? everyone : [];
  if (editing?.party && partyOptions.length && !partyOptions.includes(editing.party) && editing.party === party) partyOptions.unshift(editing.party);
  const showClient = type !== "repayment";
  const partyLabel = type === "expense" ? "Who paid?" : type === "commission" ? "Sales person" : "Who was paid back?";

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    setError(null);
    if (!parsed || parsed <= 0) return setError("Enter an amount above zero.");
    if (!details.trim()) return setError("Add a short description.");
    if (partyOptions.length && !party) return setError(type === "expense" ? "Choose who paid." : type === "commission" ? "Choose the sales person." : "Choose who was paid back.");
    if (type === "earning" && seller && !(rateNum > 0 && rateNum <= 100)) return setError("Enter the commission percent, between 0 and 100.");
    setBusy(true);
    try {
      await saveEntry(
        {
          type,
          amount: parsed,
          details: details.trim(),
          party: partyOptions.length ? party : null,
          client_id: showClient && clientId ? clientId : null,
          category: type === "expense" ? category : null,
          month,
          note: note.trim() || null,
          sales: type === "earning" && seller ? { party: seller, rate: rateNum } : null,
        },
        editing?.id,
      );
      closeEditor();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!editing) return;
    setBusy(true);
    try {
      await removeEntry(editing);
      closeEditor();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const linkedCommission = editing?.type === "commission" && editing.link_id;

  return (
    <Sheet open={editor.open} onClose={closeEditor} title={editing ? "Edit entry" : "New entry"}>
      <form className="form" onSubmit={submit} noValidate>
        <fieldset className="type-pick">
          <legend className="sr-only">Type</legend>
          {TYPES.map((t) => (
            <label key={t.type} className={`type-opt t-${t.type}`} data-on={type === t.type || undefined}>
              <input type="radio" name="type" value={t.type} checked={type === t.type} onChange={() => { setType(t.type); setParty(""); }} />
              <span className="type-name">{TYPE_LABEL[t.type]}</span>
              <span className="type-hint">{t.hint}</span>
            </label>
          ))}
        </fieldset>

        {linkedCommission && (
          <p className="form-info">This commission is worked out from an earning. Edit the earning to change it, and the commission follows.</p>
        )}

        {showClient && (
          <label className="field">
            <span>Client {type === "expense" && <em>optional, if it was for one client</em>}</span>
            <div className="with-action">
              <select value={clientId} onChange={(e) => pickClient(e.target.value)}>
                <option value="">{type === "expense" ? "Not for a client" : "Choose a client"}</option>
                {clients.filter((c) => c.active || c.id === clientId).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}{c.owner_name ? `, ${c.owner_name}` : ""}</option>
                ))}
              </select>
              <button type="button" className="btn" onClick={() => openClientEditor(undefined, (id) => pickClient(id))}>New client</button>
            </div>
          </label>
        )}

        <label className="field amount-field">
          <span>Amount</span>
          <div className="amount-wrap">
            <span className="rupee" aria-hidden>₹</span>
            <input
              data-autofocus
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-describedby="amount-help"
            />
          </div>
          <small id="amount-help" className="help">
            {amount && isExpression(amount)
              ? parsed !== null ? `= ${money(parsed)}` : "Check the sum"
              : "You can type a sum, like 11000+353 or 5% of 3000"}
          </small>
        </label>

        <label className="field">
          <span>{type === "earning" || type === "pending" ? "What was the work?" : "What was it for?"}</span>
          <input
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            maxLength={200}
            placeholder={type === "earning" || type === "pending" ? "Website, AI video, poster…" : type === "commission" ? "Commission on the website deal" : "Claude Pro, domain, ads…"}
          />
        </label>

        {type === "expense" && (
          <fieldset className="field">
            <legend>Category</legend>
            <div className="chips">
              {CATEGORIES.map((c) => (
                <label key={c} className="chip" data-on={category === c || undefined}>
                  <input type="radio" name="category" value={c} checked={category === c} onChange={() => setCategory(c)} />
                  {CATEGORY_LABEL[c]}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {partyOptions.length > 0 && (
          <fieldset className="field">
            <legend>{partyLabel}</legend>
            <div className="chips">
              {partyOptions.map((n) => (
                <label key={n} className="chip" data-on={party === n || undefined}>
                  <input type="radio" name="party" value={n} checked={party === n} onChange={() => setParty(n)} />
                  {n === COMPANY ? "Company bank" : n}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {type === "earning" && (
          <fieldset className="field sales-box">
            <legend>Brought in by</legend>
            {salesPeople.length === 0 ? (
              <p className="help">Add a sales person under Team to work out commission automatically.</p>
            ) : (
              <>
                <div className="chips">
                  <label className="chip" data-on={!seller || undefined}>
                    <input type="radio" name="seller" checked={!seller} onChange={() => pickSeller("")} />
                    No sales person
                  </label>
                  {salesPeople.map((n) => (
                    <label key={n} className="chip" data-on={seller === n || undefined}>
                      <input type="radio" name="seller" checked={seller === n} onChange={() => pickSeller(n)} />
                      {n}
                    </label>
                  ))}
                </div>
                {seller && (
                  <div className="rate-row">
                    <label className="rate-input">
                      <input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} aria-label="Commission percent" placeholder="5" />
                      <span>%</span>
                    </label>
                    <p className="commission-preview">
                      {commission !== null ? (
                        <><strong>{seller} gets {money(commission)}</strong> for this work. It's added as commission, owed until it's paid.</>
                      ) : (
                        <>Enter the amount and percent to work out {seller}'s commission.</>
                      )}
                    </p>
                  </div>
                )}
              </>
            )}
          </fieldset>
        )}

        <label className="field">
          <span>Month</span>
          <select value={month} onChange={(e) => setMonth(e.target.value)}>
            {months.map((m) => (
              <option key={m} value={m}>{monthName(m, "full")}</option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Note <em>optional</em></span>
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
        </label>

        {error && <p className="form-error" role="alert">{error}</p>}

        <div className="form-actions">
          {editing && (
            <button type="button" className="btn ghost danger" onClick={remove} disabled={busy}>Move to Trash</button>
          )}
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? "Saving…" : editing ? "Save changes" : "Add entry"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

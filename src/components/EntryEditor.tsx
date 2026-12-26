import { useEffect, useMemo, useState, type FormEvent } from "react";
import { COMPANY, isExpression, parseAmount, TYPE_LABEL, type EntryType } from "../../shared/model";
import { useStore } from "../lib/store";
import { currentMonth, money, monthName, monthOptions, paiseToInput } from "../lib/format";
import { Sheet } from "./ui";

const TYPES: { type: EntryType; hint: string }[] = [
  { type: "expense", hint: "Money spent for the company" },
  { type: "earning", hint: "Money a client paid" },
  { type: "repayment", hint: "Company paid a partner back" },
  { type: "pending", hint: "Billed, but not in the bank yet" },
];

export function EntryEditor() {
  const { editor, closeEditor, saveEntry, removeEntry, activeNames, data } = useStore();
  const editing = editor.entry;

  const [type, setType] = useState<EntryType>("expense");
  const [amount, setAmount] = useState("");
  const [details, setDetails] = useState("");
  const [party, setParty] = useState<string>("");
  const [month, setMonth] = useState(currentMonth());
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!editor.open) return;
    const src = editor.entry ?? editor.preset ?? {};
    setType(src.type ?? "expense");
    setAmount(src.amount ? paiseToInput(src.amount) : "");
    setDetails(src.details ?? "");
    setParty(src.party ?? "");
    setMonth(src.month ?? currentMonth());
    setNote(src.note ?? "");
    setError(null);
  }, [editor]);

  const parsed = parseAmount(amount);
  const months = useMemo(() => monthOptions(data?.entries.map((e) => e.month) ?? []), [data]);
  const partyOptions = type === "expense" ? [...activeNames, COMPANY] : type === "repayment" ? activeNames : [];
  // Keep a party that has since been made inactive selectable while editing.
  if (editing?.party && partyOptions.length && !partyOptions.includes(editing.party) && editing.party === party) partyOptions.unshift(editing.party);

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    setError(null);
    if (!parsed || parsed <= 0) return setError("Enter an amount above zero.");
    if (!details.trim()) return setError("Add a short description.");
    if (partyOptions.length && !party) return setError(type === "expense" ? "Choose who paid." : "Choose who was repaid.");
    setBusy(true);
    try {
      await saveEntry(
        { type, amount: parsed, details: details.trim(), party: partyOptions.length ? party : null, month, note: note.trim() || null },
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
          <span>What was it for?</span>
          <input value={details} onChange={(e) => setDetails(e.target.value)} maxLength={200} placeholder={type === "earning" ? "Client or project" : "Claude Pro, domain, ads…"} />
        </label>

        {partyOptions.length > 0 && (
          <fieldset className="field">
            <legend>{type === "expense" ? "Who paid?" : "Who was repaid?"}</legend>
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

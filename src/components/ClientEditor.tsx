import { useEffect, useState, type FormEvent } from "react";
import { useStore } from "../lib/store";
import { api } from "../lib/api";
import { Sheet } from "./ui";

export function ClientEditor() {
  const { clientEditor, closeClientEditor, data, reload, toast } = useStore();
  const existing = data?.clients.find((c) => c.id === clientEditor.id);
  const sales = data?.people.filter((p) => p.role === "sales" && (p.active || p.id === existing?.sold_by)) ?? [];

  const [name, setName] = useState("");
  const [owner, setOwner] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [soldBy, setSoldBy] = useState("");
  const [rate, setRate] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!clientEditor.open) return;
    setName(existing?.name ?? "");
    setOwner(existing?.owner_name ?? "");
    setPhone(existing?.phone ?? "");
    setEmail(existing?.email ?? "");
    setSoldBy(existing?.sold_by ?? "");
    setRate(existing?.commission_rate != null ? String(existing.commission_rate) : "");
    setNote(existing?.note ?? "");
    setError(null);
  }, [clientEditor]); // eslint-disable-line react-hooks/exhaustive-deps

  function pickSeller(id: string) {
    setSoldBy(id);
    const p = sales.find((x) => x.id === id);
    if (p?.commission_rate != null && !rate) setRate(String(p.commission_rate));
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    setError(null);
    const r = rate.trim() ? Number(rate) : null;
    if (soldBy && r !== null && !(r > 0 && r <= 100)) return setError("Commission must be between 0 and 100%.");
    const body = { name, owner_name: owner || null, phone: phone || null, email: email || null, sold_by: soldBy || null, commission_rate: soldBy ? r : null, note: note || null };
    setBusy(true);
    try {
      if (existing) {
        await api.updateClient(existing.id, body);
        toast(`${name.trim()} saved`);
      } else {
        const res = await api.addClient(body);
        toast(`${name.trim()} added as a client`);
        clientEditor.onCreated?.(res.id);
      }
      await reload();
      closeClientEditor();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={clientEditor.open} onClose={closeClientEditor} title={existing ? "Edit client" : "New client"}>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field">
          <span>Company name</span>
          <input data-autofocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Company name" />
        </label>
        <label className="field">
          <span>Owner or contact person <em>optional</em></span>
          <input value={owner} onChange={(e) => setOwner(e.target.value)} maxLength={80} />
        </label>
        <div className="field-pair">
          <label className="field">
            <span>Phone <em>optional</em></span>
            <input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} />
          </label>
          <label className="field">
            <span>Email <em>optional</em></span>
            <input type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={120} />
          </label>
        </div>
        <fieldset className="field sales-box">
          <legend>Brought in by</legend>
          {sales.length === 0 ? (
            <p className="help">Add a sales person under Team first.</p>
          ) : (
            <>
              <div className="chips">
                <label className="chip" data-on={!soldBy || undefined}>
                  <input type="radio" name="soldby" checked={!soldBy} onChange={() => setSoldBy("")} />
                  No sales person
                </label>
                {sales.map((p) => (
                  <label key={p.id} className="chip" data-on={soldBy === p.id || undefined}>
                    <input type="radio" name="soldby" checked={soldBy === p.id} onChange={() => pickSeller(p.id)} />
                    {p.name}
                  </label>
                ))}
              </div>
              {soldBy && (
                <div className="rate-row">
                  <label className="rate-input">
                    <input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} aria-label="Commission percent for this client" placeholder="5" />
                    <span>%</span>
                  </label>
                  <p className="commission-preview">Commission on every earning from this client. You can still change it on each entry.</p>
                </div>
              )}
            </>
          )}
        </fieldset>
        <label className="field">
          <span>Note <em>optional</em></span>
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="submit" className="btn primary" disabled={busy}>{busy ? "Saving…" : existing ? "Save client" : "Add client"}</button>
        </div>
      </form>
    </Sheet>
  );
}

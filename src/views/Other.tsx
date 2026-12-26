import { useEffect, useState, type FormEvent } from "react";
import { CATEGORY_LABEL, COMPANY, parseAmount, TYPE_LABEL, type EntryType } from "../../shared/model";
import { useStore } from "../lib/store";
import { api, type AuditRow } from "../lib/api";
import { dateTime, money, monthName, paiseToInput, timeAgo } from "../lib/format";
import { Amt, Icon, PageHead } from "../components/ui";
import { MonthChart, MonthTable } from "../components/charts";

export function Months() {
  const { summary: s } = useStore();
  if (!s) return null;
  return (
    <div>
      <PageHead title="Months" />
      <section className="panel"><MonthChart months={s.months} /></section>
      <section className="panel"><MonthTable months={s.months} /></section>
    </div>
  );
}

export function Bank() {
  const { summary: s, bankAppBalance, reload, toast, data } = useStore();
  const [val, setVal] = useState("");
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setVal(bankAppBalance !== null ? paiseToInput(bankAppBalance) : ""), [bankAppBalance]);
  if (!s || !data) return null;
  const updated = data.settings.find((x) => x.key === "bank_app_balance")?.updated_at;
  const diff = bankAppBalance === null ? null : s.bankShouldHave - bankAppBalance;

  async function save(ev: FormEvent) {
    ev.preventDefault();
    setErr(null);
    const v = val.trim() === "" ? null : parseAmount(val);
    if (val.trim() !== "" && v === null) return setErr("Enter the balance as an amount.");
    try {
      await api.setSetting("bank_app_balance", v);
      await reload();
      toast("Bank balance saved");
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  const steps: [string, number][] = [
    ["All earnings", s.totalEarnings],
    ["Less not received yet", -s.pending],
    ["Less paid from company bank", -s.companyExpenses],
    ["Less paid back to the team", -s.totalRepaid],
  ];
  return (
    <div>
      <PageHead title="Bank check" />
      <p className="lede">Compare what the entries say should be in the bank with what your bank app shows. A difference means an entry is missing or wrong.</p>
      <div className="grid-2">
        <section className="panel">
          <h2>What the entries add up to</h2>
          <ol className="calc">
            {steps.map(([label, v]) => (
              <li key={label}><span>{label}</span><Amt v={v} /></li>
            ))}
            <li className="calc-total"><span>Bank should have</span><Amt v={s.bankShouldHave} /></li>
          </ol>
        </section>
        <section className="panel">
          <h2>What your bank app shows</h2>
          <form className="inline-form stack" onSubmit={save}>
            <label className="field amount-field">
              <span>Balance in your bank app</span>
              <div className="amount-wrap">
                <span className="rupee" aria-hidden>₹</span>
                <input inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} placeholder="0" />
              </div>
              {updated && <small className="help">Last updated {timeAgo(updated)}</small>}
            </label>
            <button className="btn primary">Save balance</button>
            {err && <p className="form-error">{err}</p>}
          </form>
          {diff !== null && (
            <div className={`check-result ${diff === 0 ? "ok" : "off"}`}>
              <Icon name={diff === 0 ? "check" : "bank"} />
              {diff === 0 ? (
                <p>Matches. The entries and your bank agree.</p>
              ) : (
                <p>
                  Off by <Amt v={Math.abs(diff)} />. Your bank has {diff > 0 ? "less" : "more"} than the entries say. Look for a {diff > 0 ? "missing expense or repayment" : "missing earning"}.
                </p>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function describe(a: AuditRow) {
  let d: Record<string, unknown> = {};
  try { d = a.detail ? JSON.parse(a.detail) : {}; } catch { /* ignore */ }
  const after = (d.after ?? d) as Record<string, unknown>;
  const name = (after.details ?? after.name ?? "") as string;
  const amt = typeof after.amount === "number" ? ` (${money(after.amount)})` : "";
  const type = after.type ? `${TYPE_LABEL[after.type as EntryType]?.toLowerCase()} ` : "";
  switch (`${a.action}:${a.entity}`) {
    case "create:entry": return `Added ${type}"${name}"${amt}`;
    case "update:entry": return `Edited "${name}"${amt}`;
    case "delete:entry": return `Moved "${name}"${amt} to Trash`;
    case "restore:entry": return `Restored "${name}"${amt}`;
    case "create:person": return `Added ${after.role === "sales" ? "sales person" : "partner"} ${name}`;
    case "update:person": return `Updated ${name}`;
    case "create:client": return `Added client ${name}${after.owner_name ? ` (${after.owner_name})` : ""}`;
    case "update:client": return `Updated client ${name}`;
    case "update:setting": return a.entity_id === "bank_app_balance" ? `Set bank app balance to ${d.after ? money(Number(d.after)) : "blank"}` : "Changed a setting";
    case "import:spreadsheet": return `Imported ${(d.entries as number) ?? ""} entries from the spreadsheet`;
    case "import:agency": return "Set up clients, the sales team and expense categories";
    case "export:backup": return "Downloaded a backup";
    default: return `${a.action} ${a.entity}`;
  }
}

export function Activity() {
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api.audit().then((r) => setRows(r.audit)).catch((e) => setErr(e.message)); }, []);
  return (
    <div>
      <PageHead title="Activity" />
      <p className="lede">Every change is recorded with who made it, when, and from which country. This log can't be edited.</p>
      {err && <p className="form-error">{err}</p>}
      {rows && rows.length === 0 && <p className="muted">Nothing has changed yet.</p>}
      <ol className="activity">
        {rows?.map((a) => (
          <li key={a.id}>
            <span className="act-what">{describe(a)}</span>
            <span className="act-meta">{a.email}, {dateTime(a.at)}{a.country ? `, ${a.country}` : ""}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Settings() {
  const { data, trash, restoreEntry, toast, privacy, setPrivacy, live, clientName } = useStore();
  if (!data) return null;
  const stamp = new Date().toISOString().slice(0, 10);

  async function backup() {
    try {
      const all = await api.exportAll();
      download(`codifykit-accounts-${stamp}.json`, JSON.stringify(all, null, 2), "application/json");
      toast("Backup downloaded");
    } catch (e) {
      toast((e as Error).message);
    }
  }
  function csv() {
    // Prefix cells that a spreadsheet would treat as formulas.
    const cell = (v: unknown) => {
      let s = v === null || v === undefined ? "" : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const rows = [["Month", "Type", "Details", "Amount (INR)", "Paid by / owed to", "Client", "Category", "Note"]];
    for (const e of [...live].sort((a, b) => (a.month < b.month ? -1 : 1)))
      rows.push([monthName(e.month, "full"), TYPE_LABEL[e.type], e.details, (e.amount / 100).toFixed(2), e.party === COMPANY ? "Company" : e.party ?? "", clientName(e.client_id) ?? "", e.category ? CATEGORY_LABEL[e.category] : "", e.note ?? ""]);
    download(`codifykit-entries-${stamp}.csv`, "\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n"), "text/csv");
    toast("Spreadsheet downloaded");
  }

  return (
    <div>
      <PageHead title="Settings" />
      <section className="panel settings-list">
        <div className="setting">
          <div><h2>Signed in</h2><p className="muted">{data.email}</p></div>
          <a className="btn" href="/cdn-cgi/access/logout"><Icon name="out" size={18} /> Sign out</a>
        </div>
        <div className="setting">
          <div><h2>Hide amounts</h2><p className="muted">Blur every amount on screen, for when people can see your phone. Tap the eye in the top bar to switch.</p></div>
          <button className="switch" role="switch" aria-checked={privacy} onClick={() => setPrivacy(!privacy)}><span /></button>
        </div>
        <div className="setting">
          <div><h2>Download your data</h2><p className="muted">A full backup, or the entries as a spreadsheet that opens in Excel or Google Sheets.</p></div>
          <div className="btn-row">
            <button className="btn" onClick={backup}><Icon name="download" size={18} /> Backup</button>
            <button className="btn" onClick={csv}><Icon name="download" size={18} /> Spreadsheet</button>
          </div>
        </div>
      </section>

      <section className="panel">
        <h2>Trash</h2>
        {trash.length === 0 ? (
          <p className="muted">Nothing in Trash. Entries you remove land here so you can restore them.</p>
        ) : (
          <ul className="entry-list">
            {trash.map((e) => (
              <li key={e.id} className={`entry t-${e.type}`}>
                <div className="entry-main static">
                  <span className="entry-mark" aria-hidden />
                  <span className="entry-text">
                    <span className="entry-title">{e.details}</span>
                    <span className="entry-meta">{TYPE_LABEL[e.type]}, {monthName(e.month, "full")}, removed {timeAgo(e.deleted_at!)}</span>
                  </span>
                  <span className="entry-amt"><Amt v={e.amount} /></span>
                </div>
                <button className="mini-btn" onClick={() => restoreEntry(e).catch((err) => toast((err as Error).message))}>Restore</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel security">
        <h2><Icon name="shield" /> How this app is protected</h2>
        <ul>
          <li>Cloudflare Access checks your email with a one-time code before anything loads. Only approved emails get a code.</li>
          <li>The app checks Cloudflare's signed pass again on every request, and refuses anyone not on its own list.</li>
          <li>Data lives in a private Cloudflare D1 database, encrypted at rest, with every change logged under Activity.</li>
          <li>Pages can't be framed by other sites, and nothing is shared with third parties: no trackers, fonts or scripts from elsewhere.</li>
        </ul>
      </section>
    </div>
  );
}

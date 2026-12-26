import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { useStore, type Route } from "../lib/store";
import { money } from "../lib/format";
import { Amt, Icon, reducedMotion } from "../components/ui";
import { CoverageBar, MonthChart } from "../components/charts";
import { EntryRow } from "./Entries";

/** Counts a number up from zero once, on first render. */
function CountUp({ v }: { v: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const done = useRef(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (done.current || reducedMotion()) { el.textContent = money(v); return; }
    done.current = true;
    const o = { n: 0 };
    const t = gsap.to(o, { n: v, duration: 1.2, ease: "power3.out", delay: 0.15, onUpdate: () => (el.textContent = money(Math.round(o.n))) });
    return () => { t.kill(); el.textContent = money(v); };
  }, [v]);
  return <span className="amt" ref={ref}>{money(v)}</span>;
}

export function Overview({ go }: { go: (r: Route) => void }) {
  const { summary: s, live, openEditor, bankAppBalance } = useStore();
  const hero = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    if (!hero.current || reducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.from(".hero-line", { y: 28, opacity: 0, duration: 0.8, ease: "expo.out", stagger: 0.09 });
    }, hero);
    return () => ctx.revert();
  }, []);

  if (!s) return null;
  const pct = Math.round(s.coverage * 100);
  const recent = [...live].sort((a, b) => (b.created_at > a.created_at ? 1 : -1)).slice(0, 6);
  const pending = live.filter((e) => e.type === "pending");
  const bankOff = bankAppBalance !== null && bankAppBalance !== s.bankShouldHave;

  return (
    <div className="overview">
      <section className="hero" ref={hero} aria-label="Where the money stands">
        <p className="hero-statement">
          <span className="hero-line">
            <CountUp v={s.bankShouldHave} /> in the bank
          </span>{" "}
          <span className="hero-line hero-sub">
            {s.totalOwed > 0 ? (
              <>covers {pct}% of the <Amt v={s.totalOwed} /> owed to partners.</>
            ) : (
              <>and nobody is owed anything.</>
            )}
          </span>
        </p>
        {s.short > 0 && (
          <p className="hero-note hero-line">
            <Amt v={s.short} /> more is needed to pay everyone back.
          </p>
        )}
        <CoverageBar people={s.people} totalOwed={s.totalOwed} />
      </section>

      {bankOff && (
        <button className="alert" onClick={() => go("/bank")}>
          <Icon name="bank" />
          <span>Your bank app shows <Amt v={bankAppBalance!} />, but entries add up to <Amt v={s.bankShouldHave} />. Check the bank.</span>
        </button>
      )}

      <dl className="totals">
        <div><dt>Earned</dt><dd><Amt v={s.totalEarnings} /></dd></div>
        <div><dt>Spent</dt><dd><Amt v={s.totalExpenses} /></dd></div>
        <div><dt>{s.profit < 0 ? "Loss so far" : "Profit so far"}</dt><dd className={s.profit < 0 ? "neg" : "pos"}><Amt v={Math.abs(s.profit)} /></dd></div>
        <div><dt>Waiting to receive</dt><dd><Amt v={s.pending} /></dd></div>
      </dl>

      <div className="grid-2">
        <section className="panel">
          <header className="panel-head">
            <h2>Month by month</h2>
            <button className="link-btn" onClick={() => go("/months")}>Open months</button>
          </header>
          <MonthChart months={s.months} />
        </section>

        <section className="panel">
          <header className="panel-head">
            <h2>Owed to partners</h2>
            <button className="link-btn" onClick={() => go("/partners")}>Open partners</button>
          </header>
          <ul className="owed-list">
            {s.people.map((p) => (
              <li key={p.name}>
                <div className="owed-name">
                  <strong>{p.name}</strong>
                  <small>spent <Amt v={p.spent} compact />, repaid <Amt v={p.repaid} compact /></small>
                </div>
                <div className="owed-amt">
                  <Amt v={p.owed} />
                  {p.owed > 0 && (
                    <button className="mini-btn" onClick={() => openEditor(undefined, { type: "repayment", party: p.name, details: `Repaid to ${p.name}` })}>
                      Repay
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {pending.length > 0 && (
            <>
              <h3 className="sub-head">Waiting to receive</h3>
              <ul className="entry-list compact">
                {pending.map((e) => <EntryRow key={e.id} e={e} />)}
              </ul>
            </>
          )}
        </section>
      </div>

      <section className="panel">
        <header className="panel-head">
          <h2>Recently added</h2>
          <button className="link-btn" onClick={() => go("/entries")}>All entries</button>
        </header>
        {recent.length ? (
          <ul className="entry-list">{recent.map((e) => <EntryRow key={e.id} e={e} showMonth />)}</ul>
        ) : (
          <div className="empty">
            <p>No entries yet. Add the first expense or earning to start the books.</p>
            <button className="btn primary" onClick={() => openEditor()}>Add entry</button>
          </div>
        )}
      </section>
    </div>
  );
}

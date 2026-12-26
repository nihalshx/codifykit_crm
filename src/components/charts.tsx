import { useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import type { MonthRow, PersonBalance } from "../../shared/model";
import { money, moneyShort, monthName } from "../lib/format";
import { Amt, reducedMotion } from "./ui";

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/**
 * One bar = everything the company owes partners. Each partner is a segment sized by
 * what they're owed; the solid part is what today's bank balance would pay them.
 */
export function CoverageBar({ people, totalOwed }: { people: PersonBalance[]; totalOwed: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const owed = people.filter((p) => p.owed > 0);

  useLayoutEffect(() => {
    if (!ref.current || reducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.from(".cov-fill", { scaleX: 0, transformOrigin: "left center", duration: 1.1, ease: "expo.out", stagger: 0.12, delay: 0.35 });
      gsap.from(".cov-seg", { opacity: 0, duration: 0.4, stagger: 0.08, delay: 0.15 });
    }, ref);
    return () => ctx.revert();
  }, [totalOwed]);

  if (totalOwed <= 0) return <p className="cov-empty">Nobody is owed money right now.</p>;

  return (
    <div className="coverage" ref={ref}>
      <div className="cov-track" role="img" aria-label={owed.map((p) => `${p.name}: owed ${money(p.owed)}, bank covers ${money(p.fairShare)}`).join("; ")}>
        {owed.map((p) => (
          <div key={p.name} className="cov-seg" style={{ flexGrow: p.owed }}>
            <div className="cov-fill" style={{ width: `${(p.fairShare / p.owed) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="cov-labels">
        {owed.map((p) => (
          <div key={p.name} className="cov-label" style={{ flexGrow: p.owed }}>
            <strong>{p.name}</strong>
            <span><Amt v={p.fairShare} compact /> of <Amt v={p.owed} compact /></span>
          </div>
        ))}
      </div>
      <div className="cov-key">
        <span><i className="key-solid" />Bank can pay now</span>
        <span><i className="key-hatch" />Still to find</span>
      </div>
    </div>
  );
}

const niceStep = (range: number) => {
  const raw = range / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const n = raw / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
};

export function MonthChart({ months }: { months: MonthRow[] }) {
  const [wrap, width] = useWidth<HTMLDivElement>();
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);

  useLayoutEffect(() => {
    if (!svgRef.current || reducedMotion() || !width) return;
    const ctx = gsap.context(() => {
      gsap.from(".bar", { scaleY: 0, transformOrigin: "50% 100%", duration: 0.7, ease: "power3.out", stagger: 0.04 });
      const line = svgRef.current!.querySelector<SVGPathElement>(".run-line");
      if (line) {
        const len = line.getTotalLength();
        gsap.fromTo(line, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 1, ease: "power2.inOut", delay: 0.3, clearProps: "strokeDasharray,strokeDashoffset" });
      }
    }, svgRef);
    return () => ctx.revert();
  }, [months, width > 0]);

  if (!months.length) return <p className="muted">Add an earning or expense to see months here.</p>;

  const H = 240, padL = 48, padR = 8, padT = 12, padB = 28;
  const W = Math.max(width, 280);
  const vals = months.flatMap((m) => [m.earnings, m.expenses, m.running, 0]);
  let max = Math.max(...vals), min = Math.min(...vals);
  const step = niceStep(max - min);
  max = Math.ceil(max / step) * step;
  min = Math.floor(min / step) * step;
  const y = (v: number) => padT + ((max - v) / (max - min || 1)) * (H - padT - padB);
  const band = (W - padL - padR) / months.length;
  const barW = Math.min(28, (band - 18) / 2);
  const cx = (i: number) => padL + band * i + band / 2;
  const ticks: number[] = [];
  for (let t = min; t <= max + 1; t += step) ticks.push(t);
  const runPath = months.map((m, i) => `${i ? "L" : "M"}${cx(i)},${y(m.running)}`).join("");
  const r = 4;
  // Bar with rounded data end, square at the baseline. Negative values never occur for bars.
  const barPath = (x: number, v: number) => {
    const top = y(v), base = y(0), h = base - top;
    if (h < 1) return "";
    const rr = Math.min(r, h, barW / 2);
    return `M${x},${base}V${top + rr}Q${x},${top} ${x + rr},${top}H${x + barW - rr}Q${x + barW},${top} ${x + barW},${top + rr}V${base}Z`;
  };
  const tip = hover !== null ? months[hover] : null;

  return (
    <div className="month-chart">
      <div className="chart-bar">
        <div className="legend">
          <span><i className="sw sw-earn" />Earnings</span>
          <span><i className="sw sw-exp" />Expenses</span>
          <span><i className="sw sw-run" />Running total</span>
        </div>
        <button className="link-btn" onClick={() => setAsTable((v) => !v)}>{asTable ? "Show chart" : "Show as table"}</button>
      </div>
      {asTable ? (
        <MonthTable months={months} />
      ) : (
        <div className="chart-wrap" ref={wrap} onMouseLeave={() => setHover(null)}>
          {width > 0 && (
            <svg ref={svgRef} width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Earnings and expenses by month">
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} className={t === 0 ? "axis-zero" : "grid"} />
                  <text x={padL - 8} y={y(t)} dy="0.32em" textAnchor="end" className="tick">{moneyShort(t)}</text>
                </g>
              ))}
              {months.map((m, i) => (
                <g key={m.month}>
                  {hover === i && <rect className="hover-band" x={padL + band * i + 2} width={band - 4} y={padT} height={H - padT - padB} rx={6} />}
                  <path className="bar bar-earn" d={barPath(cx(i) - barW - 1, m.earnings)} />
                  <path className="bar bar-exp" d={barPath(cx(i) + 1, m.expenses)} />
                  <text x={cx(i)} y={H - 8} textAnchor="middle" className="tick">{monthName(m.month, "short")}</text>
                </g>
              ))}
              <path className="run-line" d={runPath} />
              {months.map((m, i) => (
                <circle key={m.month} cx={cx(i)} cy={y(m.running)} r={hover === i ? 5 : 4} className="run-dot" />
              ))}
              {months.map((m, i) => (
                <rect
                  key={m.month}
                  x={padL + band * i}
                  y={0}
                  width={band}
                  height={H}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                  onTouchStart={() => setHover(i)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  tabIndex={0}
                  aria-label={`${monthName(m.month, "full")}: earned ${money(m.earnings)}, spent ${money(m.expenses)}`}
                />
              ))}
            </svg>
          )}
          {tip && hover !== null && (
            <div className="chart-tip" style={{ left: Math.min(Math.max(cx(hover), 90), W - 90) }}>
              <strong>{monthName(tip.month, "full")}</strong>
              <dl>
                <dt><i className="sw sw-earn" />Earnings</dt><dd><Amt v={tip.earnings} /></dd>
                <dt><i className="sw sw-exp" />Expenses</dt><dd><Amt v={tip.expenses} /></dd>
                <dt>Profit or loss</dt><dd className={tip.profit < 0 ? "neg" : "pos"}><Amt v={tip.profit} sign /></dd>
                <dt><i className="sw sw-run" />Running total</dt><dd><Amt v={tip.running} /></dd>
              </dl>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function MonthTable({ months }: { months: MonthRow[] }) {
  const t = months.reduce((a, m) => ({ e: a.e + m.earnings, x: a.x + m.expenses }), { e: 0, x: 0 });
  return (
    <div className="table-scroll">
      <table className="num-table">
        <thead>
          <tr><th scope="col">Month</th><th scope="col">Earnings</th><th scope="col">Expenses</th><th scope="col">Profit or loss</th><th scope="col">Running total</th></tr>
        </thead>
        <tbody>
          {months.map((m) => (
            <tr key={m.month}>
              <th scope="row">{monthName(m.month, "full")}</th>
              <td><Amt v={m.earnings} /></td>
              <td><Amt v={m.expenses} /></td>
              <td className={m.profit < 0 ? "neg" : "pos"}><Amt v={m.profit} sign /></td>
              <td><Amt v={m.running} /></td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><th scope="row">Total</th><td><Amt v={t.e} /></td><td><Amt v={t.x} /></td><td className={t.e - t.x < 0 ? "neg" : "pos"}><Amt v={t.e - t.x} sign /></td><td /></tr>
        </tfoot>
      </table>
    </div>
  );
}

const pct = (v: number, total: number) => {
  const p = (v / total) * 100;
  return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`;
};

/** Grows bars from zero once they mount (skipped for reduced motion). */
function useGrow<T extends HTMLElement = HTMLDivElement>(dep: unknown) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    if (!ref.current || reducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.from(".grow", { scaleX: 0, transformOrigin: "left center", duration: 0.9, ease: "expo.out", stagger: 0.06, delay: 0.1 });
    }, ref);
    return () => ctx.revert();
  }, [dep]);
  return ref;
}

/** Money in vs money out, on one scale, with the gap spelled out. */
export function InOut({ earned, spent }: { earned: number; spent: number }) {
  const ref = useGrow(earned + spent);
  const max = Math.max(earned, spent, 1);
  const diff = earned - spent;
  return (
    <div className="inout" ref={ref}>
      <div className="io-row">
        <span className="io-label">Money in</span>
        <div className="io-track"><div className="io-bar grow bar-in" style={{ width: `${(earned / max) * 100}%` }} /></div>
        <Amt v={earned} className="io-amt" />
      </div>
      <div className="io-row">
        <span className="io-label">Money out</span>
        <div className="io-track"><div className="io-bar grow bar-out" style={{ width: `${(spent / max) * 100}%` }} /></div>
        <Amt v={spent} className="io-amt" />
      </div>
      <p className={`io-verdict ${diff < 0 ? "neg" : "pos"}`}>
        {diff < 0 ? <>Spent <Amt v={-diff} /> more than earned so far</> : diff > 0 ? <>Kept <Amt v={diff} /> after all costs</> : <>Broke even</>}
      </p>
    </div>
  );
}

/** Ranked horizontal bars, one hue, every row named and valued. */
export function BarList({ items, tone, empty }: { items: { key: string; label: string; amount: number; sub?: string }[]; tone: "earn" | "exp"; empty: string }) {
  const shown = items.filter((i) => i.amount > 0);
  const ref = useGrow<HTMLUListElement>(shown.map((i) => i.amount).join());
  if (!shown.length) return <p className="muted">{empty}</p>;
  const max = Math.max(...shown.map((i) => i.amount));
  const total = shown.reduce((a, i) => a + i.amount, 0);
  return (
    <ul className="barlist" ref={ref}>
      {shown.map((i) => (
        <li key={i.key}>
          <div className="bl-text">
            <span className="bl-label">{i.label}{i.sub && <small>{i.sub}</small>}</span>
            <span className="bl-amt"><Amt v={i.amount} compact /> <small>{pct(i.amount, total)}</small></span>
          </div>
          <div className="bl-track"><div className={`bl-bar grow bar-${tone}`} style={{ width: `${Math.max(1.5, (i.amount / max) * 100)}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

const PAYER_SLOTS = 3;
/** One bar split by who paid for expenses: partners in fixed hues, the company bank in gray. */
export function WhoPaid({ slices, partnerOrder }: { slices: { key: string; label: string; amount: number }[]; partnerOrder: string[] }) {
  const ref = useGrow(slices.map((s) => s.amount).join());
  const shown = slices.filter((s) => s.amount > 0);
  if (!shown.length) return <p className="muted">No expenses yet.</p>;
  const total = shown.reduce((a, s) => a + s.amount, 0);
  // Colour follows the person (their place in the team list), never their rank.
  const slot = (key: string) => {
    if (key === "Company") return "company";
    const i = partnerOrder.indexOf(key);
    return i >= 0 && i < PAYER_SLOTS ? `p${i + 1}` : "other";
  };
  return (
    <div className="whopaid" ref={ref}>
      <div className="wp-track" role="img" aria-label={shown.map((s) => `${s.label} paid ${money(s.amount)}`).join("; ")}>
        {shown.map((s) => (
          <div key={s.key} className={`wp-seg grow wp-${slot(s.key)}`} style={{ flexGrow: s.amount }} />
        ))}
      </div>
      <ul className="wp-legend">
        {shown.map((s) => (
          <li key={s.key}>
            <i className={`sw wp-${slot(s.key)}`} />
            <span className="wp-name">{s.label}</span>
            <span className="wp-amt"><Amt v={s.amount} compact /></span>
            <span className="wp-pct">{pct(s.amount, total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

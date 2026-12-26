import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import gsap from "gsap";
import logoRaw from "../assets/logo.svg?raw";
import iconRaw from "../assets/icon.svg?raw";
import { useStore } from "../lib/store";
import { money } from "../lib/format";

// Brand marks recoloured to follow the theme.
const themed = (svg: string) => svg.replace(/fill="#000000"/g, 'fill="currentColor"').replace(/<title>.*?<\/title>/, "");
const LOGO = themed(logoRaw);
const ICON = themed(iconRaw);

export function Logo({ className }: { className?: string }) {
  return <span className={`logo ${className ?? ""}`} role="img" aria-label="Codifykit" dangerouslySetInnerHTML={{ __html: LOGO }} />;
}
export function BrandIcon({ className }: { className?: string }) {
  return <span className={`brand-icon ${className ?? ""}`} aria-hidden dangerouslySetInnerHTML={{ __html: ICON }} />;
}

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Amount text, hidden behind a blur when privacy mode is on. */
export function Amt({ v, sign, compact, className }: { v: number; sign?: boolean; compact?: boolean; className?: string }) {
  return <span className={`amt ${className ?? ""}`}>{money(v, { sign, compact })}</span>;
}

const paths: Record<string, string> = {
  home: "M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-5.5h-5V21H5a1 1 0 0 1-1-1z",
  list: "M8 6.5h12M8 12h12M8 17.5h12M4 6.5h.01M4 12h.01M4 17.5h.01",
  people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6.5 9c0-3.3 2.9-5.5 6.5-5.5s6.5 2.2 6.5 5.5M16 4.3a3.5 3.5 0 0 1 0 6.4M18.5 14.8c1.8.8 3 2.6 3 5.2",
  chart: "M4 20h16M7 16v-5M12 16V7M17 16v-8",
  bank: "M3.5 9.5 12 4l8.5 5.5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3.5 20.5h17",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13.5V12l3 2",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.5 7.5 0 0 0-.1-1.3l2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-2.2-1.3L14.4 3h-4l-.4 2.4a7.4 7.4 0 0 0-2.2 1.3l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 2.6l-2 1.6 2 3.4 2.4-1a7.4 7.4 0 0 0 2.2 1.3l.4 2.4h4l.4-2.4a7.4 7.4 0 0 0 2.2-1.3l2.4 1 2-3.4-2-1.6c.1-.4.1-.9.1-1.3Z",
  plus: "M12 5v14M5 12h14",
  briefcase: "M4 8.5h16v10a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5zM9 8.5V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v2.5M4 13h16",
  eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Zm9.5 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  eyeOff: "M3 3l18 18M10.6 5.6c.5-.1 1-.1 1.4-.1 6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.9 3.7M6.6 6.6C4 8.3 2.5 12 2.5 12S6 18.5 12 18.5c1.7 0 3.2-.5 4.5-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2",
  close: "M6 6l12 12M18 6 6 18",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm9 3-4-4",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  check: "M5 12.5 10 17 19 7",
  out: "M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10",
  download: "M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19.5h14",
  shield: "M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6z",
  trash: "M4.5 7h15M10 11v6M14 11v6M6 7l1 12.5a1.5 1.5 0 0 0 1.5 1.5h7a1.5 1.5 0 0 0 1.5-1.5L18 7M9 7V4.5h6V7",
};

export function Icon({ name, size = 20 }: { name: keyof typeof paths | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={paths[name]} />
    </svg>
  );
}

/** Bottom sheet on phones, side panel on wide screens. Animated with GSAP. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const shown = useRef(false);
  const lastFocus = useRef<Element | null>(null);

  useLayoutEffect(() => {
    const el = root.current, p = panel.current;
    if (!el || !p) return;
    const wide = window.matchMedia("(min-width: 900px)").matches;
    const from = wide ? { xPercent: 100, yPercent: 0 } : { yPercent: 100, xPercent: 0 };
    const d = reducedMotion() ? 0 : 1;
    if (open && !shown.current) {
      shown.current = true;
      lastFocus.current = document.activeElement;
      el.hidden = false;
      document.body.classList.add("sheet-open");
      gsap.fromTo(el.querySelector(".scrim"), { opacity: 0 }, { opacity: 1, duration: 0.25 * d });
      gsap.fromTo(p, from, { xPercent: 0, yPercent: 0, duration: 0.45 * d, ease: "expo.out" });
      setTimeout(() => (p.querySelector("[data-autofocus]") as HTMLElement | null)?.focus(), 60);
    } else if (!open && shown.current) {
      shown.current = false;
      gsap.to(el.querySelector(".scrim"), { opacity: 0, duration: 0.2 * d });
      gsap.to(p, {
        ...from,
        duration: 0.3 * d,
        ease: "power2.in",
        onComplete: () => {
          el.hidden = true;
          if (!document.querySelector(".sheet:not([hidden])")) document.body.classList.remove("sheet-open");
          (lastFocus.current as HTMLElement | null)?.focus?.();
        },
      });
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // Escape closes only the sheet on top.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const open = [...document.querySelectorAll<HTMLElement>(".sheet:not([hidden])")];
      if (open[open.length - 1] === root.current) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <div className="sheet" ref={root} hidden>
      <div className="scrim" onClick={onClose} />
      <div className="sheet-panel" ref={panel} role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-grip" aria-hidden />
        <header className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </header>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function Toasts() {
  const { toasts, dismissToast } = useStore();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <ToastItem key={t.id} text={t.text} undo={t.undo} onDone={() => dismissToast(t.id)} />
      ))}
    </div>
  );
}

function ToastItem({ text, undo, onDone }: { text: string; undo?: () => void; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ref.current && !reducedMotion()) gsap.from(ref.current, { y: 16, opacity: 0, duration: 0.35, ease: "back.out(1.6)" });
  }, []);
  return (
    <div className="toast" ref={ref}>
      <span>{text}</span>
      {undo && (
        <button onClick={() => { undo(); onDone(); }}>Undo</button>
      )}
    </div>
  );
}

export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="page-head">
      <h1>{title}</h1>
      {children && <div className="page-actions">{children}</div>}
    </div>
  );
}

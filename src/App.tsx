import { useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { useRoute, useStore, type Route } from "./lib/store";
import { BrandIcon, Icon, Logo, reducedMotion, Toasts } from "./components/ui";
import { EntryEditor } from "./components/EntryEditor";
import { Overview } from "./views/Overview";
import { Entries } from "./views/Entries";
import { Team } from "./views/Team";
import { Clients } from "./views/Clients";
import { ClientEditor } from "./components/ClientEditor";
import { Activity, Bank, Months, Settings } from "./views/Other";

const NAV: { route: Route; label: string; icon: string; mobile?: boolean }[] = [
  { route: "/", label: "Overview", icon: "home", mobile: true },
  { route: "/entries", label: "Entries", icon: "list", mobile: true },
  { route: "/clients", label: "Clients", icon: "briefcase", mobile: true },
  { route: "/team", label: "Team", icon: "people" },
  { route: "/months", label: "Months", icon: "chart" },
  { route: "/bank", label: "Bank check", icon: "bank" },
  { route: "/activity", label: "Activity", icon: "clock" },
  { route: "/settings", label: "Settings", icon: "gear" },
];

export function App() {
  const { data, error, reload, openEditor, privacy, setPrivacy } = useStore();
  const [route, go] = useRoute();
  const [moreOpen, setMoreOpen] = useState(false);
  const main = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    if (main.current && !reducedMotion()) gsap.fromTo(main.current, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.3, ease: "power2.out" });
  }, [route]);

  const nav = (r: Route) => { setMoreOpen(false); go(r); };
  const label = NAV.find((n) => n.route === route)?.label ?? "Overview";

  if (!data) {
    return (
      <div className="boot">
        <BrandIcon className="boot-icon" />
        {error ? (
          <>
            <p>{error}</p>
            <button className="btn primary" onClick={reload}>Try again</button>
          </>
        ) : (
          <p className="sr-only">Loading your accounts</p>
        )}
      </div>
    );
  }

  return (
    <div className={`shell ${privacy ? "private" : ""}`}>
      <a href="#main" className="skip">Skip to content</a>
      <aside className="sidebar">
        <Logo className="side-logo" />
        <button className="btn primary add-side" onClick={() => openEditor()}><Icon name="plus" size={18} /> Add entry</button>
        <nav aria-label="Main">
          {NAV.map((n) => (
            <a key={n.route} href={n.route} aria-current={route === n.route ? "page" : undefined} onClick={(e) => { e.preventDefault(); nav(n.route); }}>
              <Icon name={n.icon} /> {n.label}
            </a>
          ))}
        </nav>
        <div className="side-foot">
          <button className="icon-btn" onClick={() => setPrivacy(!privacy)} aria-pressed={privacy} aria-label={privacy ? "Show amounts" : "Hide amounts"}>
            <Icon name={privacy ? "eyeOff" : "eye"} />
          </button>
          <span className="who" title={data.email}>{data.email}</span>
        </div>
      </aside>

      <header className="topbar">
        <BrandIcon className="top-icon" />
        <span className="top-title">{label}</span>
        <button className="icon-btn" onClick={() => setPrivacy(!privacy)} aria-pressed={privacy} aria-label={privacy ? "Show amounts" : "Hide amounts"}>
          <Icon name={privacy ? "eyeOff" : "eye"} />
        </button>
      </header>

      <main id="main" ref={main} tabIndex={-1}>
        {route === "/" && <Overview go={nav} />}
        {route === "/entries" && <Entries />}
        {route === "/clients" && <Clients />}
        {route === "/team" && <Team />}
        {route === "/months" && <Months />}
        {route === "/bank" && <Bank />}
        {route === "/activity" && <Activity />}
        {route === "/settings" && <Settings />}
      </main>

      <nav className="tabbar" aria-label="Main">
        {NAV.filter((n) => n.mobile).slice(0, 2).map((n) => (
          <a key={n.route} href={n.route} aria-current={route === n.route ? "page" : undefined} onClick={(e) => { e.preventDefault(); nav(n.route); }}>
            <Icon name={n.icon} /><span>{n.label}</span>
          </a>
        ))}
        <button className="tab-add" onClick={() => openEditor()} aria-label="Add entry"><Icon name="plus" size={26} /></button>
        <a href="/clients" aria-current={route === "/clients" ? "page" : undefined} onClick={(e) => { e.preventDefault(); nav("/clients"); }}>
          <Icon name="briefcase" /><span>Clients</span>
        </a>
        <button aria-expanded={moreOpen} aria-current={!["/", "/entries", "/clients"].includes(route) ? "page" : undefined} onClick={() => setMoreOpen((v) => !v)}>
          <Icon name="more" /><span>More</span>
        </button>
        {moreOpen && (
          <div className="more-pop">
            {NAV.filter((n) => !n.mobile).map((n) => (
              <a key={n.route} href={n.route} aria-current={route === n.route ? "page" : undefined} onClick={(e) => { e.preventDefault(); nav(n.route); }}>
                <Icon name={n.icon} /> {n.label}
              </a>
            ))}
          </div>
        )}
      </nav>

      <EntryEditor />
      <ClientEditor />
      <Toasts />
    </div>
  );
}

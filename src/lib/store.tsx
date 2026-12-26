import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { summarize, type Entry, type EntryInput, type Summary } from "../../shared/model";
import { api, type AppData } from "./api";

interface Toast { id: number; text: string; undo?: () => void }

interface Store {
  data: AppData | null;
  error: string | null;
  summary: Summary | null;
  live: Entry[];
  trash: Entry[];
  bankAppBalance: number | null;
  partners: string[]; // active partner names
  salesPeople: string[]; // active sales names
  clientName: (id: string | null) => string | null;
  clientEditor: { open: boolean; id?: string; onCreated?: (id: string) => void };
  openClientEditor: (id?: string, onCreated?: (id: string) => void) => void;
  closeClientEditor: () => void;
  reload: () => Promise<void>;
  saveEntry: (input: EntryInput, id?: string) => Promise<void>;
  removeEntry: (e: Entry, message?: string) => Promise<void>;
  restoreEntry: (e: Entry) => Promise<void>;
  toasts: Toast[];
  toast: (text: string, undo?: () => void) => void;
  dismissToast: (id: number) => void;
  editor: { open: boolean; entry?: Entry; preset?: Partial<EntryInput> };
  openEditor: (entry?: Entry, preset?: Partial<EntryInput>) => void;
  closeEditor: () => void;
  privacy: boolean;
  setPrivacy: (v: boolean) => void;
}

const Ctx = createContext<Store | null>(null);
let toastId = 0;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [editor, setEditor] = useState<Store["editor"]>({ open: false });
  const [clientEditor, setClientEditor] = useState<Store["clientEditor"]>({ open: false });
  const [privacy, setPrivacyState] = useState(() => localStorage.getItem("ck-privacy") === "1");

  const reload = useCallback(async () => {
    try {
      setData(await api.data());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    reload();
    const onFocus = () => document.visibilityState === "visible" && reload();
    document.addEventListener("visibilitychange", onFocus);
    return () => document.removeEventListener("visibilitychange", onFocus);
  }, [reload]);

  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback(
    (text: string, undo?: () => void) => {
      const id = ++toastId;
      setToasts((t) => [...t.slice(-2), { id, text, undo }]);
      setTimeout(() => dismissToast(id), undo ? 7000 : 3500);
    },
    [dismissToast],
  );

  const saveEntry = useCallback(
    async (input: EntryInput, id?: string) => {
      if (id) await api.updateEntry(id, input);
      else await api.createEntry(input);
      await reload();
      toast(id ? "Changes saved" : "Entry added");
    },
    [reload, toast],
  );

  const restoreEntry = useCallback(
    async (e: Entry) => {
      await api.restoreEntry(e.id);
      await reload();
      toast(`Restored ${e.details}`);
    },
    [reload, toast],
  );

  const removeEntry = useCallback(
    async (e: Entry, message?: string) => {
      await api.deleteEntry(e.id);
      await reload();
      toast(message ?? `Moved ${e.details} to Trash`, () => restoreEntry(e).catch((err) => toast((err as Error).message)));
    },
    [reload, toast, restoreEntry],
  );

  const setPrivacy = useCallback((v: boolean) => {
    localStorage.setItem("ck-privacy", v ? "1" : "0");
    setPrivacyState(v);
  }, []);

  const value = useMemo<Store>(() => {
    const live = data?.entries.filter((e) => !e.deleted_at) ?? [];
    const trash = data?.entries.filter((e) => e.deleted_at) ?? [];
    const bankRaw = data?.settings.find((s) => s.key === "bank_app_balance")?.value;
    return {
      data,
      error,
      summary: data ? summarize(data.entries, data.people, data.clients) : null,
      live,
      trash,
      bankAppBalance: bankRaw ? Number(bankRaw) : null,
      partners: data?.people.filter((p) => p.active && p.role === "partner").map((p) => p.name) ?? [],
      salesPeople: data?.people.filter((p) => p.active && p.role === "sales").map((p) => p.name) ?? [],
      clientName: (id) => (id ? data?.clients.find((c) => c.id === id)?.name ?? null : null),
      clientEditor,
      openClientEditor: (id, onCreated) => setClientEditor({ open: true, id, onCreated }),
      closeClientEditor: () => setClientEditor((c) => ({ ...c, open: false })),
      reload,
      saveEntry,
      removeEntry,
      restoreEntry,
      toasts,
      toast,
      dismissToast,
      editor,
      openEditor: (entry, preset) => setEditor({ open: true, entry, preset }),
      closeEditor: () => setEditor((e) => ({ ...e, open: false })),
      privacy,
      setPrivacy,
    };
  }, [data, error, reload, saveEntry, removeEntry, restoreEntry, toasts, toast, dismissToast, editor, clientEditor, privacy, setPrivacy]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside provider");
  return s;
}

// ---------- tiny router ----------
export type Route = "/" | "/entries" | "/clients" | "/team" | "/months" | "/bank" | "/activity" | "/settings";
const ROUTES: Route[] = ["/", "/entries", "/clients", "/team", "/months", "/bank", "/activity", "/settings"];

export function useRoute(): [Route, (r: Route) => void] {
  const read = () => {
    const p = window.location.pathname.replace(/\/+$/, "") || "/";
    return (ROUTES.includes(p as Route) ? p : "/") as Route;
  };
  const [route, setRoute] = useState<Route>(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);
  const go = useCallback((r: Route) => {
    if (r !== window.location.pathname) window.history.pushState(null, "", r);
    setRoute(r);
    window.scrollTo({ top: 0 });
  }, []);
  return [route, go];
}

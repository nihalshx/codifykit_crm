import type { Client, Entry, EntryInput, Person, Role } from "../../shared/model";

export interface Setting { key: string; value: string; updated_at: string }
export interface AppData { email: string; entries: Entry[]; people: Person[]; clients: Client[]; settings: Setting[] }
export type ClientInput = Partial<Omit<Client, "id" | "active">> & { name: string; active?: boolean };
export interface AuditRow { id: number; at: string; email: string; action: string; entity: string; entity_id: string | null; detail: string | null; country: string | null }

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: { "X-Codifykit": "1", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "You're offline. Check your connection and try again.");
  }
  // Access session expired: Cloudflare answers with a redirect to its sign-in page.
  if (res.status === 401 || res.redirected || (res.headers.get("Content-Type") ?? "").includes("text/html")) {
    window.location.reload();
    throw new ApiError(401, "Your session ended. Sign in again.");
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? "That didn't save. Try again.");
  return data;
}

export const api = {
  data: () => call<AppData>("GET", "/api/data"),
  createEntry: (e: EntryInput) => call<{ entry: Entry }>("POST", "/api/entries", e),
  updateEntry: (id: string, e: EntryInput) => call<{ entry: Entry }>("PUT", `/api/entries/${id}`, e),
  deleteEntry: (id: string) => call<{ ok: true }>("DELETE", `/api/entries/${id}`),
  restoreEntry: (id: string) => call<{ entry: Entry }>("POST", `/api/entries/${id}/restore`),
  addPerson: (p: { name: string; role: Role; commission_rate?: number | null }) => call<{ people: Person[] }>("POST", "/api/people", p),
  updatePerson: (id: string, patch: { name?: string; active?: boolean; role?: Role; commission_rate?: number | null }) => call<{ people: Person[] }>("PUT", `/api/people/${id}`, patch),
  addClient: (c: ClientInput) => call<{ clients: Client[]; id: string }>("POST", "/api/clients", c),
  updateClient: (id: string, c: Partial<ClientInput>) => call<{ clients: Client[] }>("PUT", `/api/clients/${id}`, c),
  setSetting: (key: string, value: number | null) => call<{ ok: true }>("PUT", "/api/settings", { key, value }),
  audit: () => call<{ audit: AuditRow[] }>("GET", "/api/audit?limit=300"),
  exportAll: () => call<Record<string, unknown>>("GET", "/api/export"),
};

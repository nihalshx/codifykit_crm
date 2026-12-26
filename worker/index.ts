import { authenticate, type AuthEnv } from "./auth";
import {
  commissionFor,
  parseClientInput,
  parseEntryInput,
  parsePersonInput,
  type Client,
  type Entry,
  type EntryInput,
  type Person,
} from "../shared/model";

interface Env extends AuthEnv {
  DB: D1Database;
  ASSETS: Fetcher;
}

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'", // GSAP writes inline transforms
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "base-uri 'none'",
  "object-src 'none'",
  "upgrade-insecure-requests",
].join("; ");

function secure(res: Response, opts: { noStore?: boolean } = {}): Response {
  const r = new Response(res.body, res);
  const h = r.headers;
  h.set("Content-Security-Policy", CSP);
  h.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
  h.set("X-Content-Type-Options", "nosniff");
  h.set("X-Frame-Options", "DENY");
  h.set("Referrer-Policy", "no-referrer");
  h.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()");
  h.set("Cross-Origin-Opener-Policy", "same-origin");
  h.set("Cross-Origin-Resource-Policy", "same-origin");
  h.set("X-Robots-Tag", "noindex, nofollow");
  if (opts.noStore) h.set("Cache-Control", "no-store, private");
  return r;
}

const json = (data: unknown, status = 200) =>
  secure(
    new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8" } }),
    { noStore: true },
  );

const fail = (message: string, status = 400) => json({ error: message }, status);

const now = () => new Date().toISOString();

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function readJson(request: Request): Promise<unknown> {
  if (!(request.headers.get("Content-Type") ?? "").startsWith("application/json"))
    throw new HttpError(415, "Send JSON.");
  const len = Number(request.headers.get("Content-Length") ?? "0");
  if (len > 32_000) throw new HttpError(413, "That request is too large.");
  const text = await request.text();
  if (text.length > 32_000) throw new HttpError(413, "That request is too large.");
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "That request was not valid JSON.");
  }
}

/** Blocks cross-site writes: same-origin fetch plus a custom header a form or another site cannot send. */
function checkWriteOrigin(request: Request, url: URL) {
  const origin = request.headers.get("Origin");
  const site = request.headers.get("Sec-Fetch-Site");
  if (request.headers.get("X-Codifykit") !== "1") throw new HttpError(403, "Request blocked.");
  if (origin && origin !== url.origin) throw new HttpError(403, "Request blocked.");
  if (site && site !== "same-origin") throw new HttpError(403, "Request blocked.");
}

function audit(env: Env, request: Request, email: string, action: string, entity: string, entityId: string | null, detail: unknown) {
  return env.DB.prepare(
    "INSERT INTO audit (at, email, action, entity, entity_id, detail, ip, country, user_agent) VALUES (?,?,?,?,?,?,?,?,?)",
  ).bind(
    now(),
    email,
    action,
    entity,
    entityId,
    detail === undefined ? null : JSON.stringify(detail),
    request.headers.get("CF-Connecting-IP"),
    (request as Request & { cf?: { country?: string } }).cf?.country ?? null,
    (request.headers.get("User-Agent") ?? "").slice(0, 200),
  );
}

async function people(env: Env): Promise<Person[]> {
  const r = await env.DB.prepare("SELECT id, name, active, role, commission_rate FROM people ORDER BY created_at, name").all<Person>();
  return r.results;
}

async function clients(env: Env): Promise<Client[]> {
  const r = await env.DB.prepare(
    "SELECT id, name, owner_name, phone, email, sold_by, commission_rate, note, active FROM clients ORDER BY name COLLATE NOCASE",
  ).all<Client>();
  return r.results;
}

async function getEntry(env: Env, id: string) {
  return env.DB.prepare("SELECT * FROM entries WHERE id = ?").bind(id).first<Entry>();
}

const snapshot = (e: Entry | EntryInput) => ({
  month: e.month, type: e.type, details: e.details, amount: e.amount, party: e.party, client_id: e.client_id, category: e.category, note: e.note,
});

/** Statements that keep an earning's linked commission in step with it. */
async function syncCommission(env: Env, request: Request, email: string, earningId: string, input: EntryInput, t: string) {
  const existing = await env.DB.prepare("SELECT * FROM entries WHERE link_id = ? AND type = 'commission' AND deleted_at IS NULL").bind(earningId).first<Entry>();
  const stmts: D1PreparedStatement[] = [];
  const s = input.type === "earning" ? input.sales : null;
  if (!s) {
    if (existing) {
      stmts.push(env.DB.prepare("UPDATE entries SET deleted_at = ?, deleted_by = ? WHERE id = ?").bind(t, email, existing.id));
      stmts.push(audit(env, request, email, "delete", "entry", existing.id, { details: existing.details, amount: existing.amount, type: "commission", party: existing.party }));
    }
    return stmts;
  }
  const amount = commissionFor(input.amount, s.rate);
  const details = `Commission: ${input.details}`.slice(0, 200);
  const note = `${s.rate}% of ${(input.amount / 100).toFixed(2)}`;
  if (amount <= 0) return stmts;
  if (existing) {
    stmts.push(
      env.DB.prepare("UPDATE entries SET month=?, details=?, amount=?, party=?, client_id=?, rate=?, note=?, updated_at=?, updated_by=? WHERE id=?")
        .bind(input.month, details, amount, s.party, input.client_id, s.rate, note, t, email, existing.id),
    );
    stmts.push(audit(env, request, email, "update", "entry", existing.id, { before: snapshot(existing), after: { type: "commission", details, amount, party: s.party } }));
  } else {
    const id = crypto.randomUUID();
    stmts.push(
      env.DB.prepare(
        "INSERT INTO entries (id, month, type, details, amount, party, client_id, link_id, rate, note, created_at, created_by, updated_at, updated_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      ).bind(id, input.month, "commission", details, amount, s.party, input.client_id, earningId, s.rate, note, t, email, t, email),
    );
    stmts.push(audit(env, request, email, "create", "entry", id, { type: "commission", details, amount, party: s.party }));
  }
  return stmts;
}

async function api(request: Request, env: Env, url: URL, email: string): Promise<Response> {
  const path = url.pathname.replace(/\/+$/, "");
  const method = request.method;
  if (method !== "GET" && method !== "HEAD") checkWriteOrigin(request, url);

  // GET /api/data: everything the app needs in one round trip
  if (path === "/api/data" && method === "GET") {
    const [entries, ppl, cls, settings] = await Promise.all([
      env.DB.prepare("SELECT * FROM entries ORDER BY month DESC, created_at DESC").all<Entry>(),
      people(env),
      clients(env),
      env.DB.prepare("SELECT key, value, updated_at FROM settings").all<{ key: string; value: string; updated_at: string }>(),
    ]);
    return json({ email, entries: entries.results, people: ppl, clients: cls, settings: settings.results });
  }

  if (path === "/api/entries" && method === "POST") {
    const [ppl, cls] = await Promise.all([people(env), clients(env)]);
    const input = parseEntryInput(await readJson(request), { people: ppl, clients: cls });
    const id = crypto.randomUUID();
    const t = now();
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO entries (id, month, type, details, amount, party, client_id, category, note, created_at, created_by, updated_at, updated_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
      ).bind(id, input.month, input.type, input.details, input.amount, input.party, input.client_id, input.category, input.note, t, email, t, email),
      audit(env, request, email, "create", "entry", id, snapshot(input)),
      ...(await syncCommission(env, request, email, id, input, t)),
    ]);
    return json({ entry: await getEntry(env, id) }, 201);
  }

  const entryMatch = /^\/api\/entries\/([0-9a-f-]{36})(\/restore)?$/.exec(path);
  if (entryMatch) {
    const id = entryMatch[1];
    const before = await getEntry(env, id);
    if (!before) return fail("That entry no longer exists.", 404);
    const t = now();

    if (entryMatch[2] && method === "POST") {
      // Bring back anything that was removed together with it (its commission).
      await env.DB.batch([
        env.DB.prepare("UPDATE entries SET deleted_at = NULL, deleted_by = NULL, updated_at = ?, updated_by = ? WHERE id = ? OR (link_id = ? AND deleted_at = ?)").bind(t, email, id, id, before.deleted_at),
        audit(env, request, email, "restore", "entry", id, { details: before.details, amount: before.amount }),
      ]);
      return json({ entry: await getEntry(env, id) });
    }
    if (!entryMatch[2] && method === "PUT") {
      const [ppl, cls] = await Promise.all([people(env), clients(env)]);
      const input = parseEntryInput(await readJson(request), { people: ppl, clients: cls });
      const stmts = [
        env.DB.prepare(
          "UPDATE entries SET month=?, type=?, details=?, amount=?, party=?, client_id=?, category=?, note=?, updated_at=?, updated_by=? WHERE id=?",
        ).bind(input.month, input.type, input.details, input.amount, input.party, input.client_id, input.category, input.note, t, email, id),
        audit(env, request, email, "update", "entry", id, { before: snapshot(before), after: snapshot(input) }),
      ];
      // Only earnings carry a linked commission; editing a commission by hand leaves it alone.
      if (before.type === "earning" || input.type === "earning") stmts.push(...(await syncCommission(env, request, email, id, input, t)));
      await env.DB.batch(stmts);
      return json({ entry: await getEntry(env, id) });
    }
    if (!entryMatch[2] && method === "DELETE") {
      // Soft delete: entries go to Trash and can be restored. An earning takes its commission with it.
      await env.DB.batch([
        env.DB.prepare("UPDATE entries SET deleted_at = ?, deleted_by = ? WHERE (id = ? OR link_id = ?) AND deleted_at IS NULL").bind(t, email, id, id),
        audit(env, request, email, "delete", "entry", id, { details: before.details, amount: before.amount, type: before.type, party: before.party }),
      ]);
      return json({ ok: true });
    }
  }

  if (path === "/api/people" && method === "POST") {
    const input = parsePersonInput(await readJson(request));
    const ppl = await people(env);
    if (ppl.some((p) => p.name.toLowerCase() === input.name.toLowerCase())) return fail(`${input.name} is already on the team.`, 409);
    const id = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO people (id, name, role, commission_rate, created_at) VALUES (?, ?, ?, ?, ?)").bind(id, input.name, input.role, input.commission_rate, now()),
      audit(env, request, email, "create", "person", id, input),
    ]);
    return json({ people: await people(env) }, 201);
  }

  const personMatch = /^\/api\/people\/([0-9a-f-]{36})$/.exec(path);
  if (personMatch && method === "PUT") {
    const id = personMatch[1];
    const body = (await readJson(request)) as Record<string, unknown>;
    const ppl = await people(env);
    const before = ppl.find((p) => p.id === id);
    if (!before) return fail("That person no longer exists.", 404);
    const merged = parsePersonInput({ name: before.name, role: before.role, commission_rate: before.commission_rate, ...body });
    const active = body.active === undefined ? before.active : body.active ? 1 : 0;
    if (ppl.some((p) => p.id !== id && p.name.toLowerCase() === merged.name.toLowerCase())) return fail(`${merged.name} is already on the team.`, 409);
    const stmts = [
      env.DB.prepare("UPDATE people SET name = ?, active = ?, role = ?, commission_rate = ? WHERE id = ?").bind(merged.name, active, merged.role, merged.commission_rate, id),
      audit(env, request, email, "update", "person", id, { before, after: { ...merged, active } }),
    ];
    // Renaming carries the person's history with them.
    if (merged.name !== before.name) stmts.push(env.DB.prepare("UPDATE entries SET party = ? WHERE party = ?").bind(merged.name, before.name));
    await env.DB.batch(stmts);
    return json({ people: await people(env) });
  }

  if (path === "/api/clients" && method === "POST") {
    const input = parseClientInput(await readJson(request), await people(env));
    const cls = await clients(env);
    if (cls.some((c) => c.name.toLowerCase() === input.name.toLowerCase())) return fail(`${input.name} is already a client.`, 409);
    const id = crypto.randomUUID();
    const t = now();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO clients (id, name, owner_name, phone, email, sold_by, commission_rate, note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .bind(id, input.name, input.owner_name, input.phone, input.email, input.sold_by, input.commission_rate, input.note, t, t),
      audit(env, request, email, "create", "client", id, { name: input.name, owner_name: input.owner_name }),
    ]);
    return json({ clients: await clients(env), id }, 201);
  }

  const clientMatch = /^\/api\/clients\/([0-9a-f-]{36})$/.exec(path);
  if (clientMatch && method === "PUT") {
    const id = clientMatch[1];
    const body = (await readJson(request)) as Record<string, unknown>;
    const cls = await clients(env);
    const before = cls.find((c) => c.id === id);
    if (!before) return fail("That client no longer exists.", 404);
    const input = parseClientInput({ ...before, ...body }, await people(env));
    const active = body.active === undefined ? before.active : body.active ? 1 : 0;
    if (cls.some((c) => c.id !== id && c.name.toLowerCase() === input.name.toLowerCase())) return fail(`${input.name} is already a client.`, 409);
    await env.DB.batch([
      env.DB.prepare("UPDATE clients SET name=?, owner_name=?, phone=?, email=?, sold_by=?, commission_rate=?, note=?, active=?, updated_at=? WHERE id=?")
        .bind(input.name, input.owner_name, input.phone, input.email, input.sold_by, input.commission_rate, input.note, active, now(), id),
      audit(env, request, email, "update", "client", id, { name: input.name }),
    ]);
    return json({ clients: await clients(env) });
  }

  if (path === "/api/settings" && method === "PUT") {
    const body = (await readJson(request)) as { key?: unknown; value?: unknown };
    if (body.key !== "bank_app_balance") return fail("Unknown setting.");
    let value: string;
    if (body.value === null) value = "";
    else if (typeof body.value === "number" && Number.isSafeInteger(body.value) && Math.abs(body.value) < 1e12) value = String(body.value);
    else return fail("Enter the balance as an amount.");
    const before = await env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(body.key).first<{ value: string }>();
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?,?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at, updated_by=excluded.updated_by",
      ).bind(body.key, value, now(), email),
      audit(env, request, email, "update", "setting", body.key, { before: before?.value ?? null, after: value }),
    ]);
    return json({ ok: true });
  }

  if (path === "/api/audit" && method === "GET") {
    const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit") ?? "200") || 200));
    const r = await env.DB.prepare(
      "SELECT id, at, email, action, entity, entity_id, detail, country FROM audit ORDER BY id DESC LIMIT ?",
    ).bind(limit).all();
    return json({ audit: r.results });
  }

  if (path === "/api/export" && method === "GET") {
    const [entries, ppl, cls, settings] = await Promise.all([
      env.DB.prepare("SELECT * FROM entries ORDER BY month, created_at").all<Entry>(),
      people(env),
      clients(env),
      env.DB.prepare("SELECT key, value FROM settings").all(),
    ]);
    await audit(env, request, email, "export", "backup", null, { entries: entries.results.length }).run();
    return json({ exported_at: now(), entries: entries.results, people: ppl, clients: cls, settings: settings.results });
  }

  return fail("Not found.", 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
      url.protocol = "https:";
      return Response.redirect(url.toString(), 301);
    }

    const email = await authenticate(request, env);
    if (!email) {
      if (url.pathname.startsWith("/api/")) return fail("Sign in to continue.", 401);
      return secure(
        new Response(
          "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'><title>Codifykit accounts</title><body style='font:16px system-ui;margin:20vh auto;max-width:28rem;padding:0 1.5rem'><h1 style='font-size:1.25rem'>You don't have access</h1><p>This app is open only to approved Codifykit emails. <a href='/cdn-cgi/access/logout'>Sign in with a different email</a>.</p>",
          { status: 403, headers: { "Content-Type": "text/html; charset=utf-8" } },
        ),
        { noStore: true },
      );
    }

    if (url.pathname.startsWith("/api/")) {
      try {
        return await api(request, env, url, email);
      } catch (err) {
        if (err instanceof HttpError) return fail(err.message, err.status);
        if (err instanceof Error && !/D1|SQL/i.test(err.message) && err.message.length < 120) return fail(err.message, 400);
        console.error(err);
        return fail("Something went wrong saving that. Try again.", 500);
      }
    }

    const asset = await env.ASSETS.fetch(request);
    const isHtml = (asset.headers.get("Content-Type") ?? "").includes("text/html");
    return secure(asset, { noStore: isHtml });
  },
} satisfies ExportedHandler<Env>;

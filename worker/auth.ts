// Verifies the Cloudflare Access JWT on every request (defence in depth: Access
// already blocks anyone not on the policy, and this check fails closed if Access
// is ever switched off or misconfigured).

export interface AuthEnv {
  ALLOWED_EMAILS?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  DEV_EMAIL?: string;
}

interface Jwk extends JsonWebKey {
  kid: string;
}

let keyCache: { at: number; keys: Map<string, CryptoKey> } | null = null;
const KEY_TTL_MS = 10 * 60 * 1000;

async function getKeys(team: string, forceRefresh = false): Promise<Map<string, CryptoKey>> {
  if (!forceRefresh && keyCache && Date.now() - keyCache.at < KEY_TTL_MS) return keyCache.keys;
  const res = await fetch(`https://${team}/cdn-cgi/access/certs`, { cf: { cacheTtl: 300 } } as RequestInit);
  if (!res.ok) throw new Error("Could not load Access signing keys");
  const body = (await res.json()) as { keys: Jwk[] };
  const keys = new Map<string, CryptoKey>();
  for (const jwk of body.keys) {
    if (jwk.kty !== "RSA") continue;
    keys.set(
      jwk.kid,
      await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]),
    );
  }
  keyCache = { at: Date.now(), keys };
  return keys;
}

function b64urlDecode(s: string): Uint8Array {
  const pad = s.length % 4 ? "=".repeat(4 - (s.length % 4)) : "";
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function allowedList(env: AuthEnv): string[] {
  return (env.ALLOWED_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/** Returns the signed-in, allowed email, or null. Never throws. */
export async function authenticate(request: Request, env: AuthEnv): Promise<string | null> {
  const url = new URL(request.url);
  // Local development only: wrangler dev on localhost with DEV_EMAIL in .dev.vars.
  if (env.DEV_EMAIL && (url.hostname === "localhost" || url.hostname === "127.0.0.1")) {
    return env.DEV_EMAIL.toLowerCase();
  }

  const team = env.ACCESS_TEAM_DOMAIN;
  const aud = env.ACCESS_AUD;
  const allowed = allowedList(env);
  if (!team || !aud || allowed.length === 0) return null; // fail closed

  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[0]))) as { alg?: string; kid?: string };
    if (header.alg !== "RS256" || !header.kid) return null;
    let keys = await getKeys(team);
    let key = keys.get(header.kid);
    if (!key) {
      keys = await getKeys(team, true); // keys rotate
      key = keys.get(header.kid);
    }
    if (!key) return null;

    const ok = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      b64urlDecode(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
    if (!ok) return null;

    const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1]))) as {
      aud?: string | string[];
      iss?: string;
      exp?: number;
      nbf?: number;
      email?: string;
    };
    const now = Math.floor(Date.now() / 1000);
    const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!auds.includes(aud)) return null;
    if (claims.iss !== `https://${team}`) return null;
    if (!claims.exp || claims.exp < now - 30) return null;
    if (claims.nbf && claims.nbf > now + 30) return null;
    const email = claims.email?.toLowerCase();
    if (!email || !allowed.includes(email)) return null;
    return email;
  } catch {
    return null;
  }
}

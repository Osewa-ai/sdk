import { OsewaError, errorFromResponse } from "./errors.ts";
import type { Customer, FetchLike, KeyValueStorage, SessionGrant, SessionStrategy } from "./types.ts";

export const REFRESH_MARGIN_MS = 60_000;

export interface IdentityExchangeOptions {
  baseUrl: string;
  getIdentityToken: () => Promise<string> | string;
  sessionTtlSeconds: number;
  fetch: FetchLike;
  now: () => number;
}

interface ExchangeBody {
  portal_session_token?: string;
  expires_in?: number;
  expires_at?: string;
  customer?: Partial<Customer>;
  error?: string;
  login_path?: string;
}

export function identityExchangeStrategy(opts: IdentityExchangeOptions): SessionStrategy {
  return {
    async obtain() {
      const identityToken = await opts.getIdentityToken();
      if (!identityToken) {
        throw new OsewaError("unauthenticated", "getIdentityToken returned an empty token");
      }
      let res: Response;
      try {
        res = await opts.fetch(`${opts.baseUrl}/v1/portal/auth/token-exchange`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: identityToken, session_ttl_seconds: opts.sessionTtlSeconds }),
        });
      } catch (err) {
        throw new OsewaError("network", err instanceof Error ? err.message : "network error");
      }
      const body = (await res.json().catch(() => ({}))) as ExchangeBody;
      if (!res.ok) throw errorFromResponse(res.status, body);
      if (!body.portal_session_token) {
        throw new OsewaError("server", "token exchange returned no session token", res.status);
      }
      const expiresAt = body.expires_at
        ? Date.parse(body.expires_at)
        : opts.now() + (body.expires_in ?? opts.sessionTtlSeconds) * 1000;
      return {
        token: body.portal_session_token,
        expiresAt,
        customer: {
          id: body.customer?.id ?? "",
          email: body.customer?.email ?? "",
          name: body.customer?.name ?? "",
        },
      };
    },
  };
}

export interface GrantCache {
  load(): SessionGrant | null;
  save(grant: SessionGrant): void;
  clear(): void;
}

export function sessionCacheKey(baseUrl: string): string {
  return `osewa.session.${baseUrl}`;
}

export function defaultSessionStorage(): KeyValueStorage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

export function storageGrantCache(storage: KeyValueStorage, baseUrl: string, userKey: string): GrantCache {
  const key = sessionCacheKey(baseUrl);
  const clear = () => {
    try {
      storage.removeItem(key);
    } catch {}
  };
  return {
    load() {
      let raw: string | null;
      try {
        raw = storage.getItem(key);
      } catch {
        return null;
      }
      if (!raw) return null;
      const grant = parseCachedGrant(raw, userKey);
      if (!grant) clear();
      return grant;
    },
    save(grant) {
      try {
        storage.setItem(key, JSON.stringify({ userKey, ...grant }));
      } catch {}
    },
    clear,
  };
}

function parseCachedGrant(raw: string, userKey: string): SessionGrant | null {
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!v || typeof v !== "object") return null;
  const c = v as { userKey?: unknown; token?: unknown; expiresAt?: unknown; customer?: Partial<Customer> | null };
  if (c.userKey !== userKey || typeof c.token !== "string" || !c.token) return null;
  if (typeof c.expiresAt !== "number" || !Number.isFinite(c.expiresAt)) return null;
  const customer = c.customer;
  if (!customer || typeof customer.id !== "string" || !customer.id) return null;
  return {
    token: c.token,
    expiresAt: c.expiresAt,
    customer: {
      id: customer.id,
      email: typeof customer.email === "string" ? customer.email : "",
      name: typeof customer.name === "string" ? customer.name : "",
    },
  };
}

export class SessionManager {
  private grant: SessionGrant | null = null;
  private inflight: Promise<SessionGrant> | null = null;
  private closed = false;
  private restored = false;

  constructor(
    private readonly strategy: SessionStrategy,
    private readonly now: () => number,
    private readonly onChange: (customer: Customer | null) => void,
    private readonly cache: GrantCache | null = null,
  ) {}

  private restore(): void {
    if (this.restored) return;
    this.restored = true;
    if (this.grant || !this.cache) return;
    const cached = this.cache.load();
    if (!cached) return;
    if (cached.expiresAt - REFRESH_MARGIN_MS <= this.now()) {
      this.cache.clear();
      return;
    }
    this.grant = cached;
    this.onChange(cached.customer);
  }

  get customer(): Customer | null {
    return this.grant?.customer ?? null;
  }

  async token(): Promise<string> {
    if (this.closed) throw new OsewaError("shutdown", "client was shut down");
    this.restore();
    const g = this.grant;
    if (g && g.expiresAt - REFRESH_MARGIN_MS > this.now()) return g.token;
    return (await this.refresh()).token;
  }

  refresh(): Promise<SessionGrant> {
    if (this.closed) return Promise.reject(new OsewaError("shutdown", "client was shut down"));
    if (this.inflight) return this.inflight;
    const p = this.strategy
      .obtain()
      .then((grant) => {
        if (this.closed) throw new OsewaError("shutdown", "client was shut down");
        const changed = this.grant?.customer.id !== grant.customer.id;
        this.grant = grant;
        this.cache?.save(grant);
        if (changed) this.onChange(grant.customer);
        return grant;
      })
      .finally(() => {
        if (this.inflight === p) this.inflight = null;
      });
    this.inflight = p;
    return p;
  }

  adopt(grant: SessionGrant): void {
    if (this.closed) return;
    const changed = this.grant?.customer.id !== grant.customer.id;
    this.grant = grant;
    this.cache?.save(grant);
    if (changed) this.onChange(grant.customer);
  }

  current(): SessionGrant | null {
    return this.grant;
  }

  invalidate(token: string): void {
    if (this.grant?.token !== token) return;
    this.grant = null;
    this.cache?.clear();
  }

  msUntilRefresh(): number | null {
    if (!this.grant) return null;
    return Math.max(0, this.grant.expiresAt - REFRESH_MARGIN_MS - this.now());
  }

  close(): void {
    this.closed = true;
    this.grant = null;
    this.inflight = null;
    this.cache?.clear();
    this.onChange(null);
  }
}

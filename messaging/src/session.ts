import { OsewaError, errorFromResponse } from "./errors.ts";
import type { Customer, FetchLike, SessionGrant, SessionStrategy } from "./types.ts";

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

export class SessionManager {
  private grant: SessionGrant | null = null;
  private inflight: Promise<SessionGrant> | null = null;
  private closed = false;

  constructor(
    private readonly strategy: SessionStrategy,
    private readonly now: () => number,
    private readonly onChange: (customer: Customer | null) => void,
  ) {}

  get customer(): Customer | null {
    return this.grant?.customer ?? null;
  }

  async token(): Promise<string> {
    if (this.closed) throw new OsewaError("shutdown", "client was shut down");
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
    if (changed) this.onChange(grant.customer);
  }

  current(): SessionGrant | null {
    return this.grant;
  }

  invalidate(token: string): void {
    if (this.grant?.token === token) this.grant = null;
  }

  msUntilRefresh(): number | null {
    if (!this.grant) return null;
    return Math.max(0, this.grant.expiresAt - REFRESH_MARGIN_MS - this.now());
  }

  close(): void {
    this.closed = true;
    this.grant = null;
    this.inflight = null;
    this.onChange(null);
  }
}

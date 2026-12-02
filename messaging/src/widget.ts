import { createOsewaMessaging, type OsewaMessaging } from "./client.ts";
import { OsewaError, errorFromResponse } from "./errors.ts";
import { realClock, type Clock, type WebSocketFactory } from "./realtime.ts";
import type { FetchLike, SessionGrant, SessionStrategy } from "./types.ts";

export const WIDGET_ACCESS_TTL_MS = 30 * 60_000;
export const WIDGET_REALTIME = { ticketPath: "/v1/widget/ws-ticket", socketPath: "/v1/widget/ws" };

export type WidgetIdentity = { userId: string; userHash: string } | { identityToken: string } | null;

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface WidgetSessionOptions {
  baseUrl: string;
  publishableKey: string;
  identity?: WidgetIdentity;
  storage?: KeyValueStorage | null;
  fetch: FetchLike;
  now: () => number;
}

export interface WidgetLauncherTheme {
  icon?: string;
  emoji?: string;
  icon_url?: string;
  shape?: string;
  label?: string;
  position?: string;
}

export interface WidgetColorRamp {
  brand?: string;
  on_brand?: string;
  surface?: string;
  on_surface?: string;
  bubble?: string;
  on_bubble?: string;
  border?: string;
  accent?: string;
}

export interface WidgetConfig {
  widget_id?: string;
  allow_anonymous?: boolean;
  greeting?: string;
  welcome_message?: string;
  conversation_starters?: string[];
  primary_color?: string;
  accent_color?: string;
  launcher_icon_url?: string;
  needs_contact_info?: boolean;
  theme?: {
    mode?: "light" | "dark" | "auto";
    launcher?: WidgetLauncherTheme;
    light?: WidgetColorRamp;
    dark?: WidgetColorRamp;
  };
}

interface WidgetSessionBody {
  token?: string;
  refresh_token?: string;
  visitor_id?: string;
  conversation_id?: string;
  config?: WidgetConfig;
  error?: string;
  message?: string;
  login_path?: string;
}

export function widgetRefreshKey(publishableKey: string): string {
  return `osewa_widget_refresh_${publishableKey}`;
}

export function jwtExpiry(token: string): number | null {
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    const json = atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "="));
    const exp = (JSON.parse(json) as { exp?: unknown }).exp;
    return typeof exp === "number" ? exp * 1000 : null;
  } catch {
    return null;
  }
}

export class WidgetSession implements SessionStrategy {
  config: WidgetConfig | null = null;
  needsContactInfo = false;
  threadId = "";
  visitorId = "";

  constructor(private readonly opts: WidgetSessionOptions) {
    if (!opts.publishableKey) throw new OsewaError("invalid_argument", "publishableKey is required");
  }

  async obtain(): Promise<SessionGrant> {
    const body: Record<string, string> = {};
    const refresh = this.readRefresh();
    if (refresh) body.refresh_token = refresh;
    const id = this.opts.identity;
    if (id && "userId" in id && id.userId && id.userHash) {
      body.user_id = id.userId;
      body.user_hash = id.userHash;
    }
    if (id && "identityToken" in id && id.identityToken) body.identity_token = id.identityToken;

    const res = await this.post("/v1/widget/session", body);
    this.config = res.config ?? null;
    this.needsContactInfo = Boolean(res.config?.needs_contact_info);
    this.threadId = res.conversation_id ?? "";
    return this.grantFrom(res);
  }

  async identify(currentToken: string, name: string, email: string): Promise<SessionGrant> {
    const res = await this.post("/v1/widget/identify", { name, email }, currentToken);
    this.needsContactInfo = false;
    if (res.conversation_id) this.threadId = res.conversation_id;
    return this.grantFrom(res);
  }

  forget(): void {
    try {
      this.opts.storage?.removeItem(widgetRefreshKey(this.opts.publishableKey));
    } catch {
      return;
    }
  }

  private grantFrom(res: WidgetSessionBody): SessionGrant {
    if (!res.token) throw new OsewaError("server", "widget session returned no token");
    if (res.refresh_token) this.writeRefresh(res.refresh_token);
    this.visitorId = res.visitor_id ?? this.visitorId;
    return {
      token: res.token,
      expiresAt: jwtExpiry(res.token) ?? this.opts.now() + WIDGET_ACCESS_TTL_MS,
      customer: { id: this.visitorId, email: "", name: "" },
    };
  }

  private async post(path: string, body: Record<string, string>, bearer?: string): Promise<WidgetSessionBody> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (bearer) headers.Authorization = `Bearer ${bearer}`;
    let res: Response;
    try {
      res = await this.opts.fetch(
        `${this.opts.baseUrl}${path}?pk=${encodeURIComponent(this.opts.publishableKey)}`,
        { method: "POST", headers, body: JSON.stringify(body) },
      );
    } catch (err) {
      throw new OsewaError("network", err instanceof Error ? err.message : "network error");
    }
    const parsed = (await res.json().catch(() => ({}))) as WidgetSessionBody;
    if (!res.ok) throw errorFromResponse(res.status, parsed);
    return parsed;
  }

  private readRefresh(): string | null {
    try {
      return this.opts.storage?.getItem(widgetRefreshKey(this.opts.publishableKey)) ?? null;
    } catch {
      return null;
    }
  }

  private writeRefresh(token: string): void {
    try {
      this.opts.storage?.setItem(widgetRefreshKey(this.opts.publishableKey), token);
    } catch {
      return;
    }
  }
}

export interface WidgetMessagingOptions {
  baseUrl: string;
  publishableKey: string;
  identity?: WidgetIdentity;
  storage?: KeyValueStorage | null;
  fetch?: FetchLike;
  createSocket?: WebSocketFactory;
  clock?: Clock;
  random?: () => number;
}

export interface WidgetMessaging {
  client: OsewaMessaging;
  session: WidgetSession;
  identify(name: string, email: string): Promise<void>;
}

export function createWidgetMessaging(opts: WidgetMessagingOptions): WidgetMessaging {
  const baseUrl = opts.baseUrl.replace(/\/+$/, "");
  const f = opts.fetch ?? globalThis.fetch.bind(globalThis);
  const clock = opts.clock ?? realClock;
  const session = new WidgetSession({
    baseUrl,
    publishableKey: opts.publishableKey,
    identity: opts.identity ?? null,
    storage: opts.storage === undefined ? defaultStorage() : opts.storage,
    fetch: f,
    now: () => clock.now(),
  });
  const client = createOsewaMessaging({
    baseUrl,
    session,
    fetch: f,
    clock,
    realtime: WIDGET_REALTIME,
    ...(opts.createSocket ? { createSocket: opts.createSocket } : {}),
    ...(opts.random ? { random: opts.random } : {}),
  });
  return {
    client,
    session,
    async identify(name, email) {
      const token = client.currentSessionToken();
      if (!token) throw new OsewaError("unauthenticated", "connect before identifying");
      client.adoptSession(await session.identify(token, name, email));
    },
  };
}

function defaultStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

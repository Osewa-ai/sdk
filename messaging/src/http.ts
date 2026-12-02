import { OsewaError, errorFromResponse } from "./errors.ts";
import type { SessionManager } from "./session.ts";
import type { FetchLike } from "./types.ts";

export interface HttpOptions {
  baseUrl: string;
  fetch: FetchLike;
  session: SessionManager;
}

type Query = Record<string, string | number | undefined>;

export class Http {
  constructor(private readonly opts: HttpOptions) {}

  get<T>(path: string, query?: Query): Promise<T> {
    return this.request<T>("GET", path + toQueryString(query));
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>("POST", path, body === undefined ? undefined : JSON.stringify(body), "application/json");
  }

  upload<T>(path: string, form: FormData): Promise<T> {
    return this.request<T>("POST", path, form);
  }

  async blob(url: string): Promise<Blob> {
    const res = await this.authorized("GET", url);
    if (!res.ok) throw errorFromResponse(res.status, safeJSON(await res.text()) ?? {});
    return res.blob();
  }

  private async authorized(method: string, url: string, body?: BodyInit, contentType?: string): Promise<Response> {
    let token = await this.opts.session.token();
    let res = await this.send(method, url, token, body, contentType);
    if (res.status === 401) {
      this.opts.session.invalidate(token);
      token = await this.opts.session.token();
      res = await this.send(method, url, token, body, contentType);
    }
    return res;
  }

  private async request<T>(method: string, path: string, body?: BodyInit, contentType?: string): Promise<T> {
    const res = await this.authorized(method, this.opts.baseUrl + path, body, contentType);
    const text = await res.text();
    const parsed = text ? safeJSON(text) : {};
    if (!res.ok) throw errorFromResponse(res.status, parsed ?? { message: text });
    return (parsed ?? {}) as T;
  }

  private async send(method: string, url: string, token: string, body?: BodyInit, contentType?: string) {
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (contentType) headers["Content-Type"] = contentType;
    try {
      return await this.opts.fetch(url, { method, headers, body: body ?? null });
    } catch (err) {
      throw new OsewaError("network", err instanceof Error ? err.message : "network error");
    }
  }
}

function safeJSON(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function toQueryString(query?: Query): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== "") params.set(k, String(v));
  }
  const s = params.toString();
  return s ? `?${s}` : "";
}

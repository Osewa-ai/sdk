import { validateApiKeyForBrowser } from "./validateKey.ts";

export interface OsewaConfig {
  widgetId?: string;
  greeting?: string;
  primaryColor?: string;
}

export interface OsewaClient {
  readonly publishableKey: string;
  readonly baseUrl: string;
  embedUrl(userId?: string, userHash?: string, identityToken?: string): string;
  portalEmbedUrl(identityToken: string, iss?: string): string;
  getConfig(signal?: AbortSignal): Promise<OsewaConfig>;
}

export interface CreateClientOptions {
  publishableKey: string;
  baseUrl?: string;
  locale?: string;
}

const DEFAULT_BASE_URL = "https://widget.osewa.ai";

export function createOsewaClient(opts: CreateClientOptions): OsewaClient {
  validateApiKeyForBrowser(opts.publishableKey);
  const pk = opts.publishableKey;
  const baseUrl = (opts.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
  const locale = opts.locale;

  return {
    publishableKey: pk,
    baseUrl,

    embedUrl(userId?: string, userHash?: string, identityToken?: string): string {
      let url = `${baseUrl}/v1/widget/embed?pk=${encodeURIComponent(pk)}`;
      if (userId && userHash) {
        url += `&uid=${encodeURIComponent(userId)}&uhash=${encodeURIComponent(userHash)}`;
      }
      if (identityToken) {
        url += `&token=${encodeURIComponent(identityToken)}`;
      }
      if (locale) {
        url += `&lang=${encodeURIComponent(locale)}`;
      }
      return url;
    },

    portalEmbedUrl(identityToken: string, iss?: string): string {
      let url = `${baseUrl}/portal-embed/?token=${encodeURIComponent(identityToken)}`;
      if (iss) {
        url += `&iss=${encodeURIComponent(iss)}`;
      }
      if (locale) {
        url += `&lang=${encodeURIComponent(locale)}`;
      }
      return url;
    },

    async getConfig(signal?: AbortSignal): Promise<OsewaConfig> {
      const res = await fetch(`${baseUrl}/v1/widget/config?pk=${encodeURIComponent(pk)}`, {
        method: "GET",
        headers: { "X-Osewa-Key": pk },
        signal,
      });
      if (!res.ok) {
        throw new Error(`[osewa] config request failed: ${res.status}`);
      }
      const body = await res.json();
      const c = body?.config ?? {};
      return {
        widgetId: c.widget_id,
        greeting: c.greeting,
        primaryColor: c.primary_color,
      };
    },
  };
}

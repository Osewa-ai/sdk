import type { OsewaMessaging } from "@osewa/messaging";
import { useEffect, useState } from "react";

export interface MediaUrl {
  src: string | undefined;
  loading: boolean;
  error: Error | null;
}

export function useMediaUrl(client: OsewaMessaging, url: string | undefined): MediaUrl {
  const direct = url && !client.isProtectedMedia(url) ? url : undefined;
  const [state, setState] = useState<{ url?: string; src?: string; error: Error | null }>({ error: null });

  useEffect(() => {
    if (!url || direct) return;
    let live = true;
    let objectUrl: string | undefined;
    client.fetchMedia(url).then(
      (blob) => {
        if (!live) return;
        objectUrl = URL.createObjectURL(blob);
        setState({ url, src: objectUrl, error: null });
      },
      (e: unknown) => {
        if (live) setState({ url, error: e instanceof Error ? e : new Error(String(e)) });
      },
    );
    return () => {
      live = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [client, url, direct]);

  if (!url) return { src: undefined, loading: false, error: null };
  if (direct) return { src: direct, loading: false, error: null };
  const current = state.url === url;
  return { src: current ? state.src : undefined, loading: !current, error: current ? state.error : null };
}

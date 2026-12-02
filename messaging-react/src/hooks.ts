import type {
  ConnectionState,
  ConversationsState,
  Customer,
  ListConversationsInput,
  Message,
  OsewaMessaging,
  ReadableStore,
  SendInput,
  StartConversationInput,
  StartedConversation,
  ThreadState,
  UnreadSummary,
} from "@osewa/messaging";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

export function useStore<T>(store: ReadableStore<T>): T {
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}

export function useConnectionState(client: OsewaMessaging): ConnectionState {
  useAutoConnect(client);
  return useStore(client.connection);
}

export function useCustomer(client: OsewaMessaging): Customer | null {
  return useStore(client.customer);
}

export function useAutoConnect(client: OsewaMessaging): Error | null {
  const [error, setError] = useState<Error | null>(null);
  useEffect(() => {
    let live = true;
    client.connect().then(
      () => live && setError(null),
      (e: unknown) => live && setError(e instanceof Error ? e : new Error(String(e))),
    );
    return () => {
      live = false;
    };
  }, [client]);
  return error;
}

export interface UseConversationsResult extends ConversationsState {
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
  hasMore: boolean;
}

export function useConversations(client: OsewaMessaging, input?: ListConversationsInput): UseConversationsResult {
  const connectError = useAutoConnect(client);
  const state = useStore(client.conversations);
  const key = JSON.stringify(input ?? {});
  useEffect(() => {
    void client.refreshConversations(JSON.parse(key) as ListConversationsInput).catch(() => undefined);
  }, [client, key]);
  const refresh = useCallback(() => client.refreshConversations(), [client]);
  const loadMore = useCallback(() => client.loadMoreConversations(), [client]);
  return useMemo(() => {
    const out: UseConversationsResult = { ...state, refresh, loadMore, hasMore: Boolean(state.nextPageToken) };
    if (!out.error && connectError) out.error = connectError;
    return out;
  }, [state, refresh, loadMore, connectError]);
}

export interface UseMessagesResult extends ThreadState {
  loadEarlier: () => Promise<void>;
  reload: () => Promise<void>;
  markRead: () => Promise<void>;
}

const emptyThread: ThreadState = {
  conversationId: "",
  messages: [],
  typing: [],
  loading: false,
  loaded: false,
  loadingEarlier: false,
  hasEarlier: false,
};

const emptyStore: ReadableStore<ThreadState> = {
  getState: () => emptyThread,
  subscribe: () => () => undefined,
};

export function useMessages(client: OsewaMessaging, conversationId: string | null | undefined): UseMessagesResult {
  useAutoConnect(client);
  const store = conversationId ? client.threadState(conversationId) : emptyStore;
  const state = useStore(store);
  useEffect(() => {
    if (conversationId) void client.thread(conversationId).load().catch(() => undefined);
  }, [client, conversationId]);
  const loadEarlier = useCallback(
    () => (conversationId ? client.thread(conversationId).loadEarlier() : Promise.resolve()),
    [client, conversationId],
  );
  const reload = useCallback(
    () => (conversationId ? client.thread(conversationId).resync() : Promise.resolve()),
    [client, conversationId],
  );
  const markRead = useCallback(
    () => (conversationId ? client.thread(conversationId).markRead() : Promise.resolve()),
    [client, conversationId],
  );
  return useMemo(() => ({ ...state, loadEarlier, reload, markRead }), [state, loadEarlier, reload, markRead]);
}

export function useUnreadCount(client: OsewaMessaging): UnreadSummary {
  useAutoConnect(client);
  return useStore(client.unread);
}

export function useMarkReadWhenVisible(
  client: OsewaMessaging,
  conversationId: string | null | undefined,
  enabled = true,
): void {
  const state = useStore(conversationId ? client.threadState(conversationId) : emptyStore);
  const newest = newestFromOthers(state.messages);
  const lastMarked = useRef<string>("");
  useEffect(() => {
    if (!enabled || !conversationId || !newest || lastMarked.current === newest) return;
    const doc = typeof document === "undefined" ? undefined : document;
    const mark = () => {
      if (doc && doc.visibilityState === "hidden") return;
      lastMarked.current = newest;
      void client.thread(conversationId).markRead().catch(() => {
        lastMarked.current = "";
      });
    };
    mark();
    if (!doc) return;
    doc.addEventListener("visibilitychange", mark);
    return () => doc.removeEventListener("visibilitychange", mark);
  }, [client, conversationId, newest, enabled]);
}

function newestFromOthers(messages: Message[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m && m.senderType !== "customer" && m.status === "sent") return m.id;
  }
  return "";
}

export interface UseComposerResult {
  send: (input: SendInput | string) => Promise<Message | undefined>;
  retry: (clientMessageId: string) => Promise<Message | undefined>;
  discard: (clientMessageId: string) => void;
  notifyTyping: () => void;
  stopTyping: () => void;
  sending: boolean;
  error: Error | null;
}

export function useComposer(client: OsewaMessaging, conversationId: string | null | undefined): UseComposerResult {
  const [inflight, setInflight] = useState(0);
  const [error, setError] = useState<Error | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(async (fn: () => Promise<Message>): Promise<Message | undefined> => {
    setInflight((n) => n + 1);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e : new Error(String(e)));
      return undefined;
    } finally {
      if (mounted.current) setInflight((n) => n - 1);
    }
  }, []);

  const send = useCallback(
    (input: SendInput | string) => {
      if (!conversationId) return Promise.resolve(undefined);
      const body: SendInput = typeof input === "string" ? { body: input } : input;
      if (!body.body.trim() && !(body.attachments && body.attachments.length > 0)) return Promise.resolve(undefined);
      return run(() => client.thread(conversationId).send(body));
    },
    [client, conversationId, run],
  );
  const retry = useCallback(
    (id: string) => (conversationId ? run(() => client.thread(conversationId).retry(id)) : Promise.resolve(undefined)),
    [client, conversationId, run],
  );
  const discard = useCallback(
    (id: string) => {
      if (conversationId) client.thread(conversationId).discard(id);
    },
    [client, conversationId],
  );
  const notifyTyping = useCallback(() => {
    if (conversationId) client.thread(conversationId).setTyping(true);
  }, [client, conversationId]);
  const stopTyping = useCallback(() => {
    if (conversationId) client.thread(conversationId).setTyping(false);
  }, [client, conversationId]);

  return { send, retry, discard, notifyTyping, stopTyping, sending: inflight > 0, error };
}

export interface UseStartConversationResult {
  start: (input: StartConversationInput) => Promise<StartedConversation | undefined>;
  starting: boolean;
  error: Error | null;
}

export function useStartConversation(client: OsewaMessaging): UseStartConversationResult {
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const start = useCallback(
    async (input: StartConversationInput) => {
      setStarting(true);
      setError(null);
      try {
        return await client.startConversation(input);
      } catch (e) {
        setError(e instanceof Error ? e : new Error(String(e)));
        return undefined;
      } finally {
        setStarting(false);
      }
    },
    [client],
  );
  return { start, starting, error };
}

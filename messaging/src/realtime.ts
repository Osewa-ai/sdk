import { OsewaError } from "./errors.ts";
import type { Http } from "./http.ts";
import type { ConnectionState } from "./types.ts";
import type { WireEvent } from "./wire.ts";

export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const realClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>),
};

export type WebSocketFactory = (url: string) => WebSocketLike;

export interface WebSocketLike {
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  close(code?: number, reason?: string): void;
}

export interface RealtimePaths {
  ticketPath: string;
  socketPath: string;
}

export const PORTAL_REALTIME: RealtimePaths = { ticketPath: "/v1/portal/ws-ticket", socketPath: "/v1/portal/ws" };

export interface RealtimeOptions {
  baseUrl: string;
  paths: RealtimePaths;
  http: Http;
  createSocket: WebSocketFactory;
  clock: Clock;
  random: () => number;
  idleTimeoutMs: number;
  maxBackoffMs: number;
  onEvent(ev: WireEvent): void;
  onState(state: ConnectionState): void;
  onReconnected(): void;
}

export const HEARTBEAT_EVENT = "heartbeat";

export class Realtime {
  private socket: WebSocketLike | null = null;
  private attempt = 0;
  private everConnected = false;
  private running = false;
  private retryTimer: unknown = null;
  private idleTimer: unknown = null;
  private generation = 0;

  constructor(private readonly opts: RealtimeOptions) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.opts.onState("connecting");
    void this.connect();
  }

  stop(): void {
    this.running = false;
    this.generation++;
    this.clearTimers();
    const s = this.socket;
    this.socket = null;
    if (s) {
      s.onopen = s.onmessage = s.onclose = s.onerror = null;
      s.close(1000, "client stopped");
    }
    this.opts.onState("idle");
  }

  reconnectNow(): void {
    if (!this.running) return;
    this.clearTimers();
    this.dropSocket();
    this.attempt = 0;
    void this.connect();
  }

  private async connect(): Promise<void> {
    const gen = ++this.generation;
    let ticket: string;
    try {
      const res = await this.opts.http.post<{ ticket?: string }>(this.opts.paths.ticketPath);
      if (!res.ticket) throw new OsewaError("server", "ws-ticket returned no ticket");
      ticket = res.ticket;
    } catch (err) {
      if (gen !== this.generation) return;
      if (err instanceof OsewaError && err.code === "shutdown") {
        this.running = false;
        return;
      }
      this.scheduleRetry();
      return;
    }
    if (gen !== this.generation || !this.running) return;

    const url = `${this.opts.baseUrl.replace(/^http/, "ws")}${this.opts.paths.socketPath}?ticket=${encodeURIComponent(ticket)}`;
    let socket: WebSocketLike;
    try {
      socket = this.opts.createSocket(url);
    } catch {
      this.scheduleRetry();
      return;
    }
    this.socket = socket;
    socket.onopen = () => {
      if (gen !== this.generation) return;
      this.attempt = 0;
      this.opts.onState("connected");
      this.armIdle(gen);
      if (this.everConnected) this.opts.onReconnected();
      this.everConnected = true;
    };
    socket.onmessage = (ev) => {
      if (gen !== this.generation) return;
      this.armIdle(gen);
      const parsed = parseEvent(ev.data);
      if (parsed && parsed.event !== HEARTBEAT_EVENT) this.opts.onEvent(parsed);
    };
    const onDown = () => {
      if (gen !== this.generation) return;
      this.socket = null;
      this.scheduleRetry();
    };
    socket.onclose = onDown;
    socket.onerror = onDown;
  }

  private armIdle(gen: number): void {
    if (this.idleTimer !== null) this.opts.clock.clearTimeout(this.idleTimer);
    this.idleTimer = this.opts.clock.setTimeout(() => {
      if (gen !== this.generation || !this.running) return;
      this.dropSocket();
      this.scheduleRetry();
    }, this.opts.idleTimeoutMs);
  }

  private dropSocket(): void {
    const s = this.socket;
    this.socket = null;
    this.generation++;
    if (s) {
      s.onopen = s.onmessage = s.onclose = s.onerror = null;
      s.close(4000, "reconnecting");
    }
  }

  private scheduleRetry(): void {
    if (!this.running) return;
    this.clearTimers();
    this.opts.onState(this.everConnected ? "reconnecting" : "connecting");
    const base = Math.min(this.opts.maxBackoffMs, 1000 * 2 ** this.attempt);
    const delay = Math.round(base * (0.5 + this.opts.random() / 2));
    this.attempt++;
    this.retryTimer = this.opts.clock.setTimeout(() => {
      this.retryTimer = null;
      if (this.running) void this.connect();
    }, delay);
  }

  private clearTimers(): void {
    if (this.retryTimer !== null) this.opts.clock.clearTimeout(this.retryTimer);
    if (this.idleTimer !== null) this.opts.clock.clearTimeout(this.idleTimer);
    this.retryTimer = null;
    this.idleTimer = null;
  }
}

function parseEvent(data: unknown): WireEvent | null {
  if (typeof data !== "string") return null;
  try {
    const v = JSON.parse(data) as unknown;
    return v && typeof v === "object" ? (v as WireEvent) : null;
  } catch {
    return null;
  }
}

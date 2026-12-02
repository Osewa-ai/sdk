export type OsewaErrorCode =
  | "unauthenticated"
  | "forbidden"
  | "not_found"
  | "invalid_argument"
  | "rate_limited"
  | "network"
  | "server"
  | "shutdown"
  | (string & {});

export class OsewaError extends Error {
  readonly code: OsewaErrorCode;
  readonly status: number;
  readonly retryable: boolean;

  constructor(code: OsewaErrorCode, message: string, status = 0) {
    super(message);
    this.name = "OsewaError";
    this.code = code;
    this.status = status;
    this.retryable = code === "network" || code === "rate_limited" || status >= 500;
  }
}

const codeByStatus: Record<number, OsewaErrorCode> = {
  400: "invalid_argument",
  401: "unauthenticated",
  403: "forbidden",
  404: "not_found",
  409: "conflict",
  429: "rate_limited",
};

export function errorFromResponse(status: number, body: unknown): OsewaError {
  const record = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const serverCode = typeof record.error === "string" ? record.error : undefined;
  const message =
    (typeof record.message === "string" && record.message) ||
    serverCode ||
    `request failed with status ${status}`;
  const code = serverCode ?? codeByStatus[status] ?? (status >= 500 ? "server" : "unknown");
  return new OsewaError(code, message, status);
}

import { createHmac, createSign, randomUUID, type KeyObject } from "node:crypto";

export const OSEWA_AUDIENCE = "osewa";
export const DEFAULT_EXPIRES_IN_SECONDS = 600;
export const MAX_EXPIRES_IN_SECONDS = 3600;

export interface IdentityUser {
  id: string;
  email?: string;
  name?: string;
  emailVerified?: boolean;
}

export interface IdentityOrganization {
  id: string;
  name?: string;
}

interface SignBase {
  issuer: string;
  user: IdentityUser;
  organization?: IdentityOrganization;
  expiresInSeconds?: number;
  now?: () => number;
  jwtId?: string;
}

export type SignIdentityTokenOptions =
  | (SignBase & { secret: string; privateKey?: never })
  | (SignBase & { privateKey: string | KeyObject; secret?: never });

export class IdentityTokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IdentityTokenError";
  }
}

export function signIdentityToken(opts: SignIdentityTokenOptions): string {
  if (!opts.issuer) throw new IdentityTokenError("issuer is required");
  if (!opts.user?.id) throw new IdentityTokenError("user.id is required");
  const ttl = opts.expiresInSeconds ?? DEFAULT_EXPIRES_IN_SECONDS;
  if (!Number.isInteger(ttl) || ttl <= 0 || ttl > MAX_EXPIRES_IN_SECONDS) {
    throw new IdentityTokenError(`expiresInSeconds must be an integer between 1 and ${MAX_EXPIRES_IN_SECONDS}`);
  }
  if (opts.organization && !opts.organization.id) throw new IdentityTokenError("organization.id is required");

  const iat = Math.floor((opts.now ?? Date.now)() / 1000);
  const payload: Record<string, unknown> = {
    iss: opts.issuer,
    aud: OSEWA_AUDIENCE,
    sub: opts.user.id,
    iat,
    exp: iat + ttl,
    jti: opts.jwtId ?? randomUUID(),
  };
  if (opts.user.email) payload.email = opts.user.email;
  if (opts.user.name) payload.name = opts.user.name;
  if (opts.user.emailVerified !== undefined) payload.email_verified = opts.user.emailVerified;
  if (opts.organization) {
    payload.org_external_id = opts.organization.id;
    if (opts.organization.name) payload.org_name = opts.organization.name;
  }

  if ("secret" in opts && opts.secret) {
    return sign({ alg: "HS256", typ: "JWT" }, payload, (input) => createHmac("sha256", opts.secret).update(input).digest());
  }
  if ("privateKey" in opts && opts.privateKey) {
    const key = opts.privateKey;
    return sign({ alg: "RS256", typ: "JWT" }, payload, (input) => createSign("RSA-SHA256").update(input).sign(key));
  }
  throw new IdentityTokenError("pass either secret (HS256) or privateKey (RS256)");
}

function sign(header: object, payload: object, mac: (input: string) => Buffer): string {
  const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  return `${input}.${mac(input).toString("base64url")}`;
}

function b64url(s: string): string {
  return Buffer.from(s, "utf8").toString("base64url");
}

import { describe, expect, test } from "bun:test";
import { createHmac, createVerify, generateKeyPairSync } from "node:crypto";
import { IdentityTokenError, signIdentityToken } from "./index.ts";

function decode(token: string) {
  const [h, p, s] = token.split(".");
  return {
    header: JSON.parse(Buffer.from(h ?? "", "base64url").toString()) as Record<string, unknown>,
    payload: JSON.parse(Buffer.from(p ?? "", "base64url").toString()) as Record<string, unknown>,
    input: `${h}.${p}`,
    signature: Buffer.from(s ?? "", "base64url"),
  };
}

const now = () => 1_750_000_000_000;

describe("signIdentityToken", () => {
  test("HS256 carries the claims Osewa verifies", () => {
    const token = signIdentityToken({
      issuer: "emb_live_abc",
      secret: "embsec_shh",
      user: { id: "user-1", email: "ada@example.com", name: "Ada", emailVerified: true },
      organization: { id: "acct-9", name: "Ada & Bo" },
      now,
      jwtId: "j-1",
    });
    const d = decode(token);
    expect(d.header).toEqual({ alg: "HS256", typ: "JWT" });
    expect(d.payload).toEqual({
      iss: "emb_live_abc",
      aud: "osewa",
      sub: "user-1",
      iat: 1_750_000_000,
      exp: 1_750_000_600,
      jti: "j-1",
      email: "ada@example.com",
      name: "Ada",
      email_verified: true,
      org_external_id: "acct-9",
      org_name: "Ada & Bo",
    });
    const expected = createHmac("sha256", "embsec_shh").update(d.input).digest();
    expect(d.signature.equals(expected)).toBe(true);
  });

  test("RS256 verifies with the public key", () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const token = signIdentityToken({ issuer: "emb_live_rs", privateKey, user: { id: "u" }, now });
    const d = decode(token);
    expect(d.header.alg).toBe("RS256");
    expect(createVerify("RSA-SHA256").update(d.input).verify(publicKey, d.signature)).toBe(true);
    expect(d.payload.email).toBeUndefined();
    expect(typeof d.payload.jti).toBe("string");
  });

  test("rejects missing inputs and over-long lifetimes", () => {
    const base = { issuer: "emb_live_x", secret: "s", user: { id: "u" } };
    expect(() => signIdentityToken({ ...base, issuer: "" })).toThrow(IdentityTokenError);
    expect(() => signIdentityToken({ ...base, user: { id: "" } })).toThrow(IdentityTokenError);
    expect(() => signIdentityToken({ ...base, expiresInSeconds: 3601 })).toThrow(IdentityTokenError);
    expect(() => signIdentityToken({ ...base, expiresInSeconds: 0 })).toThrow(IdentityTokenError);
    expect(() => signIdentityToken({ ...base, organization: { id: "" } })).toThrow(IdentityTokenError);
    expect(() => signIdentityToken({ issuer: "emb_live_x", secret: "", user: { id: "u" } })).toThrow(IdentityTokenError);
  });
});

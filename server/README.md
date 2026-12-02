# @osewa/server

Sign Osewa identity tokens on your server. Your frontend's
`getIdentityToken` calls an endpoint of yours that returns one of these for the
logged-in user.

```ts
import { signIdentityToken } from "@osewa/server";

app.get("/api/support-token", requireUser, (req, res) => {
  res.type("text/plain").send(
    signIdentityToken({
      issuer: process.env.OSEWA_EMBED_ISS!,
      secret: process.env.OSEWA_EMBED_SECRET!,
      user: { id: req.user.id, email: req.user.email, name: req.user.name, emailVerified: true },
      organization: { id: req.account.id, name: req.account.name },
    }),
  );
});
```

- `secret` signs HS256 with the embed app's `embsec_…` secret; `privateKey`
  signs RS256 for an app created with a public key.
- `user.id` must be stable forever: it is the contact's identity in Osewa.
- `organization` is optional and groups teammates under one organization.
- Tokens last 10 minutes by default and at most one hour, which is the most
  Osewa accepts.

Never sign in the browser. Go services can use
`github.com/osewa-ai/sdk/go/osewaidentity`, which takes the same
inputs.

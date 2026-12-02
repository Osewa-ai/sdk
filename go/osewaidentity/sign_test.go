package osewaidentity

import (
	"crypto"
	"crypto/hmac"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"
)

func split(t *testing.T, token string) (header, payload map[string]any, input string, sig []byte) {
	t.Helper()
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		t.Fatalf("token has %d parts", len(parts))
	}
	dec := func(s string) []byte {
		b, err := base64.RawURLEncoding.DecodeString(s)
		if err != nil {
			t.Fatalf("decode: %v", err)
		}
		return b
	}
	if err := json.Unmarshal(dec(parts[0]), &header); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(dec(parts[1]), &payload); err != nil {
		t.Fatal(err)
	}
	return header, payload, parts[0] + "." + parts[1], dec(parts[2])
}

var fixedNow = func() time.Time { return time.Unix(1_750_000_000, 0) }

func TestSignHS256(t *testing.T) {
	tok, err := Sign(Options{
		Issuer:       "emb_live_abc",
		Secret:       []byte("embsec_shh"),
		User:         User{ID: "user-1", Email: "ada@example.com", Name: "Ada", EmailVerified: Bool(true)},
		Organization: &Organization{ID: "acct-9", Name: "Ada & Bo"},
		Now:          fixedNow,
		JWTID:        "j-1",
	})
	if err != nil {
		t.Fatal(err)
	}
	h, p, input, sig := split(t, tok)
	if h["alg"] != "HS256" || h["typ"] != "JWT" {
		t.Errorf("header = %v", h)
	}
	want := map[string]any{
		"iss": "emb_live_abc", "aud": "osewa", "sub": "user-1",
		"iat": float64(1_750_000_000), "exp": float64(1_750_000_600), "jti": "j-1",
		"email": "ada@example.com", "name": "Ada", "email_verified": true,
		"org_external_id": "acct-9", "org_name": "Ada & Bo",
	}
	for k, v := range want {
		if p[k] != v {
			t.Errorf("claim %s = %v, want %v", k, p[k], v)
		}
	}
	if len(p) != len(want) {
		t.Errorf("payload has %d claims, want %d: %v", len(p), len(want), p)
	}
	mac := hmac.New(sha256.New, []byte("embsec_shh"))
	mac.Write([]byte(input))
	if !hmac.Equal(mac.Sum(nil), sig) {
		t.Error("HS256 signature does not verify")
	}
}

func TestSignRS256(t *testing.T) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	tok, err := Sign(Options{Issuer: "emb_live_rs", PrivateKey: key, User: User{ID: "u"}, Now: fixedNow})
	if err != nil {
		t.Fatal(err)
	}
	h, p, input, sig := split(t, tok)
	if h["alg"] != "RS256" {
		t.Errorf("alg = %v", h["alg"])
	}
	if _, ok := p["email"]; ok {
		t.Error("empty email should be omitted")
	}
	if p["jti"] == "" {
		t.Error("jti should be generated")
	}
	digest := sha256.Sum256([]byte(input))
	if err := rsa.VerifyPKCS1v15(&key.PublicKey, crypto.SHA256, digest[:], sig); err != nil {
		t.Errorf("RS256 signature does not verify: %v", err)
	}
}

func TestSignInvalid(t *testing.T) {
	key, _ := rsa.GenerateKey(rand.Reader, 1024)
	base := Options{Issuer: "emb_live_x", Secret: []byte("s"), User: User{ID: "u"}}
	cases := []struct {
		name string
		mut  func(o *Options)
		want error
	}{
		{"no issuer", func(o *Options) { o.Issuer = "" }, ErrIssuerRequired},
		{"no user", func(o *Options) { o.User.ID = "" }, ErrUserIDRequired},
		{"no org id", func(o *Options) { o.Organization = &Organization{Name: "x"} }, ErrOrgIDRequired},
		{"no key", func(o *Options) { o.Secret = nil }, ErrKeyRequired},
		{"both keys", func(o *Options) { o.PrivateKey = key }, ErrKeyRequired},
		{"too long", func(o *Options) { o.ExpiresIn = 61 * time.Minute }, ErrExpiresInOutOfRange},
		{"negative", func(o *Options) { o.ExpiresIn = -time.Second }, ErrExpiresInOutOfRange},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			o := base
			c.mut(&o)
			if _, err := Sign(o); !errors.Is(err, c.want) {
				t.Errorf("err = %v, want %v", err, c.want)
			}
		})
	}
}

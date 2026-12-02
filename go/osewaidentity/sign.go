package osewaidentity

import (
	"crypto"
	"crypto/hmac"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"time"
)

const (
	Audience         = "osewa"
	DefaultExpiresIn = 10 * time.Minute
	MaxExpiresIn     = time.Hour
	algHS256         = "HS256"
	algRS256         = "RS256"
)

var (
	ErrIssuerRequired      = errors.New("osewaidentity: issuer is required")
	ErrUserIDRequired      = errors.New("osewaidentity: user id is required")
	ErrOrgIDRequired       = errors.New("osewaidentity: organization id is required")
	ErrKeyRequired         = errors.New("osewaidentity: set exactly one of Secret (HS256) or PrivateKey (RS256)")
	ErrExpiresInOutOfRange = fmt.Errorf("osewaidentity: ExpiresIn must be greater than 0 and at most %s", MaxExpiresIn)
)

type User struct {
	ID            string
	Email         string
	Name          string
	EmailVerified *bool
}

type Organization struct {
	ID   string
	Name string
}

type Options struct {
	Issuer       string
	Secret       []byte
	PrivateKey   *rsa.PrivateKey
	User         User
	Organization *Organization
	ExpiresIn    time.Duration
	Now          func() time.Time
	JWTID        string
}

type claims struct {
	Iss           string `json:"iss"`
	Aud           string `json:"aud"`
	Sub           string `json:"sub"`
	Iat           int64  `json:"iat"`
	Exp           int64  `json:"exp"`
	Jti           string `json:"jti"`
	Email         string `json:"email,omitempty"`
	Name          string `json:"name,omitempty"`
	EmailVerified *bool  `json:"email_verified,omitempty"`
	OrgExternalID string `json:"org_external_id,omitempty"`
	OrgName       string `json:"org_name,omitempty"`
}

func Sign(opts Options) (string, error) {
	if opts.Issuer == "" {
		return "", ErrIssuerRequired
	}
	if opts.User.ID == "" {
		return "", ErrUserIDRequired
	}
	if opts.Organization != nil && opts.Organization.ID == "" {
		return "", ErrOrgIDRequired
	}
	if (len(opts.Secret) > 0) == (opts.PrivateKey != nil) {
		return "", ErrKeyRequired
	}
	ttl := opts.ExpiresIn
	if ttl == 0 {
		ttl = DefaultExpiresIn
	}
	if ttl < 0 || ttl > MaxExpiresIn {
		return "", ErrExpiresInOutOfRange
	}
	now := time.Now
	if opts.Now != nil {
		now = opts.Now
	}
	jti := opts.JWTID
	if jti == "" {
		var err error
		if jti, err = randomID(); err != nil {
			return "", err
		}
	}
	iat := now().Unix()
	c := claims{
		Iss:           opts.Issuer,
		Aud:           Audience,
		Sub:           opts.User.ID,
		Iat:           iat,
		Exp:           iat + int64(ttl/time.Second),
		Jti:           jti,
		Email:         opts.User.Email,
		Name:          opts.User.Name,
		EmailVerified: opts.User.EmailVerified,
	}
	if opts.Organization != nil {
		c.OrgExternalID = opts.Organization.ID
		c.OrgName = opts.Organization.Name
	}

	alg := algHS256
	if opts.PrivateKey != nil {
		alg = algRS256
	}
	header, err := json.Marshal(map[string]string{"alg": alg, "typ": "JWT"})
	if err != nil {
		return "", err
	}
	payload, err := json.Marshal(c)
	if err != nil {
		return "", err
	}
	input := b64(header) + "." + b64(payload)

	var sig []byte
	if alg == algHS256 {
		mac := hmac.New(sha256.New, opts.Secret)
		mac.Write([]byte(input))
		sig = mac.Sum(nil)
	} else {
		digest := sha256.Sum256([]byte(input))
		if sig, err = rsa.SignPKCS1v15(rand.Reader, opts.PrivateKey, crypto.SHA256, digest[:]); err != nil {
			return "", err
		}
	}
	return input + "." + b64(sig), nil
}

func Bool(v bool) *bool { return &v }

func b64(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }

func randomID() (string, error) {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(b[:]), nil
}

package auth

import (
	"os"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

type Claims struct {
	UserID   string `json:"uid"`
	Username string `json:"uname"`
	Role     string `json:"role"`
	jwt.RegisteredClaims
}

func secret() []byte { return []byte(os.Getenv("JWT_SECRET")) }

func ttl(k string, def time.Duration) time.Duration {
	if v := os.Getenv(k); v != "" {
		if d, err := time.ParseDuration(v); err == nil {
			return d
		}
	}
	return def
}

func NewAccessToken(uid, uname, role string) (string, time.Time, error) {
	now := time.Now()
	exp := now.Add(ttl("ACCESS_TOKEN_TTL", 15*time.Minute))
	t := jwt.NewWithClaims(jwt.SigningMethodHS256, Claims{
		UserID: uid, Username: uname, Role: role,
		RegisteredClaims: jwt.RegisteredClaims{
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(exp),
		},
	})
	s, err := t.SignedString(secret())
	return s, exp, err
}

func NewRefreshToken(uid string) (string, time.Time, error) {
	now := time.Now()
	exp := now.Add(ttl("REFRESH_TOKEN_TTL", 30*24*time.Hour))
	t := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.RegisteredClaims{
		Subject:   uid,
		IssuedAt:  jwt.NewNumericDate(now),
		ExpiresAt: jwt.NewNumericDate(exp),
	})
	s, err := t.SignedString(secret())
	return s, exp, err
}

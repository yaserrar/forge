package auth

import (
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

func TestPasswords(t *testing.T) {
	hash := hashPassword("correct horse")
	if !strings.HasPrefix(hash, "$argon2id$v=19$m=19456,t=2,p=1$") {
		t.Errorf("unexpected format: %s", hash)
	}
	if hash == hashPassword("correct horse") {
		t.Error("two hashes of one password must differ (salt)")
	}
	if !checkPassword("correct horse", hash) {
		t.Error("the right password was refused")
	}
	for _, bad := range []string{hash, "", "$argon2id$v=19$m=19456,t=2,p=1$$", "plain text"} {
		if checkPassword("wrong horse", bad) {
			t.Errorf("a wrong password was accepted for %q", bad)
		}
	}
}

func TestTokens(t *testing.T) {
	ours := tokens{key: []byte(strings.Repeat("k", 32)), ttl: time.Hour}
	user := uuid.New()
	token, err := ours.sign(user)
	if err != nil {
		t.Fatal(err)
	}
	if got, err := ours.read(token); err != nil || got != user {
		t.Errorf("got %v, %v", got, err)
	}

	expired, _ := tokens{key: ours.key, ttl: -time.Hour}.sign(user)
	forged, _ := tokens{key: []byte(strings.Repeat("x", 32)), ttl: time.Hour}.sign(user)
	unsigned, _ := jwt.NewWithClaims(jwt.SigningMethodNone, jwt.RegisteredClaims{
		Subject:   user.String(),
		ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Hour)),
	}).SignedString(jwt.UnsafeAllowNoneSignatureType)
	for name, bad := range map[string]string{"expired": expired, "forged": forged, "unsigned": unsigned, "garbage": "a.b.c"} {
		if _, err := ours.read(bad); err == nil {
			t.Errorf("an %s token was accepted", name)
		}
	}
}

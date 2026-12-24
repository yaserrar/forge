package auth

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"fmt"
	"strings"
	"sync"

	"golang.org/x/crypto/argon2"
)

// Argon2id parameters (OWASP's minimum). They are stored in every hash, so raising them keeps old passwords valid.
const (
	argonMemory  = 19 * 1024 // KiB
	argonTime    = 2
	argonThreads = 1
	keyLength    = 32
)

const hashFormat = "$argon2id$v=%d$m=%d,t=%d,p=%d$"

func hashPassword(password string) string {
	salt := make([]byte, 16)
	_, _ = rand.Read(salt) // never fails
	key := argon2.IDKey([]byte(password), salt, argonTime, argonMemory, argonThreads, keyLength)
	encode := base64.RawStdEncoding.EncodeToString
	return fmt.Sprintf(hashFormat, argon2.Version, argonMemory, argonTime, argonThreads) + encode(salt) + "$" + encode(key)
}

func checkPassword(password, hash string) bool {
	parts := strings.Split(hash, "$") // "", argon2id, v=…, m=…,t=…,p=…, salt, key
	if len(parts) != 6 {
		return false
	}
	var version int
	var memory, time uint32
	var threads uint8
	if _, err := fmt.Sscanf(hash, hashFormat, &version, &memory, &time, &threads); err != nil || version != argon2.Version {
		return false
	}
	salt, saltErr := base64.RawStdEncoding.DecodeString(parts[4])
	key, keyErr := base64.RawStdEncoding.DecodeString(parts[5])
	if saltErr != nil || keyErr != nil || len(key) == 0 {
		return false
	}
	got := argon2.IDKey([]byte(password), salt, time, memory, threads, uint32(len(key)))
	return subtle.ConstantTimeCompare(got, key) == 1
}

// dummyHash is checked when there is no password to check, so an unknown email takes as long as a wrong password.
var dummyHash = sync.OnceValue(func() string { return hashPassword("dummy password") })

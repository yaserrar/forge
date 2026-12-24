// Package migrations holds the database schema, one goose file per change, built into the binaries.
package migrations

import "embed"

// FS has every migration.
//
//go:embed *.sql
var FS embed.FS

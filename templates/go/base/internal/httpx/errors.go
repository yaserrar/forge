// Package httpx holds what every handler shares: JSON in and out, validation and one error shape.
package httpx

import (
	"errors"
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5/middleware"
)

// Issue is a problem with one field. Path locates it: ["name"].
type Issue struct {
	Path    []string `json:"path"`
	Message string   `json:"message"`
}

// Error is what the client gets for every failure: {"statusCode", "message", "code"?, "issues"?}.
type Error struct {
	Status  int     `json:"statusCode"`
	Message string  `json:"message"`
	Code    string  `json:"code,omitempty"`
	Issues  []Issue `json:"issues,omitempty"`
}

func (e *Error) Error() string { return e.Message }

// Invalid is a 400 with field issues.
func Invalid(issues ...Issue) *Error {
	message := "Some fields need fixing."
	if len(issues) == 1 {
		message = issues[0].Message
	}
	return &Error{Status: http.StatusBadRequest, Message: message, Code: "VALIDATION_FAILED", Issues: issues}
}

// FieldConflict is a 409 shown next to the field (a duplicate name, an email already used).
func FieldConflict(field, message string) *Error {
	issues := []Issue{{Path: []string{field}, Message: message}}
	return &Error{Status: http.StatusConflict, Message: message, Code: "VALIDATION_FAILED", Issues: issues}
}

// NotFound is a 404: "Project not found."
func NotFound(what string) *Error {
	return &Error{Status: http.StatusNotFound, Message: what + " not found.", Code: "NOT_FOUND"}
}

// Unauthorized is a 401.
func Unauthorized(message string) *Error {
	return &Error{Status: http.StatusUnauthorized, Message: message, Code: "UNAUTHORIZED"}
}

// Handler is an http.HandlerFunc that can fail.
type Handler func(w http.ResponseWriter, r *http.Request) error

// Handle turns h into an http.HandlerFunc: a returned error becomes the response.
func Handle(h Handler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := h(w, r); err != nil {
			WriteError(w, r, err)
		}
	}
}

// WriteError answers with err when it is an *Error. Anything else is logged and hidden behind a 500.
func WriteError(w http.ResponseWriter, r *http.Request, err error) {
	var known *Error
	if !errors.As(err, &known) {
		slog.ErrorContext(r.Context(), "request failed", "error", err, "request_id", middleware.GetReqID(r.Context()))
		known = &Error{Status: http.StatusInternalServerError, Message: "Something went wrong. Try again."}
	}
	_ = JSON(w, known.Status, known)
}

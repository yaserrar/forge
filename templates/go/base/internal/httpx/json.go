package httpx

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"reflect"
	"strings"

	"github.com/go-playground/validator/v10"
)

const maxBody = 1 << 20 // 1 MB

// JSON writes v with the given status.
func JSON(w http.ResponseWriter, status int, v any) error {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	return json.NewEncoder(w).Encode(v)
}

// Normalizer cleans a request before it is validated (trims strings, lowercases an email).
type Normalizer interface{ Normalize() }

// Decode reads the JSON body into a T, then normalizes and validates it.
func Decode[T any](w http.ResponseWriter, r *http.Request) (T, error) {
	var body T
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBody))
	err := dec.Decode(&body)
	if err == nil {
		if _, extra := dec.Token(); !errors.Is(extra, io.EOF) {
			err = errors.New("more than one JSON value")
		}
	}
	if err != nil {
		return body, bodyError(err)
	}
	if n, ok := any(&body).(Normalizer); ok {
		n.Normalize()
	}
	return body, Validate(body)
}

func bodyError(err error) error {
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		return &Error{Status: http.StatusRequestEntityTooLarge, Message: "The request body is too large."}
	}
	var wrongType *json.UnmarshalTypeError
	if errors.As(err, &wrongType) && wrongType.Field != "" {
		return Invalid(Issue{Path: strings.Split(wrongType.Field, "."), Message: "This value has the wrong type."})
	}
	return &Error{Status: http.StatusBadRequest, Message: "The request body is not valid JSON."}
}

var validate = newValidator()

func newValidator() *validator.Validate {
	v := validator.New(validator.WithRequiredStructEnabled())
	// Issues carry the JSON name of a field, not its Go name.
	v.RegisterTagNameFunc(func(f reflect.StructField) string {
		name, _, _ := strings.Cut(f.Tag.Get("json"), ",")
		return name
	})
	return v
}

// Validate checks the `validate` tags of a struct and returns a 400 listing every issue.
func Validate(v any) error {
	err := validate.Struct(v)
	var invalid validator.ValidationErrors
	if !errors.As(err, &invalid) {
		return err
	}
	issues := make([]Issue, len(invalid))
	for i, e := range invalid {
		issues[i] = Issue{Path: []string{e.Field()}, Message: message(e)}
	}
	return Invalid(issues...)
}

// message is what a person reads. Add a case when you use a new validation tag.
func message(e validator.FieldError) string {
	text := e.Kind() == reflect.String
	switch {
	case e.Tag() == "required":
		return "This field is required."
	case e.Tag() == "email":
		return "Enter a valid email address."
	case e.Tag() == "min" && text:
		return "Use at least " + e.Param() + " characters."
	case e.Tag() == "max" && text:
		return "Use at most " + e.Param() + " characters."
	case e.Tag() == "min":
		return "Must be at least " + e.Param() + "."
	case e.Tag() == "max":
		return "Must be at most " + e.Param() + "."
	default:
		return "This value is not valid."
	}
}

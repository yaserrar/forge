package httpx

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

// Page is one page of a list.
type Page[T any] struct {
	Items     []T   `json:"items"`
	Total     int64 `json:"total"`
	Page      int64 `json:"page"`
	PageSize  int64 `json:"pageSize"`
	PageCount int64 `json:"pageCount"`
}

// ListQuery is the query string of a list: ?page=1&pageSize=20&q=text.
type ListQuery struct {
	Page     int64  `json:"page" validate:"min=1,max=1000000"`
	PageSize int64  `json:"pageSize" validate:"min=1,max=100"`
	Search   string `json:"q" validate:"max=200"`
}

// Offset is how many rows come before this page.
func (q ListQuery) Offset() int64 { return (q.Page - 1) * q.PageSize }

// NewPage puts the rows in the answer.
func NewPage[Row, T any](q ListQuery, total int64, rows []Row, present func(Row) T) Page[T] {
	items := make([]T, len(rows)) // never null in JSON
	for i, row := range rows {
		items[i] = present(row)
	}
	pages := (total + q.PageSize - 1) / q.PageSize
	return Page[T]{Items: items, Total: total, Page: q.Page, PageSize: q.PageSize, PageCount: pages}
}

// ReadListQuery parses and validates the query string of a list.
func ReadListQuery(r *http.Request) (ListQuery, error) {
	values := r.URL.Query()
	q := ListQuery{Page: 1, PageSize: 20, Search: strings.TrimSpace(values.Get("q"))}
	for name, target := range map[string]*int64{"page": &q.Page, "pageSize": &q.PageSize} {
		if raw := values.Get(name); raw != "" {
			n, err := strconv.ParseInt(raw, 10, 64)
			if err != nil {
				return q, Invalid(Issue{Path: []string{name}, Message: "Must be a whole number."})
			}
			*target = n
		}
	}
	return q, Validate(q)
}

// ID reads the {id} of the route.
func ID(r *http.Request) (uuid.UUID, error) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		return id, Invalid(Issue{Path: []string{"id"}, Message: "Invalid id."})
	}
	return id, nil
}

// Optional is a field of a PATCH body: Set tells "not sent" from null, which leaves the zero Value.
type Optional[T any] struct {
	Set   bool
	Value T
}

// UnmarshalJSON runs only when the field was sent.
func (o *Optional[T]) UnmarshalJSON(data []byte) error {
	o.Set = true
	return json.Unmarshal(data, &o.Value)
}

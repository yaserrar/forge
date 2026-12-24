package httpx

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type person struct {
	Name string `json:"name" validate:"required,max=5"`
	Age  int    `json:"age" validate:"min=18"`
}

func (p *person) Normalize() { p.Name = strings.TrimSpace(p.Name) }

func post(body string) (int, Error) {
	handler := Handle(func(w http.ResponseWriter, r *http.Request) error {
		p, err := Decode[person](w, r)
		if err != nil {
			return err
		}
		return JSON(w, http.StatusOK, p)
	})
	res := httptest.NewRecorder()
	handler(res, httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body)))
	var got Error
	_ = json.Unmarshal(res.Body.Bytes(), &got)
	return res.Code, got
}

func TestDecode(t *testing.T) {
	tests := []struct {
		name, body string
		status     int
		message    string
		fields     string
	}{
		{"valid, trimmed", `{"name":"  Ada  ","age":36}`, 200, "", ""},
		{"blank name", `{"name":"  ","age":36}`, 400, "This field is required.", "name"},
		{"two issues", `{"name":"Augusta","age":3}`, 400, "Some fields need fixing.", "name,age"},
		{"wrong type", `{"name":7,"age":36}`, 400, "This value has the wrong type.", "name"},
		{"not JSON", `{"name":`, 400, "The request body is not valid JSON.", ""},
		{"two values", `{"name":"Ada","age":36} {}`, 400, "The request body is not valid JSON.", ""},
		{"too large", `{"name":"` + strings.Repeat("a", maxBody) + `"}`, 413, "The request body is too large.", ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			status, got := post(tt.body)
			var fields []string
			for _, issue := range got.Issues {
				fields = append(fields, issue.Path...)
			}
			if status != tt.status || got.Message != tt.message || strings.Join(fields, ",") != tt.fields {
				t.Errorf("got %d %+v", status, got)
			}
		})
	}
}

func TestUnknownErrorsAreHidden(t *testing.T) {
	res := httptest.NewRecorder()
	WriteError(res, httptest.NewRequest(http.MethodGet, "/", nil), errors.New("password=hunter2"))
	if res.Code != 500 || strings.Contains(res.Body.String(), "hunter2") {
		t.Errorf("got %d %s", res.Code, res.Body)
	}
}

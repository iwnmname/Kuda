package handlers

import (
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/iwnmname/Kuda/internal/db"
)

func TestParseSuggestions(t *testing.T) {
	results, err := parseSuggestions(strings.NewReader(`{
   "meta":{"code":200},"result":{"items":[
    {"type":"branch","name":"Кофе, кафе","name_ex":{"primary":"Кофе"},"address_name":"Парк","full_address_name":"Город, Парк","point":{"lon":30.32,"lat":59.95}},
    {"type":"branch","name":"Бар","address_name":"Улица","point":{"lon":0,"lat":0}},
    {"type":"branch","name":"Нет точки","address_name":"Улица"},
    {"type":"branch","name":"Ошибка","address_name":"Улица","point":{"lon":200,"lat":10}},
    {"type":"building","name":"Дом","address_name":"Улица","point":{"lon":1,"lat":2}}
   ]}
 }`))
	if err != nil || len(results) != 2 {
		t.Fatalf("suggestions: %v, %v", results, err)
	}
	if p := results[0]; p.Name != "Кофе" || p.Address != "Город, Парк" || *p.Latitude != 59.95 || *p.Longitude != 30.32 {
		t.Errorf("unexpected branch: %+v", p)
	}
	if p := results[1]; p.Name != "Бар" || p.Address != "Улица" {
		t.Errorf("unexpected fallback: %+v", p)
	}
}

func TestSuggestErrors(t *testing.T) {
	empty, err := parseSuggestions(strings.NewReader(`{"meta":{"code":404}}`))
	if err != nil || empty == nil || len(empty) != 0 {
		t.Fatal("expected an empty array for no matches")
	}
	for _, input := range []string{`{"meta":{"code":403}}`, `{}`, `not JSON`} {
		if _, err := parseSuggestions(strings.NewReader(input)); err == nil {
			t.Errorf("expected error for %s", input)
		}
	}
}

func TestMapConfig(t *testing.T) {
	for _, tc := range []struct {
		api  api
		want string
	}{
		{api{mapKey: "map", searchKey: "secret"}, `{"mapKey":"map","search":true}`},
		{api{mapKey: "map"}, `{"mapKey":"map","search":false}`},
		{api{browserSearch: true, searchKey: "secret"}, `{"mapKey":"","search":true}`},
		{api{browserSearch: true, mapKey: "map"}, `{"browserSearch":true,"mapKey":"map","search":true}`},
		{api{browserSearch: true, mapKey: "map", searchKey: "secret"}, `{"browserSearch":true,"mapKey":"map","search":true}`},
	} {
		w := httptest.NewRecorder()
		tc.api.mapConfig(w, nil, db.CurrentAccountRow{})
		if got := strings.TrimSpace(w.Body.String()); got != tc.want {
			t.Errorf("map config: got %s, want %s", got, tc.want)
		}
	}
}

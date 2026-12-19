package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/iwnmname/Kuda/internal/db"
)

type coordinates struct {
	Latitude  *float64 `json:"latitude"`
	Longitude *float64 `json:"longitude"`
}

func (c coordinates) valid() bool {
	if c.Latitude == nil || c.Longitude == nil {
		return c.Latitude == nil && c.Longitude == nil
	}
	return *c.Latitude >= -90 && *c.Latitude <= 90 && *c.Longitude >= -180 && *c.Longitude <= 180
}

type suggestion struct {
	BranchID string `json:"branchId"`
	Name     string `json:"name"`
	Address  string `json:"address"`
	coordinates
}

func (a *api) mapConfig(w http.ResponseWriter, _ *http.Request, _ db.CurrentAccountRow) {
	config := map[string]any{"mapKey": a.mapKey, "search": a.searchKey != ""}
	if a.browserSearch && a.mapKey != "" {
		config["browserSearch"] = true
		config["search"] = true
	}
	sendJSON(w, http.StatusOK, config)
}

func (a *api) suggest(w http.ResponseWriter, r *http.Request, _ db.CurrentAccountRow) {
	var input struct {
		Query string `json:"query"`
		coordinates
	}
	if !readJSON(w, r, &input) {
		return
	}
	q := strings.TrimSpace(input.Query)
	if !validPlaceText(q, 60) || utf8.RuneCountInString(q) < 3 || !input.coordinates.valid() || input.Latitude == nil {
		sendJSON(w, 400, "Проверьте запрос и центр карты.")
		return
	}
	if a.searchKey == "" {
		sendJSON(w, 503, "Поиск 2ГИС не настроен.")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	params := url.Values{
		"q": {q}, "key": {a.searchKey}, "type": {"branch"}, "page_size": {"6"},
		"fields":   {"items.point,items.full_address_name,items.name_ex"},
		"location": {strconv.FormatFloat(*input.Longitude, 'f', 6, 64) + "," + strconv.FormatFloat(*input.Latitude, 'f', 6, 64)},
	}
	results, err := searchBranches(ctx, params)
	if err != nil {
		// The upstream URL contains the key. Never log the request or forward its errors.
		sendJSON(w, 502, "Подсказки 2ГИС временно недоступны.")
		return
	}
	sendJSON(w, 200, results)
}

func searchBranches(ctx context.Context, params url.Values) ([]suggestion, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://catalog.api.2gis.com/3.0/suggests?"+params.Encode(), nil)
	if err != nil {
		return nil, err
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, errors.New("2GIS request failed")
	}
	return parseSuggestions(io.LimitReader(resp.Body, 512<<10))
}

func parseSuggestions(r io.Reader) ([]suggestion, error) {
	var response struct {
		Meta   struct{ Code int }
		Result struct {
			Items []struct {
				ID, Name, Type string
				NameEx         struct{ Primary string } `json:"name_ex"`
				FullAddress    string                   `json:"full_address_name"`
				Address        string                   `json:"address_name"`
				Point          struct{ Lat, Lon *float64 }
			}
		}
	}
	if err := json.NewDecoder(r).Decode(&response); err != nil {
		return nil, err
	}
	items := []suggestion{}
	if response.Meta.Code == 404 {
		return items, nil
	}
	if response.Meta.Code != 200 {
		return nil, errors.New("2GIS search failed")
	}
	for _, item := range response.Result.Items {
		point := coordinates{Latitude: item.Point.Lat, Longitude: item.Point.Lon}
		if item.Type != "branch" || point.Latitude == nil || !point.valid() {
			continue
		}
		name := strings.TrimSpace(item.NameEx.Primary)
		if name == "" {
			name = strings.TrimSpace(item.Name)
		}
		address := strings.TrimSpace(item.FullAddress)
		if !validPlaceText(address, 80) {
			address = strings.TrimSpace(item.Address)
		}
		if validPlaceText(name, 60) && validPlaceText(address, 80) {
			items = append(items, suggestion{BranchID: item.ID, Name: name, Address: address, coordinates: point})
		}
	}
	return items, nil
}

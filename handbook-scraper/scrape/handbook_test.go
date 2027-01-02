package scrape

import (
	"io"
	"net/http"
	"reflect"
	"strings"
	"testing"
)

type transport func(*http.Request) (*http.Response, error)

func (t transport) RoundTrip(request *http.Request) (*http.Response, error) {
	return t(request)
}

func TestAddSitemapItems(t *testing.T) {
	page := []byte(`<urlset>
		<url><loc>https://handbook.monash.edu/2027/units/FIT2115</loc></url>
		<url><loc>https://handbook.monash.edu/2027/units/FIT2115</loc></url>
		<url><loc>https://handbook.monash.edu/2026/units/FIT1008</loc></url>
		<url><loc>https://handbook.monash.edu/2027/courses/C2001</loc></url>
		<url><loc>https://handbook.monash.edu/2027/units/FIT2115/extra</loc></url>
		<url><loc>https://handbook.monash.edu/search</loc></url>
	</urlset>`)

	index := make(map[string]map[string]bool)
	addSitemapItems(page, index)

	// Repeats collapse, and anything that is not a handbook item is skipped
	want := map[string]map[string]bool{
		"2027/units":   {"FIT2115": true},
		"2026/units":   {"FIT1008": true},
		"2027/courses": {"C2001": true},
	}
	if !reflect.DeepEqual(index, want) {
		t.Errorf("index = %v, want %v", index, want)
	}
}

func TestGetContentKeepsWhatToRetry(t *testing.T) {
	defer func(original http.RoundTripper) { http.DefaultClient.Transport = original }(http.DefaultClient.Transport)

	for _, test := range []struct {
		name                string
		status              int
		body                string
		failed, rateLimited int
	}{
		{"a page", 200, `{"pageProps": {"pageContent": {"code": "FIT2115"}}}`, 0, 0},
		{"no page for this item", 200, `{"pageProps": {"pageErrors": [{"status": "404"}]}}`, 0, 0},
		{"error page with status 200", 200, `{"pageProps": {"pageErrors": [{"status": "500"}]}}`, 1, 0},
		{"rate limited", 200, `{"message": "Too Many Requests"}`, 0, 1},
		{"error page in HTML", 502, `<html></html>`, 1, 0},
		{"error page in JSON", 500, `{"error": "Internal Server Error"}`, 1, 0},
	} {
		http.DefaultClient.Transport = transport(func(*http.Request) (*http.Response, error) {
			return &http.Response{StatusCode: test.status, Body: io.NopCloser(strings.NewReader(test.body))}, nil
		})
		results := make(chan map[string]interface{}, 1)
		failures := make(chan string, 1)
		rateLimited := make(chan string, 1)

		getContent("FIT2115", "units", "build", results, failures, rateLimited)

		if len(results) != 1 || len(failures) != test.failed || len(rateLimited) != test.rateLimited {
			t.Errorf("%s: %d results, %d failures, %d rate limited", test.name, len(results), len(failures), len(rateLimited))
		}
	}
}

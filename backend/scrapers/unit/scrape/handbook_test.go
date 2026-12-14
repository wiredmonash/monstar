package scrape

import (
	"reflect"
	"testing"
)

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

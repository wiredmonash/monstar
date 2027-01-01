package scrape

import (
	"io"
	"net/http"
	"os"
	"strings"
	"testing"
)

func TestRefreshElectives(t *testing.T) {
	defer func(original http.RoundTripper) { http.DefaultClient.Transport = original }(http.DefaultClient.Transport)
	folder, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	defer os.Chdir(folder)
	if err := os.Chdir(t.TempDir()); err != nil {
		t.Fatal(err)
	}

	const last = "ATS1310\nATS2545\nFIT1047\nPSY1011\n"
	const page = "<url><loc>https://enrich.monash.edu/programs/"
	for _, test := range []struct {
		name   string
		status int
		body   string
		want   string
	}{
		{
			"a new list", 200,
			page + "fit1047-introduction-to-computing</loc></url>" + page + "ats1310-justice</loc></url>" +
				page + "1049-undergraduate-research</loc></url>" + page + "ats1310-justice</loc></url>",
			"ATS1310\nFIT1047\n",
		},
		{"refused", 403, "", last},
		{"another page with status 200", 200, "<html>Be right back</html>", last},
		{"a list with most of it missing", 200, page + "fit1047-introduction-to-computing</loc></url>", last},
	} {
		if err := os.WriteFile("electives.txt", []byte(last), 0644); err != nil {
			t.Fatal(err)
		}
		http.DefaultClient.Transport = transport(func(*http.Request) (*http.Response, error) {
			return &http.Response{StatusCode: test.status, Body: io.NopCloser(strings.NewReader(test.body))}, nil
		})

		RefreshElectives()

		if got := strings.Join(LoadElectives(), "\n") + "\n"; got != test.want {
			t.Errorf("%s: the list is %q, want %q", test.name, got, test.want)
		}
	}
}

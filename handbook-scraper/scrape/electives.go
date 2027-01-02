package scrape

import (
	"fmt"
	"log"
	"os"
	"regexp"
	"slices"
	"strings"
)

const electivesSitemap = "https://enrich.monash.edu/sitemap.xml"

var electivePage = regexp.MustCompile(`/programs/([a-z]{3}\d{4})-`)

func listedElectives(sitemap []byte) []string {
	var codes []string
	for _, page := range electivePage.FindAllSubmatch(sitemap, -1) {
		codes = append(codes, strings.ToUpper(string(page[1])))
	}
	slices.Sort(codes)
	return slices.Compact(codes)
}

func LoadElectives() []string {
	list, err := os.ReadFile("electives.txt")
	if err != nil {
		log.Fatalln("Could not read the list of electives:", err)
	}
	return strings.Fields(string(list))
}

func RefreshElectives() {
	last := LoadElectives()
	sitemap, err := get(electivesSitemap)
	listed := listedElectives(sitemap)
	if len(listed) < len(last)/2 {
		fmt.Printf("::warning::Kept the last list of %d electives, Monash's own has %d now. Error: %v\n", len(last), len(listed), err)
		return
	}

	if err := os.WriteFile("electives.txt", []byte(strings.Join(listed, "\n")+"\n"), 0644); err != nil {
		log.Fatalln("Failed to write the list of electives:", err)
	}
	fmt.Printf("Monash lists %d electives, %d the last time\n", len(listed), len(last))
}

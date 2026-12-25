// Fetches and scrapes a list of items from the Monash Handbook
// site.

package scrape

import (
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

const handbookURL = "https://handbook.monash.edu"

var (
	sitemapLoc = regexp.MustCompile(`<loc>([^<]+)</loc>`)
	// e.g. https://handbook.monash.edu/2027/units/FIT3175
	handbookItem = regexp.MustCompile(`^` + handbookURL + `/(\d{4})/(units|courses|aos)/([A-Za-z0-9_-]+)$`)
	nextData     = regexp.MustCompile(`(?s)<script id="__NEXT_DATA__" type="application/json">(.*?)</script>`)
)

func init() {
	// No request to the handbook or MonPlan may hang a worker forever.
	http.DefaultClient.Timeout = time.Minute
}

// get fetches a URL and returns its body. Any status other than 200 is an error.
func get(url string) ([]byte, error) {
	response, err := http.Get(url)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%s answered %s", url, response.Status)
	}
	return io.ReadAll(response.Body)
}

// addSitemapItems files every handbook item listed in a sitemap page under
// "year/category", e.g. "2027/units". The sitemap repeats some items, so the
// codes are kept as sets.
func addSitemapItems(page []byte, index map[string]map[string]bool) {
	for _, loc := range sitemapLoc.FindAllSubmatch(page, -1) {
		if item := handbookItem.FindStringSubmatch(string(loc[1])); item != nil {
			key := item[1] + "/" + item[2]
			if index[key] == nil {
				index[key] = make(map[string]bool)
			}
			index[key][item[3]] = true
		}
	}
}

// fetchMonashIndex fetches the Monash Index of Units, AOS, and Courses for
// every handbook year from the handbook sitemap, keyed "year/category". The
// CourseLoop search API this used to page through now answers 403.
func fetchMonashIndex() (map[string]map[string]bool, error) {
	root, err := get(handbookURL + "/sitemap.xml")
	if err != nil {
		return nil, err
	}

	index := make(map[string]map[string]bool)
	for _, page := range sitemapLoc.FindAllSubmatch(root, -1) {
		items, err := get(string(page[1]))
		if err != nil {
			return nil, err
		}
		addSitemapItems(items, index)
	}
	return index, nil
}

// currentHandbook reads the year of the "current" handbook and the site's
// Next.js build id from one unit page. The build id is part of every data URL
// and changes whenever the handbook site is redeployed.
func currentHandbook(unit string) (year string, buildID string, err error) {
	page, err := get(handbookURL + "/current/units/" + unit)
	if err != nil {
		return "", "", err
	}
	embedded := nextData.FindSubmatch(page)
	if embedded == nil {
		return "", "", fmt.Errorf("no page data in the handbook page for %s", unit)
	}

	var data struct {
		BuildID string `json:"buildId"`
		Props   struct {
			PageProps struct {
				PageContent struct {
					Year string `json:"implementation_year"`
				} `json:"pageContent"`
			} `json:"pageProps"`
		} `json:"props"`
	}
	if err := json.Unmarshal(embedded[1], &data); err != nil {
		return "", "", err
	}
	year = data.Props.PageProps.PageContent.Year
	if year == "" || data.BuildID == "" {
		return "", "", fmt.Errorf("the handbook page for %s has no year or build id", unit)
	}
	return year, data.BuildID, nil
}

// processMonashIndex processes the current Monash index into a map of lists.
func processMonashIndex() (map[string][]string, error) {
	index, err := fetchMonashIndex()
	if err != nil {
		return nil, err
	}

	var years []string
	for key := range index {
		if year, isUnits := strings.CutSuffix(key, "/units"); isUnits {
			years = append(years, year)
		}
	}
	if len(years) == 0 {
		return nil, fmt.Errorf("the handbook sitemap lists no units")
	}
	sort.Strings(years)

	// "current" is one of the two newest handbooks, so a unit listed in both
	// has a page in it, and that page says which year "current" is.
	latest, previous := years[len(years)-1], years[max(len(years)-2, 0)]
	probe := ""
	for code := range index[latest+"/units"] {
		if index[previous+"/units"][code] && (probe == "" || code < probe) {
			probe = code
		}
	}
	year, _, err := currentHandbook(probe)
	if err != nil {
		return nil, err
	}
	fmt.Printf("The current handbook is %s\n", year)

	content_splits := make(map[string][]string)
	for _, category := range []string{"units", "courses", "aos"} {
		for code := range index[year+"/"+category] {
			content_splits[category] = append(content_splits[category], code)
		}
		sort.Strings(content_splits[category])
	}
	if len(content_splits["units"]) == 0 {
		return nil, fmt.Errorf("the handbook sitemap lists no units for %s", year)
	}
	return content_splits, nil
}

// loadContentSplits reads the content_splits from a JSON file.
func loadContentSplits() (map[string][]string, error) {
	data, err := os.ReadFile("data/content_splits.json")

	if err != nil {
		return nil, err
	}

	var content_splits map[string][]string
	if err := json.Unmarshal(data, &content_splits); err != nil {
		return nil, err
	}
	return content_splits, nil

}

// saveContentSplits saves the content_splits to a JSON file.
func saveContentSplits(content_splits map[string][]string) error {
	data, err := json.Marshal(content_splits)

	if err != nil {
		return err
	}

	if err := os.WriteFile("data/content_splits.json", data, 0644); err != nil {
		return err
	}
	return nil
}

// https://handbook.monash.edu/_next/data/{buildID}/current/units/FIT3175.json?year=current&catchAll=current&catchAll=units&catchAll=FIT3175

// getContent retrieves an item from a specific category and sends the JSON response to channels.
// If the item fails to be scraped (Rate Limited typically), it will be added to a failure channel.
func getContent(item string, category string, buildID string, results chan map[string]interface{}, failures chan string, rate_limited chan string) {
	response, err := http.Get(handbookURL + "/_next/data/" + buildID + "/current/" + category + "/" + item + ".json?year=current&catchAll=current&catchAll=" + category + "&catchAll=" + item)

	if err != nil {
		results <- nil
		failures <- item
		return
	}
	defer response.Body.Close()

	// An error page can be valid JSON too
	if response.StatusCode != http.StatusOK {
		results <- nil
		failures <- item
		return
	}

	var data map[string]interface{}
	decoder := json.NewDecoder(response.Body)
	if err := decoder.Decode(&data); err != nil {
		results <- nil
		failures <- item
		return
	}

	if _, ok := data["message"]; ok {
		results <- nil
		rate_limited <- item
		return
	}

	// The handbook answers 200 for its own error pages and puts the status in
	// the body. A 404 there means the item has no page, so it is not retried.
	pageProps, _ := data["pageProps"].(map[string]interface{})
	pageErrors, _ := pageProps["pageErrors"].([]interface{})
	if pageProps["pageContent"] == nil && len(pageErrors) > 0 {
		pageError, _ := pageErrors[0].(map[string]interface{})
		if fmt.Sprint(pageError["status"]) != "404" {
			results <- nil
			failures <- item
			return
		}
	}

	results <- data
}

// loadFailedItems reads a list of failed units (due to rate limiting) from a JSON file.
func loadFailedItems(itemType string) ([]string, error) {
	data, err := os.ReadFile("data/" + itemType + "_failed.json")
	if err != nil {
		return nil, err
	}

	var itemsFailed []string
	if err := json.Unmarshal(data, &itemsFailed); err != nil {
		return nil, err
	}

	return itemsFailed, nil
}

// parallelScrapeContent performs parallel scraping of items in a category,
// stores results in JSON, and handles rate-limited items.
func parallelScrapeContent(items []string, category string, numWorkers int, buildID string) {

	var wg sync.WaitGroup
	var existingData []map[string]interface{}
	var failedList []string
	results := make(chan map[string]interface{}, len(items))
	failures := make(chan string, len(items))
	rateLimited := make(chan string, len(items))

	itemsPerWorker := len(items) / numWorkers
	for idx := 0; idx < numWorkers; idx++ {
		start := idx * itemsPerWorker
		end := min((idx+1)*itemsPerWorker, len(items))

		if idx == numWorkers-1 {
			end = len(items)
		}

		wg.Add(1)

		go func(itemsSlice []string) {
			defer wg.Done()
			for _, item := range itemsSlice {
				getContent(item, category, buildID, results, failures, rateLimited)
			}
		}(items[start:end])
	}

	go func() {
		wg.Wait()
		close(results)
		close(failures)
		close(rateLimited)

	}()
	// Attempt to write to JSON, create if it doesn't exist
	var outputFileName = "data/raw_" + category + ".json"
	var successFile *os.File

	_, err := os.Stat(outputFileName)
	if os.IsNotExist(err) {
		successFile, err = os.Create(outputFileName)
		if err != nil {
			fmt.Println("Error creating file")
			return
		}
	} else {
		successFile, err = os.OpenFile(outputFileName, os.O_RDWR|os.O_CREATE, 0644)
		if err != nil {
			fmt.Println("Error opening file")
			return
		}

		// Check if the file is empty
		fileInfo, err := successFile.Stat()
		if err != nil {
			fmt.Printf("Error getting file info: %v\n", err)
			return
		}

		if fileInfo.Size() > 0 {
			decoder := json.NewDecoder(successFile)
			if err := decoder.Decode(&existingData); err != nil {
				fmt.Printf("Error decoding JSON content (parallel Scrape): %v\n", err)
				return
			}
		} else {
			// If file is empty, initialize existingData to a default value
			existingData = make([]map[string]interface{}, 0) // Change type based on expected structure
		}

		if _, err := successFile.Seek(0, 0); err != nil {
			fmt.Printf("Error seeking the file: %v\n", err)
			return
		}
		if err := successFile.Truncate(0); err != nil {
			fmt.Printf("Error truncating the file: %v\n", err)
			return
		}
	}

	defer successFile.Close()

	// Merge results
	for data := range results {
		if data != nil {
			if data["pageProps"] != nil {
				if data["pageProps"].(map[string]interface{})["pageContent"] != nil {
					existingData = append(existingData, data["pageProps"].(map[string]interface{})["pageContent"].(map[string]interface{}))
				}
			}
		}
	}
	fmt.Printf("Done %d\n", len(existingData))

	fmt.Println("Writing Data to JSON")
	encoder := json.NewEncoder(successFile)
	encoder.Encode(existingData)
	fmt.Println("Data Written!")

	// Store units that got rate limited or errored for another attempt
	for fail := range rateLimited {
		failedList = append(failedList, fail)
	}

	failed_file, err := os.Create("data/" + category + "_failed.json")
	if err != nil {
		fmt.Println("Error Writing to File")
		return
	}
	defer failed_file.Close()

	for failed := range failures {
		failedList = append(failedList, failed)
	}
	fail_encoder := json.NewEncoder(failed_file)
	fail_encoder.Encode(failedList)

}

// Creates or Loads an existing Handbook index
func InitialiseContentSplits() map[string][]string {
	contentSplits, err := loadContentSplits()

	if err != nil {
		fmt.Println("Getting new index...")
		contentSplits, err = processMonashIndex()
		if err != nil {
			log.Fatalf("Could not get the handbook index: %v", err)
		}

		if err := saveContentSplits(contentSplits); err != nil {
			log.Fatalf("Failed to save content split: %v", err)
		}
		fmt.Println("Got new index!")
	}
	return contentSplits
}

// Scrapes the Handbook for a category of items, producing relevant json files for them.
// Can continue an existing scrape (for units) or start from scratch.
func HandbookScrape(category string, fresh bool) {

	// Get/Create index split
	contentSplits := InitialiseContentSplits()
	fmt.Printf("Scraping from handbook: %s\n", category)
	duration := 7 * time.Minute
	numWorkers := 10

	if fresh {
		// Remove the existing JSON file if a fresh scrape is requested.
		if err := os.Remove("data/raw_" + category + ".json"); err != nil && !os.IsNotExist(err) {
			fmt.Printf("Error removing existing JSON file: %v\n", err)
			return
		}
	}

	// Read the build id before every pass, in case the handbook site was
	// redeployed since the last one.
	scrape := func(items []string) {
		_, buildID, err := currentHandbook(contentSplits["units"][0])
		if err != nil {
			log.Fatalf("Could not read the handbook build id: %v", err)
		}
		parallelScrapeContent(items, category, numWorkers, buildID)
	}

	switch category {
	case "units":
		// Scrape units and retry whatever errored or got rate limited.
		unitsFailed := contentSplits["units"]
		for idx := 1; idx <= 5 && len(unitsFailed) > 0; idx++ {
			if idx > 1 {
				fmt.Printf("%d units failed. Starting the 7-minute pause...\n", len(unitsFailed))
				time.Sleep(duration)
			}
			fmt.Printf("Scraping attempt %d...\n", idx)
			scrape(unitsFailed)
			unitsFailed, _ = loadFailedItems(category)
		}
		if len(unitsFailed) > 0 {
			log.Fatalf("%d units still failed after 5 attempts", len(unitsFailed))
		}

	case "aos":
		scrape(contentSplits["aos"])
		itemsFailed, _ := loadFailedItems(category)
		fmt.Println("Starting the 7-minute pause...")
		time.Sleep(duration)
		scrape(itemsFailed)

	case "courses":

		scrape(contentSplits["courses"])
		coursesFailed, _ := loadFailedItems(category)
		fmt.Println("Starting the 7-minute pause...")
		time.Sleep(duration)
		scrape(coursesFailed)

	default:
		fmt.Println("Invalid category")
	}

}

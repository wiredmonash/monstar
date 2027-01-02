package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"handbook-scraper/format"
	"handbook-scraper/process"
	"handbook-scraper/scrape"
	"log"
	"os"
)

func main() {
	// Use functions and logic from the scrape and requisites packages

	// unify into scrape [aos, courses, units] format [units courses]
	actionFlag := flag.String("choice", "scrape", "scrape, format, process")
	contentFlag := flag.String("content", "courses", "aos, courses, units, electives")
	flag.Parse()

	if _, err := os.Stat("data"); os.IsNotExist(err) {
		os.Mkdir("data", 0755)
	}
	contentSplits := scrape.InitialiseContentSplits()
	fmt.Print("Obtained content index\n")

	switch *actionFlag {
	case "scrape":
		if *contentFlag == "electives" {
			scrape.RefreshElectives()
		} else {
			scrape.HandbookScrape(*contentFlag, true) // Make separate function to save instead of doing it at once
		}

	// Single responsibility into file -> saves to file in there
	case "format":
		fmt.Print("Formatting " + *contentFlag + "\n")
		file, err := os.Open("data/raw_" + *contentFlag + ".json")
		if err != nil {
			log.Fatalln("Could not find " + *contentFlag + ".json")
		}
		defer file.Close()
		var raw_data []map[string]interface{}
		var formatted_data map[string]interface{}
		decoder := json.NewDecoder(file)
		if err := decoder.Decode(&raw_data); err != nil {
			log.Fatalln("Error decoding JSON:", err)
		}

		switch *contentFlag {
		case "units":
			formatted_data = format.FormatUnits(raw_data)

			// The sync treats a unit that is absent from the output as gone
			// from the handbook, so a scrape with holes must not get that far.
			var missing []string
			for _, code := range contentSplits["units"] {
				if _, scraped := formatted_data[code]; !scraped {
					missing = append(missing, code)
				}
			}
			fmt.Printf("%d of %d indexed units have no handbook page: %v\n", len(missing), len(contentSplits["units"]), missing)
			if len(missing)*100 > len(contentSplits["units"]) {
				log.Fatalln("More than 1% of the indexed units are missing from the scrape")
			}
		case "aos":
			formatted_data = format.FormatAOSs(raw_data)
		case "courses":
			formatted_data = format.FormatCourses(raw_data)
		default:
			fmt.Println("How did you even get here??")
			return
		}

		data, err := json.Marshal(formatted_data)

		if err != nil {
			log.Fatalln("Error marshalling JSON:", err)
		}

		if err := os.WriteFile("data/formatted_"+*contentFlag+".json", data, 0644); err != nil {
			log.Fatalln("Failed to write to file:", err)
		}
		fmt.Println("Succesfully formatted " + *contentFlag + "\n")
	case "process":
		fmt.Print("Processing units")
		processed := process.ProcessHandbook(scrape.LoadElectives())

		// Indented, with Go's sorted keys, so a refresh shows up in git as a line diff.
		data, err := json.MarshalIndent(processed, "", "    ")

		if err != nil {
			log.Fatalln("Error marshalling JSON:", err)
		}

		if err := os.WriteFile("data/processed_units.json", data, 0644); err != nil {
			log.Fatalln("Failed to write to file:", err)
		}
		fmt.Println("Succesfully processed " + *contentFlag)

	default:
		fmt.Println("Not Recognised")
	}

}

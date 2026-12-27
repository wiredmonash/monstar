package scrape

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"sync"
	"sync/atomic"
	"time"
)

// Processes the requisites
func RequisiteScrape(unitCodeList [][]string, fileName string, year int) {
	numWorkers := 10

	var wg sync.WaitGroup
	var failed atomic.Int32
	results := make(chan map[string]interface{}, len(unitCodeList))

	for idx := 0; idx < numWorkers; idx++ {
		start := (idx * len(unitCodeList)) / numWorkers
		end := ((idx + 1) * len(unitCodeList)) / numWorkers

		wg.Add(1)
		go func(unitCodesSlice [][]string) {
			defer wg.Done()
			for _, unitCode := range unitCodesSlice {
				response, err := postRequest(unitCode, year)
				for attempt := 2; err != nil && attempt <= 3; attempt++ {
					time.Sleep(10 * time.Second)
					response, err = postRequest(unitCode, year)
				}
				if err != nil {
					fmt.Printf("Error for unit %s: %v\n", unitCode, err)
					failed.Add(1)
				} else {
					results <- response
				}
			}
		}(unitCodeList[start:end])
	}

	go func() {
		wg.Wait()
		close(results)
	}()

	var responses []map[string]interface{}

	for response := range results {
		responses = append(responses, response)
	}

	// A unit MonPlan never answered for would come out with no requisites,
	// and the next sync would wipe the ones it has.
	if failed.Load() > 0 {
		log.Fatalf("%d of %d MonPlan requests failed", failed.Load(), len(unitCodeList))
	}

	// refactor to save separately, have filter on top, have this return the responses instead
	saveResponsesToJSON(responses, fileName)
}

func postRequest(unitCodes []string, year int) (map[string]interface{}, error) {
	url := "https://mscv.apps.monash.edu"
	payload := createRequestPayload(unitCodes, year)

	requestBody, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}

	resp, err := http.Post(url, "application/json", bytes.NewBuffer(requestBody))
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("MonPlan answered %s", resp.Status)
	}

	// Read the response
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}

	var response map[string]interface{}
	if err := json.Unmarshal(body, &response); err != nil {
		return nil, err
	}

	return response, nil
}

func createRequestPayload(unitCodes []string, year int) map[string]interface{} {
	units := make([]map[string]interface{}, len(unitCodes))

	for i, unitCode := range unitCodes {
		unit := map[string]interface{}{
			"unitCode":    unitCode,
			"placeholder": false,
		}
		units[i] = unit
	}

	payload := map[string]interface{}{
		"startYear":            year,
		"advancedStanding":     []interface{}{},
		"internationalStudent": false,
		"courseInfo":           map[string]interface{}{},
		"teachingPeriods": []map[string]interface{}{
			{
				"year":         year,
				"code":         "S1-01",
				"units":        units,
				"intermission": false,
				"studyAbroad":  false,
			},
		},
	}

	return payload
}

func saveResponsesToJSON(responses []map[string]interface{}, fileName string) {
	file, err := os.Create("data/raw_" + fileName + ".json")
	if err != nil {
		fmt.Printf("Error creating JSON file: %v\n", err)
		return
	}
	defer file.Close()

	encoder := json.NewEncoder(file)
	if err := encoder.Encode(responses); err != nil {
		fmt.Printf("Error encoding JSON: %v\n", err)
	}
}

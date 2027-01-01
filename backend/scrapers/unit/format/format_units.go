package format

import (
	"encoding/json"
	"fmt"
	"html"
	"log"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

var (
	unitPattern      = regexp.MustCompile(`[A-Z]{3}[0-9]{4}`)
	inlineTag        = regexp.MustCompile(`(?i)</?(a|abbr|b|em|font|i|s|small|span|strong|sub|sup|u)(\s[^>]*)?>`)
	otherTag         = regexp.MustCompile(`</?[a-zA-Z][^>]*>`)
	lengthInBrackets = regexp.MustCompile(`(?i)[-–:;\s]*\([^)]*\b(hours?|minutes?|mins?|words?)\b[^)]*\)`)
	listItem         = regexp.MustCompile(`<li>(.*?)</li>`)
)

func pullHandbookRequisites(handbookDict map[string]interface{}) map[string]bool {
	prohibitions := make(map[string]bool)

	if manualRules, exists := handbookDict["enrolment_rules"]; exists {

		for _, rule := range manualRules.([]interface{}) {
			description := rule.(map[string]interface{})["description"]
			if strings.Contains(strings.ToUpper(description.(string)), "PROHIBITION") {

				matches := unitPattern.FindAllString(description.(string), -1)
				for _, match := range matches {
					prohibitions[match] = true
				}
			}
		}
	}

	if boxedRules, exists := handbookDict["requisites"]; exists {
		for _, ruleBox := range boxedRules.([]interface{}) {
			switch ruleType := ruleBox.(map[string]interface{})["requisite_type"].(map[string]interface{})["value"].(string); ruleType {
			case "prohibitions":
				container := ruleBox.(map[string]interface{})["container"].([]interface{})
				// Check if container is not empty before accessing [0]
				if len(container) > 0 {
					relationships := container[0].(map[string]interface{})["relationships"].([]interface{})
					for _, unitSpec := range relationships {
						unitValue := strings.Fields(unitSpec.(map[string]interface{})["academic_item"].(map[string]interface{})["value"].(string))[1]
						prohibitions[unitValue] = true
					}
				}
			}
		}
	}

	return prohibitions
}

// containerUnits lists the unit codes in a requisite container, sorted. With
// nested set it includes the containers inside it.
func containerUnits(container map[string]interface{}, nested bool) []string {
	units := make([]string, 0)
	relationships, _ := container["relationships"].([]interface{})
	for _, relationship := range relationships {
		code, _ := relationship.(map[string]interface{})["academic_item_code"].(string)
		code = strings.TrimSpace(code) // some arrive with trailing spaces or tabs
		if unitPattern.MatchString(code) {
			units = append(units, code)
		}
	}
	if nested {
		inner, _ := container["containers"].([]interface{})
		for _, container := range inner {
			units = append(units, containerUnits(container.(map[string]interface{}), true)...)
		}
	}
	sort.Strings(units)
	return units
}

// asksForOne says whether passing any one unit in the container is enough
func asksForOne(container map[string]interface{}) bool {
	parts := len(containerUnits(container, false))
	inner, _ := container["containers"].([]interface{})
	for _, container := range inner {
		container := container.(map[string]interface{})
		if len(containerUnits(container, true)) == 0 {
			continue
		}
		if !asksForOne(container) {
			return false
		}
		parts++
	}
	connector, _ := container["parent_connector"].(map[string]interface{})
	return connector["value"] == "OR" || parts < 2
}

// requisiteGroups flattens a requisite container into the groups MonPlan's
// messages produce: every group has to be met, each by NumReq of its units.
// An OR over nested containers cannot always be written that way. It is then
// loosened to "one of all the units in it", and marked as such.
func requisiteGroups(container map[string]interface{}) []map[string]interface{} {
	group := func(numReq int, units []string) []map[string]interface{} {
		if len(units) == 0 {
			return nil
		}
		return []map[string]interface{}{{"NumReq": numReq, "units": units}}
	}

	connector, _ := container["parent_connector"].(map[string]interface{})
	if connector["value"] == "OR" {
		groups := group(1, containerUnits(container, true))
		if len(groups) > 0 && !asksForOne(container) {
			groups[0]["loosened"] = true
		}
		return groups
	}

	own := containerUnits(container, false)
	groups := group(len(own), own)
	inner, _ := container["containers"].([]interface{})
	for _, container := range inner {
		groups = append(groups, requisiteGroups(container.(map[string]interface{}))...)
	}
	return groups
}

// writtenRules reads the rules the handbook gives as text, such as a minimum
// WAM. Each is plain text, with a line for each paragraph or list item.
func writtenRules(raw_unit map[string]interface{}) []string {
	written := make([]string, 0)
	rules, _ := raw_unit["enrolment_rules"].([]interface{})
	for _, rule := range rules {
		text, _ := rule.(map[string]interface{})["description"].(string)
		text = strings.ReplaceAll(text, "\n", " ")
		text = inlineTag.ReplaceAllString(text, "")
		text = html.UnescapeString(otherTag.ReplaceAllString(text, "\n"))
		var lines []string
		for _, line := range strings.Split(text, "\n") {
			// Empty paragraphs hold a non-breaking space, which Fields drops too
			if line = strings.Join(strings.Fields(line), " "); line != "" {
				lines = append(lines, line)
			}
		}
		if len(lines) > 0 {
			written = append(written, strings.Join(lines, "\n"))
		}
	}
	return written
}

// handbookRequisites reads the requisite blocks the handbook itself shows for
// a unit. MonPlan stays the first source, but it has two gaps these fill:
//   - It only confirms prohibitions between units that are both still in the
//     handbook, so one against a unit that has since gone is missing.
//   - It knows nothing about a unit that is new in next year's handbook.
func handbookRequisites(raw_unit map[string]interface{}) map[string]interface{} {
	prohibitions := make([]string, 0)
	prerequisites := make([]map[string]interface{}, 0)
	corequisites := make([]map[string]interface{}, 0)

	boxedRules, _ := raw_unit["requisites"].([]interface{})
	for _, ruleBox := range boxedRules {
		box := ruleBox.(map[string]interface{})
		ruleType, _ := box["requisite_type"].(map[string]interface{})
		containers, _ := box["container"].([]interface{})
		for _, container := range containers {
			switch container := container.(map[string]interface{}); ruleType["value"] {
			case "prohibitions":
				prohibitions = append(prohibitions, containerUnits(container, true)...)
			case "prerequisite":
				prerequisites = append(prerequisites, requisiteGroups(container)...)
			case "corequisite":
				corequisites = append(corequisites, requisiteGroups(container)...)
			}
		}
	}

	return map[string]interface{}{
		"prohibitions":  prohibitions,
		"prerequisites": prerequisites,
		"corequisites":  corequisites,
		"written":       writtenRules(raw_unit),
	}
}

func formatOffering(data interface{}) map[string]interface{} {
	offering, ok := data.(map[string]interface{})
	if !ok {
		return nil
	}

	return map[string]interface{}{
		"name":     offering["display_name"],
		"location": offering["location"].(map[string]interface{})["value"],
		"mode":     offering["attendance_mode"].(map[string]interface{})["value"],
		"period":   offering["teaching_period"].(map[string]interface{})["value"],
	}
}

func getOfferings(raw_offerings []interface{}) []map[string]interface{} {
	var offerings []map[string]interface{}

	for _, offering := range raw_offerings {

		offerings = append(offerings, formatOffering(offering))

	}

	return offerings
}

func possiblyExam(assessment map[string]interface{}) string {
	var name = assessment["assessment_name"].(string)
	var examType = assessment["assessment_type"].(map[string]interface{})["value"]

	if examType == nil {
		nameLower := strings.ToLower(name)

		if strings.Contains(nameLower, "exam") || strings.Contains(nameLower, strings.ToLower("Scheduled final assessment")) {
			return "exam"
		}

		if strings.Contains(nameLower, "lab") {
			return "lab"
		}

		if strings.Contains(nameLower, "tutorial") {
			return "tutorial"
		}

		if strings.Contains(nameLower, "applied") {
			return "applied"
		}

		return "unknown"
	}
	return examType.(string)
}

func assessmentName(assessment map[string]interface{}) string {
	own, _ := assessment["name"].(string)
	words := strings.Fields(lengthInBrackets.ReplaceAllString(own, " "))
	if len(words) > 0 {
		return strings.Join(words, " ")
	}
	assessmentType, _ := assessment["assessment_type"].(map[string]interface{})
	label, _ := assessmentType["label"].(string)
	return label
}

func assessmentWeight(assessment map[string]interface{}) interface{} {
	text, _ := assessment["weight"].(string)
	weight, err := strconv.ParseFloat(text, 64)
	if err != nil {
		return nil
	}
	return weight
}

func assessmentOfferings(assessment map[string]interface{}) []string {
	var offerings []string
	list, _ := assessment["offerings_formatted"].(string)
	for _, item := range listItem.FindAllStringSubmatch(list, -1) {
		offerings = append(offerings, item[1])
	}
	return offerings
}

func formatAssessment(raw_assessment interface{}) map[string]interface{} {
	var assessment, ok = raw_assessment.(map[string]interface{})

	if !ok {
		return nil
	}

	hurdle, _ := assessment["hurdle_type"].(map[string]interface{})

	return map[string]interface{}{
		"name":      assessmentName(assessment),
		"type":      possiblyExam(assessment),
		"weight":    assessmentWeight(assessment),
		"hurdle":    hurdle["value"],
		"offerings": assessmentOfferings(assessment),
	}
}

func assessmentNumber(raw_assessment interface{}) int {
	assessment, _ := raw_assessment.(map[string]interface{})
	text, _ := assessment["number"].(string)
	number, _ := strconv.Atoi(text)
	return number
}

func getAssessments(raw_assessments []interface{}) []map[string]interface{} {
	var assessments []map[string]interface{}

	sort.SliceStable(raw_assessments, func(i, j int) bool {
		return assessmentNumber(raw_assessments[i]) < assessmentNumber(raw_assessments[j])
	})

	for _, assessment := range raw_assessments {
		assessments = append(assessments, formatAssessment(assessment))
	}

	return assessments
}

// ExtractSCABand safely retrieves the SCA band value
func ExtractSCABand(rawUnit map[string]interface{}) int {
	// Check if "highest_sca_band" exists
	highestSCA, exists := rawUnit["highest_sca_band"]
	if !exists {
		return 0
	}

	// Case 1: highest_sca_band is a map and contains "value"
	if bandMap, ok := highestSCA.(map[string]interface{}); ok {
		if val, exists := bandMap["value"]; exists {
			if strVal, ok := val.(string); ok {
				return extractLastDigit(strVal)
			}
		}
	}

	// Case 2: highest_sca_band is directly a string
	if str, ok := highestSCA.(string); ok {
		return extractLastDigit(str)
	}

	// Return 0 if no valid band found
	return 0
}

// extractLastDigit extracts the integer value from the last character of a string
func extractLastDigit(s string) int {
	if len(s) == 0 {
		return 0
	}
	lastChar := s[len(s)-1:]
	if num, err := strconv.Atoi(lastChar); err == nil {
		return num
	}
	return 0
}

func FormatUnit(raw_unit map[string]interface{}) map[string]interface{} {
	return map[string]interface{}{
		"title":         raw_unit["title"],
		"code":          raw_unit["code"],
		"credit_points": raw_unit["credit_points"],
		"level": func() int {
			if code, ok := raw_unit["code"].(string); ok && len(code) >= 4 {
				if num, err := strconv.Atoi(string(code[3])); err == nil {
					return num
				}
			}
			return 0
		}(),
		"sca_band":     ExtractSCABand(raw_unit),
		"academic_org": raw_unit["academic_org"].(map[string]interface{})["value"],
		"school":       raw_unit["school"].(map[string]interface{})["value"],
		"offerings":    getOfferings(raw_unit["unit_offering"].([]interface{})),
		"assessments":  getAssessments((raw_unit["assessments"].([]interface{}))),
		// Merged into the requisites by the process step
		"handbook_requisites": handbookRequisites(raw_unit),
	}
	// Add in enrolment rules and requisites here
}

// raw_unit["level"].(map[string]interface{})["value"],
// Generates two artefacts, one is IO'd
// Returns: (formatted_unit_data, detected_year)
func FormatUnits(raw_units []map[string]interface{}) (map[string]interface{}, string) {

	var formatted_unit_data = make(map[string]interface{})
	var prohibition_candidates [][]string

	// Extract implementation year from first unit with the field
	var detectedYear string
	for _, unit := range raw_units {
		if implYear, ok := unit["implementation_year"].(string); ok && implYear != "" {
			detectedYear = implYear
			fmt.Printf("Detected implementation year: %s\n", detectedYear)
			break
		}
	}
	// Every unit is stamped with this year, so there is no safe fallback.
	handbookYear, err := strconv.Atoi(detectedYear)
	if err != nil {
		log.Fatalln("No unit in the scrape says which handbook year it is from")
	}

	for _, unit := range raw_units {
		code, ok := unit["code"].(string)
		if !ok {
			continue
		}
		formatted_unit := FormatUnit(unit)
		formatted_unit["handbook_year"] = handbookYear
		formatted_unit_data[code] = formatted_unit

	}

	for _, unit := range raw_units {
		code, ok := unit["code"].(string)
		if !ok {
			continue
		}
		prelim_candidate := pullHandbookRequisites(unit)
		var prohibition_candidate = make([]string, 0)
		prohibition_candidate = append(prohibition_candidate, code)

		// Get only existing units
		for candidate := range prelim_candidate {
			if _, ok := formatted_unit_data[candidate]; ok {
				prohibition_candidate = append(prohibition_candidate, candidate)
			}
		}
		if len(prohibition_candidate) > 1 {
			prohibition_candidates = append(prohibition_candidates, prohibition_candidate)
		}
	}

	data, err := json.Marshal(prohibition_candidates)

	if err != nil {
		fmt.Println("Encountered an error with prohibition JSON marshalling:", err)
	}
	if err := os.WriteFile("data/prohibition_candidates.json", data, 0644); err != nil {
		fmt.Println("Encountered an error writing:", err)
	}

	return formatted_unit_data, detectedYear

}

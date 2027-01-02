package format

import (
	"fmt"
	"html"
	"log"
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
	htmlTag          = regexp.MustCompile(`<[^>]+>`)
)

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

func requisiteRule(container map[string]interface{}) string {
	parts := containerUnits(container, false)
	inner, _ := container["containers"].([]interface{})
	for _, container := range inner {
		if rule := requisiteRule(container.(map[string]interface{})); rule != "" {
			parts = append(parts, rule)
		}
	}

	word, other := " and ", " or "
	connector, _ := container["parent_connector"].(map[string]interface{})
	if connector["value"] == "OR" {
		word, other = other, word
	}
	for i, part := range parts {
		if len(parts) > 1 && strings.Contains(part, other) {
			parts[i] = "(" + part + ")"
		}
	}
	return strings.Join(parts, word)
}

// requisiteGroups flattens a requisite container into groups: every group has
// to be met, each by NumReq of its units. An OR over nested containers cannot
// always be written that way. It is then loosened to "one of all the units in
// it", marked as such, and keeps the whole rule as text.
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
		if rule := requisiteRule(container); strings.Contains(rule, " and ") {
			groups[0]["loosened"] = true
			groups[0]["rule"] = rule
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

// handbookRequisites reads the requisite blocks the handbook shows for a unit.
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

func enrolmentRules(raw_unit map[string]interface{}) string {
	var rules []string
	list, _ := raw_unit["enrolment_rules"].([]interface{})
	for _, item := range list {
		rule, _ := item.(map[string]interface{})
		description, _ := rule["description"].(string)
		text := html.UnescapeString(htmlTag.ReplaceAllString(description, " "))
		rules = append(rules, strings.Join(strings.Fields(text), " "))
	}
	return strings.Join(rules, "\n")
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

func getClasses(raw_unit map[string]interface{}) []map[string]interface{} {
	var classes []map[string]interface{}
	offeringLists := make(map[string]bool)
	groups, _ := raw_unit["learning_activities_grouped"].([]interface{})
	for _, group := range groups {
		group := group.(map[string]interface{})
		if group["activity_type"] == "Assessments" {
			continue
		}
		total := 0.0
		activities, _ := group["activities"].([]interface{})
		for _, activity := range activities {
			activity := activity.(map[string]interface{})
			duration, _ := activity["duration_display"].(string)
			hours, err := strconv.ParseFloat(strings.TrimSuffix(duration, " hours"), 64)
			list, _ := activity["offerings_formatted_teaching_activities"].(string)
			offeringLists[list] = true
			if err != nil || len(offeringLists) > 1 {
				return nil
			}
			total += hours
		}
		classes = append(classes, map[string]interface{}{"type": group["activity_type"], "hours": total})
	}

	offerings, _ := raw_unit["unit_offering"].([]interface{})
	for list := range offeringLists {
		if !strings.Contains(list, "Applies to all offerings") && len(listItem.FindAllString(list, -1)) < len(offerings) {
			return nil
		}
	}
	return classes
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
		"enrolment_rules":     enrolmentRules(raw_unit),
	}
	// Add in enrolment rules and requisites here
}

func firstYear(raw_unit map[string]interface{}) int {
	first := 0
	years, _ := raw_unit["yearSwitcher"].([]interface{})
	for _, item := range years {
		option, _ := item.(map[string]interface{})
		text, _ := option["value"].(string)
		if year, err := strconv.Atoi(text); err == nil && (first == 0 || year < first) {
			first = year
		}
	}
	return first
}

// raw_unit["level"].(map[string]interface{})["value"],
func FormatUnits(raw_units []map[string]interface{}) map[string]interface{} {

	var formatted_unit_data = make(map[string]interface{})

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
		if firstYear(unit) == handbookYear {
			formatted_unit["new_code"] = true
		}
		if classes := getClasses(unit); classes != nil {
			formatted_unit["classes"] = classes
		}
		formatted_unit_data[code] = formatted_unit

	}

	return formatted_unit_data

}

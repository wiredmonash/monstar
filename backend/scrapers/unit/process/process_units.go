// This package combines the MonPlan requisite data and the Handbook data.

package process

import (
	"encoding/json"
	"log"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

var (
	unitPattern = regexp.MustCompile(`[A-Z]{3}[0-9]{4}`)
	numPattern  = regexp.MustCompile(`[0-9]{1,3}`)
	// What is left of "Prohibitions: FIT1008 and FIT1054" without its codes
	prohibitionOnly = regexp.MustCompile(`(?i)^\W*prohibit(ion|ions|ed)(\W|\b(and|or|units?)\b)*$`)
)

// The most characters of written rules kept for a unit. The handbook has the rest.
const maxWritten = 2000

type References struct {
	TeachingPeriodCode         string `json:"teachingPeriodCode"`
	TeachingPeriodStartingYear int    `json:"teachingPeriodStartingYear"`
	UnitCode                   string `json:"unitCode"`
}

type EnrolmentError struct {
	Description string       `json:"description"`
	Level       string       `json:"level"`
	References  []References `json:"references"`
	Title       string       `json:"title"`
	Type        string       `json:"type"`
}

type Rule struct {
	CourseErrors []EnrolmentError `json:"courseErrors"`
}

type RawRequisite struct {
	Title       string `json:"title"`
	Description string `json:"description"`
}

type RefinedRequisite struct {
	Permission    bool                     `json:"permission"`
	Prohibitions  []string                 `json:"prohibitions"`
	Corequisites  []map[string]interface{} `json:"corequisites"`
	Prerequisites []map[string]interface{} `json:"prerequisites"`
	CPRequired    int                      `json:"cp_required"`
	// Rules the fields above cannot hold, as text
	Written []string `json:"written,omitempty"`
}

func getNumberFromMsg(msg string) int {
	numStr := numPattern.FindString(msg)
	if numStr != "" {
		num, _ := strconv.Atoi(numStr)
		return num
	}
	return 0
}

func getNamedUnits(msg string) []string {
	return unitPattern.FindAllString(msg, -1)
}

func rulesToRequisites(rules Rule) map[string][]RawRequisite {
	unitRequisites := make(map[string][]RawRequisite)

	for _, rule := range rules.CourseErrors {
		unitCode := rule.References[0].UnitCode
		if _, exists := unitRequisites[unitCode]; !exists {
			unitRequisites[unitCode] = make([]RawRequisite, 0)
		}

		if rule.Title != "Duplicate unit" {
			unitRequisites[unitCode] = append(unitRequisites[unitCode], RawRequisite{
				Title:       rule.Title,
				Description: rule.Description,
			})
		}
	}

	return unitRequisites
}

// trimSpaces also drops what is blank, as in a message that names no unit
func trimSpaces(units []string) []string {
	trimmedUnits := make([]string, 0, len(units))
	for _, unit := range units {
		if unit = strings.TrimSpace(unit); unit != "" {
			trimmedUnits = append(trimmedUnits, unit)
		}
	}
	return trimmedUnits
}

// addGroup appends a requisite group to one of the lists in requisites. A
// message that names no unit is kept as text instead.
func (requisites *RefinedRequisite) addGroup(groups *[]map[string]interface{}, numReq int, units []string, message RawRequisite) {
	if len(units) == 0 {
		requisites.keepMessage(message)
		return
	}
	*groups = append(*groups, map[string]interface{}{"NumReq": numReq, "units": units})
}

func (requisites *RefinedRequisite) keepMessage(message RawRequisite) {
	requisites.Written = append(requisites.Written, strings.Trim(message.Title+": "+message.Description, ": "))
}

func refineRequisites(requsiteResults map[string][]RawRequisite) map[string]*RefinedRequisite {
	parsedRequisites := make(map[string]*RefinedRequisite)
	// Internal Note: This does not cover every unit, and nil's them by default, to fix
	for unit, unitRules := range requsiteResults {
		parsedRequisites[unit] = &RefinedRequisite{
			Permission:    false,
			Prohibitions:  make([]string, 0),
			Corequisites:  make([]map[string]interface{}, 0),
			Prerequisites: make([]map[string]interface{}, 0),
			CPRequired:    0,
		}

		for _, unitRule := range unitRules {
			switch unitRule.Title {
			case "Prohibited unit":
				parsedRequisites[unit].Prohibitions = append(
					parsedRequisites[unit].Prohibitions,
					getNamedUnits(unitRule.Description)...,
				)

			case "Have not enrolled in a unit", "Have not completed enough units":
				parsedRequisites[unit].addGroup(
					&parsedRequisites[unit].Prerequisites,
					1,
					getNamedUnits(unitRule.Description),
					unitRule,
				)

			case "Have not passed enough units", "Missing corequisites":
				splits := strings.Split(unitRule.Description, ":")
				numberRequiredMsg, unitsMsg := splits[0], splits[1]

				if strings.Contains(unitRule.Title, "Have not passed enough units") {
					parsedRequisites[unit].addGroup(
						&parsedRequisites[unit].Prerequisites,
						getNumberFromMsg(numberRequiredMsg),
						trimSpaces(strings.Split(strings.ReplaceAll(unitsMsg, " or", ","), ", ")), // Need to strip here
						unitRule,
					)
				} else {
					parsedRequisites[unit].addGroup(
						&parsedRequisites[unit].Corequisites,
						getNumberFromMsg(numberRequiredMsg),
						trimSpaces(strings.Split(strings.ReplaceAll(unitsMsg, " or", ","), ", ")),
						unitRule,
					)
				}

			case "Not enough passed credit points", "Not enough enrolled credit points":
				parsedRequisites[unit].CPRequired = getNumberFromMsg(unitRule.Description)

			case "Permission is required for this unit":
				parsedRequisites[unit].Permission = true

			default:
				parsedRequisites[unit].keepMessage(unitRule)
			}
		}

	}

	return parsedRequisites
}

func ProcessRequisites() map[string]*RefinedRequisite {
	var requisite_rules []Rule
	var prohibition_rules []Rule

	file1, err := os.ReadFile("data/raw_prerequisites.json")
	if err != nil {
		log.Fatal(err)
	}
	if err := json.Unmarshal(file1, &requisite_rules); err != nil {
		log.Fatal(err)
	}

	file2, err := os.ReadFile("data/raw_prohibitions.json")
	if err != nil {
		log.Fatal(err)
	}
	if err := json.Unmarshal(file2, &prohibition_rules); err != nil {
		log.Fatal(err)
	} // this appears so much...

	var rules = Rule{}

	for _, rule := range requisite_rules {
		rules.CourseErrors = append(rules.CourseErrors, rule.CourseErrors...)
	}

	for _, rule := range prohibition_rules { // have to filter here
		for _, message := range rule.CourseErrors {
			if message.Title == "Prohibited unit" {
				rules.CourseErrors = append(rules.CourseErrors, message)
			}
		}

	}

	rawRequisites := rulesToRequisites(rules)
	return refineRequisites(rawRequisites)

}

// keepWritten returns the written rules that say more than the prohibitions
// already do, cut off after maxWritten characters. A rule is dropped as a whole
// or not at all, as its lines can depend on each other.
func keepWritten(rules []string, prohibited map[string]bool) []string {
	var kept []string
	left := maxWritten
	for _, rule := range rules {
		codes := getNamedUnits(rule)
		known := len(codes) > 0 && prohibitionOnly.MatchString(unitPattern.ReplaceAllString(rule, ""))
		for _, code := range codes {
			known = known && prohibited[code]
		}
		if known {
			continue
		}

		text := []rune(rule)
		if len(text) > left {
			return append(kept, strings.TrimSpace(string(text[:left]))+"…")
		}
		left -= len(text)
		kept = append(kept, rule)
	}
	return kept
}

// requisiteGroups reads requisite groups back from formatted_units.json
func requisiteGroups(formatted interface{}) []map[string]interface{} {
	groups := make([]map[string]interface{}, 0)
	list, _ := formatted.([]interface{})
	for _, group := range list {
		groups = append(groups, group.(map[string]interface{}))
	}
	return groups
}

// mergeRequisites combines what MonPlan reports for a unit (nil if nothing)
// with the requisite blocks from its handbook page.
func mergeRequisites(unitCode string, requisites *RefinedRequisite, handbook map[string]interface{}) *RefinedRequisite {
	// MonPlan reports nothing for a unit without requisites
	if requisites == nil {
		requisites = &RefinedRequisite{
			Corequisites:  make([]map[string]interface{}, 0),
			Prerequisites: make([]map[string]interface{}, 0),
		}
	}

	// Prohibitions are the ones MonPlan confirmed plus the handbook's own
	// blocks. MonPlan repeats them per request, so dedupe and sort.
	prohibited := make(map[string]bool)
	for _, code := range requisites.Prohibitions {
		prohibited[code] = true
	}
	handbookProhibitions, _ := handbook["prohibitions"].([]interface{})
	for _, code := range handbookProhibitions {
		prohibited[code.(string)] = true
	}
	delete(prohibited, unitCode)

	requisites.Prohibitions = make([]string, 0, len(prohibited))
	for code := range prohibited {
		requisites.Prohibitions = append(requisites.Prohibitions, code)
	}
	sort.Strings(requisites.Prohibitions)

	// The handbook's written rules come first, then what MonPlan added
	written := make([]string, 0)
	handbookWritten, _ := handbook["written"].([]interface{})
	for _, rule := range handbookWritten {
		written = append(written, rule.(string))
	}
	requisites.Written = keepWritten(append(written, requisites.Written...), prohibited)

	// The handbook's own blocks stand in where MonPlan has nothing, which
	// is the case for a unit that is new in next year's handbook
	if len(requisites.Prerequisites) == 0 {
		requisites.Prerequisites = requisiteGroups(handbook["prerequisites"])
	}
	if len(requisites.Corequisites) == 0 {
		requisites.Corequisites = requisiteGroups(handbook["corequisites"])
	}
	return requisites
}

func ProcessHandbook() map[string]interface{} {

	processesdRequisites := ProcessRequisites()

	var processedHandbook map[string]interface{}

	file, err := os.ReadFile("data/formatted_units.json") // Separate loading
	if err != nil {
		log.Fatal(err)
	}

	if err := json.Unmarshal(file, &processedHandbook); err != nil {
		log.Fatal(err)
	}

	for unitCode := range processedHandbook {
		unit := processedHandbook[unitCode].(map[string]interface{})

		handbook, _ := unit["handbook_requisites"].(map[string]interface{})
		delete(unit, "handbook_requisites")

		unit["requisites"] = mergeRequisites(unitCode, processesdRequisites[unitCode], handbook)

		// Only what MonSTAR stores goes into the output. The assessments stay
		// in formatted_units.json.
		delete(unit, "assessments")
	}

	return processedHandbook

}

package process

import (
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

const (
	openElective  = "open"
	askFirst      = "ask"
	safetyUnit    = "OHS1000"
	checkHandbook = "Check the handbook"
	unitCodes     = `(?:[A-Z]{3}\d{4}|units?|prohibition|and|or|the|one|of|following|recommended|[,/.:;\s])+`
	betweenUnits  = `(?:units?|and|or|the|one|of|following|[,/:;\s])*`
)

var (
	closedFaculties = []string{"Education", "Law", "Pharmacy"}

	sentenceEnd = regexp.MustCompile(`(?i)\n|\.\s+|\s*\b(?:prohibitions?|pre-?requisites?|co-?requisites?)\s*:\s*|\s*\bto be successful in this unit,?\s*`)

	needsUnit = regexp.MustCompile(`(?i)\b(?:pre|co)-?requisites?` + betweenUnits + `(?:[A-Z]{3}\d{4}` + betweenUnits + `)+(?:[.\n]|$|prohibition|pre-?req|co-?req)`)

	creditRule = wholeSentence(`(?:(?:you|students) )?(?:must have (?:completed|passed) )?(?:at least |a minimum of )?(\d+|twelve|eighteen) credit points(?: from any faculty)?(?: units)?(?: (?:of|at) (?:any )?(?:(level (?:1|one)|first[- ]year)|(level (?:2|two)|second[- ]year))?(?: level)? ?(arts )?(?:units|study|prior study|a degree course)?)?(?: in any discipline)?(?: to undertake this unit)?`)

	shortWords = []struct {
		rule  *regexp.Regexp
		words string
	}{
		{wholeSentence(unitCodes), ""},
		{wholeSentence(`(?:in addition,? )?students (?:enrolled in|taking) this unit are (?:prohibited|excluded) from taking ` + unitCodes), ""},
		{wholeSentence(`no formal background .* is required|you may have satisfied this by .*|you should self-assess .*|please .*`), ""},
		{wholeSentence(`(?:you )?must be enrolled in an? undergraduate (?:degree|course)`), ""},
		{wholeSentence(`background knowledge and application of maths is req\w* at the equivalent of vce year (1[12])(?: level)?`), "Year $1 maths"},
		{wholeSentence(`background knowledge and application of maths is req\w* at the equivalent of vce year (1[12]) higher(?: level)?`), "Higher Year $1 maths"},
		{wholeSentence(`if you are enrolled in course ([a-z]\d{4}),? you cannot undertake this unit`), "Not for course $1"},
		{wholeSentence(`(?:students|you) are not permitted to take classes that are below (?:your|their) language proficiency level`), "Beginners only"},
		{wholeSentence(`students enrolled in arts courses are prohibited from taking this unit`), "Not for Arts students"},
		{wholeSentence(`(?:students |you )?must be enrolled in an eligible degree`), "Only some degrees"},
		{wholeSentence(`you must be enrolled in (?:the bachelor|a bachelor|a faculty) .*`), "Only some courses"},
	}
)

func wholeSentence(pattern string) *regexp.Regexp {
	return regexp.MustCompile(`(?i)^(?:` + pattern + `)$`)
}

func afterUnits(creditPoints int, kind string) string {
	switch {
	case creditPoints%6 != 0:
		return fmt.Sprintf("After %d %scredit points", creditPoints, kind)
	case creditPoints == 6:
		return "After 1 " + kind + "unit"
	default:
		return fmt.Sprintf("After %d %sunits", creditPoints/6, kind)
	}
}

func inShortWords(sentence string) string {
	if credit := creditRule.FindStringSubmatch(sentence); credit != nil {
		creditPoints, err := strconv.Atoi(credit[1])
		if err != nil {
			creditPoints = map[string]int{"twelve": 12, "eighteen": 18}[strings.ToLower(credit[1])]
		}
		kind := ""
		if credit[2] != "" {
			kind = "level 1 "
		}
		if credit[3] != "" {
			kind = "level 2 "
		}
		if credit[4] != "" {
			kind += "Arts "
		}
		return afterUnits(creditPoints, kind)
	}
	for _, short := range shortWords {
		if short.rule.MatchString(sentence) {
			return short.rule.ReplaceAllString(sentence, short.words)
		}
	}
	return checkHandbook
}

func conditionsIn(rules string) []string {
	conditions := []string{}
	for _, sentence := range sentenceEnd.Split(rules, -1) {
		if sentence = strings.Trim(sentence, " ."); sentence == "" {
			continue
		}
		if words := inShortWords(sentence); words != "" && !slices.Contains(conditions, words) {
			conditions = append(conditions, words)
		}
	}
	if at := slices.Index(conditions, checkHandbook); at >= 0 {
		conditions = append(slices.Delete(conditions, at, at+1), checkHandbook)
	}
	return conditions
}

func conditionsFor(requisites *RefinedRequisite, rules string) []string {
	conditions := conditionsIn(rules)
	if creditPoints := requisites.CPRequired; creditPoints > 0 {
		sameNumber := fmt.Sprintf("After %d ", creditPoints/6)
		if !slices.ContainsFunc(conditions, func(words string) bool { return strings.HasPrefix(words, sameNumber) }) {
			conditions = slices.DeleteFunc(conditions, func(words string) bool { return strings.HasPrefix(words, "After ") })
			conditions = slices.Insert(conditions, 0, afterUnits(creditPoints, ""))
		}
	}
	if requisites.Permission {
		conditions = slices.Insert(conditions, 0, "Ask the faculty first")
	}
	return conditions
}

func electiveOf(unit map[string]interface{}, requisites *RefinedRequisite, rules string, listed bool) (string, []string) {
	level, _ := unit["level"].(float64)
	if level < 1 || level > 3 || len(requisites.Prerequisites) > 0 || needsUnit.MatchString(rules) {
		return "", nil
	}
	conditions := conditionsFor(requisites, rules)
	for _, group := range requisites.Corequisites {
		if fmt.Sprint(group["units"]) != "["+safetyUnit+"]" {
			return "", nil
		}
		conditions = slices.Insert(conditions, 0, "Also "+safetyUnit)
	}
	if listed {
		return openElective, conditions
	}

	school, _ := unit["school"].(string)
	closed := slices.ContainsFunc(closedFaculties, func(faculty string) bool { return strings.Contains(school, faculty) })
	if len(conditions) > 0 || closed || unit["assessments"] == nil {
		return "", nil
	}
	return askFirst, conditions
}

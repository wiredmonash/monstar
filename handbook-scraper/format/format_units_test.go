package format

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"
)

func TestHandbookRequisites(t *testing.T) {
	// The shapes the handbook uses, cut down to the fields that are read
	var unit map[string]interface{}
	json.Unmarshal([]byte(`{"requisites": [
		{"requisite_type": {"value": "prohibitions"}, "container": [{
			"parent_connector": {"value": "OR"},
			"relationships": [{"academic_item_code": "FIT1008\t\t"}, {"academic_item_code": "C2001"}],
			"containers": [{"relationships": [{"academic_item_code": "FIT1054"}]}]}]},
		{"requisite_type": {"value": "prerequisite"}, "container": [{
			"parent_connector": {"value": "AND"},
			"relationships": [{"academic_item_code": "MAT1830"}, {"academic_item_code": "FIT1045"}],
			"containers": [
				{"parent_connector": {"value": "OR"}, "relationships": [{"academic_item_code": "FIT2085"}, {"academic_item_code": "FIT1008"}]},
				{"parent_connector": {"value": "OR"}, "relationships": [{"academic_item_code": "ENG1013"}],
					"containers": [{"parent_connector": {"value": "AND"}, "relationships": [{"academic_item_code": "ENG1014"}, {"academic_item_code": "ENG1005"}]}]}]}]},
		{"requisite_type": {"value": "corequisite"}, "container": [{
			"parent_connector": {"value": "AND"}, "relationships": [{"academic_item_code": "FIT2099 "}]}]}
	]}`), &unit)

	group := func(numReq int, units ...string) map[string]interface{} {
		return map[string]interface{}{"NumReq": numReq, "units": units}
	}
	loosened := group(1, "ENG1005", "ENG1013", "ENG1014")
	loosened["rule"] = "ENG1013 or (ENG1005 and ENG1014)"
	want := map[string]interface{}{
		// Course codes are not units, nested containers count, and stray spaces go
		"prohibitions": []string{"FIT1008", "FIT1054"},
		"prerequisites": []map[string]interface{}{
			group(2, "FIT1045", "MAT1830"), // all of the AND's own units
			group(1, "FIT1008", "FIT2085"), // one of a nested OR
			// An OR over a nested AND is loosened to one of all its units
			loosened,
		},
		"corequisites": []map[string]interface{}{group(1, "FIT2099")},
	}

	if got := handbookRequisites(unit); !reflect.DeepEqual(got, want) {
		t.Errorf("handbookRequisites() = %v, want %v", got, want)
	}
}

func TestRequisiteRule(t *testing.T) {
	unit := func(code string) string { return `{"academic_item_code": "` + code + `"}` }
	container := func(connector, units, inner string) string {
		return `{"parent_connector": {"value": "` + connector + `"}, "relationships": [` + units + `], "containers": [` + inner + `]}`
	}
	const a, b, c, d = "AAA1001", "AAA1002", "AAA1003", "AAA1004"

	for want, raw := range map[string]string{
		"AAA1001 or AAA1002 or AAA1003":    container("OR", unit(a), container("OR", unit(b)+","+unit(c), "")),
		"AAA1001 or (AAA1002 and AAA1003)": container("OR", unit(a), container("AND", unit(b)+","+unit(c), "")+","+container("AND", "", "")),
		"(AAA1001 or AAA1002) and AAA1003": container("OR", "", container("AND", "", container("OR", unit(a)+","+unit(b), "")+","+container("OR", unit(c), ""))),
		"AAA1001 or (AAA1002 and (AAA1003 or AAA1004))": container("OR", unit(a),
			container("AND", unit(b), container("OR", unit(c)+","+unit(d), ""))),
	} {
		var parsed map[string]interface{}
		if err := json.Unmarshal([]byte(raw), &parsed); err != nil {
			t.Fatal(err)
		}
		if got := requisiteRule(parsed); got != want {
			t.Errorf("requisiteRule() = %q, want %q", got, want)
		}
	}
}

func TestGetClasses(t *testing.T) {
	const everywhere, clayton = "<ul><li>Applies to all offerings</li></ul>", "<ul><li>First semester, Clayton</li></ul>"
	group := func(name string, activities ...string) string {
		return `{"activity_type": "` + name + `", "activities": [` + strings.Join(activities, ",") + `]}`
	}
	activity := func(duration, where string) string {
		return `{"duration_display": "` + duration + `", "offerings_formatted_teaching_activities": "` + where + `"}`
	}
	class := func(name string, hours float64) map[string]interface{} {
		return map[string]interface{}{"type": name, "hours": hours}
	}

	for name, test := range map[string]struct {
		offerings int
		groups    []string
		want      []map[string]interface{}
	}{
		"adds up a type and leaves assessments out": {2, []string{
			group("Assessments", activity("3 hours", everywhere)),
			group("Lectures", activity("12 hours", everywhere), activity("7.5 hours", everywhere)),
			group("Tutorials", activity("1 hours", everywhere)),
		}, []map[string]interface{}{class("Lectures", 19.5), class("Tutorials", 1)}},
		"takes a list with every offering": {1, []string{group("Workshops", activity("24 hours", clayton))},
			[]map[string]interface{}{class("Workshops", 24)}},
		"skips a list without every offering": {2, []string{group("Workshops", activity("24 hours", clayton))}, nil},
		"skips classes for different offerings": {0, []string{
			group("Workshops", activity("24 hours", ""), activity("12 hours", clayton)),
		}, nil},
		"skips classes without hours": {1, []string{group("Workshops", activity("", everywhere))}, nil},
		"has none":                    {1, nil, nil},
	} {
		var unit map[string]interface{}
		raw := `{"unit_offering": [` + strings.TrimSuffix(strings.Repeat("{},", test.offerings), ",") +
			`], "learning_activities_grouped": [` + strings.Join(test.groups, ",") + `]}`
		if err := json.Unmarshal([]byte(raw), &unit); err != nil {
			t.Fatal(err)
		}
		if got := getClasses(unit); !reflect.DeepEqual(got, test.want) {
			t.Errorf("%s: getClasses() = %v, want %v", name, got, test.want)
		}
	}
}

func TestGetAssessments(t *testing.T) {
	var raw []interface{}
	if err := json.Unmarshal([]byte(`[
		{
			"number": "10", "assessment_name": "10 - Examination", "weight": "55",
			"name": " Scheduled final  assessment – (3 hours and 10 minutes) ",
			"assessment_type": {"value": "examination", "label": "Examination"},
			"hurdle_type": {"value": "threshold"}, "offerings_formatted": ""
		},
		{
			"number": "2", "assessment_name": "2 - Written", "weight": "12.5", "name": "",
			"assessment_type": {"value": "written", "label": "Written"}, "hurdle_type": {"value": null},
			"offerings_formatted": "<ul><li>First semester, Clayton</li><li>Second semester, Malaysia</li></ul>"
		},
		{
			"number": "3", "assessment_name": "3", "weight": "", "name": "Oral (group)",
			"assessment_type": {"value": null, "label": null}, "hurdle_type": {"value": null}
		}
	]`), &raw); err != nil {
		t.Fatal(err)
	}

	want := []map[string]interface{}{
		{
			"name": "Written", "type": "written", "weight": 12.5, "hurdle": nil,
			"offerings": []string{"First semester, Clayton", "Second semester, Malaysia"},
		},
		{"name": "Oral (group)", "type": "unknown", "weight": nil, "hurdle": nil, "offerings": []string(nil)},
		{
			"name": "Scheduled final assessment", "type": "examination", "weight": 55.0, "hurdle": "threshold",
			"offerings": []string(nil),
		},
	}

	if got := getAssessments(raw); !reflect.DeepEqual(got, want) {
		t.Errorf("getAssessments() = %v, want %v", got, want)
	}
}

func TestEnrolmentRules(t *testing.T) {
	var unit map[string]interface{}
	if err := json.Unmarshal([]byte(`{"enrolment_rules": [
		{"description": "<p>Students must be enrolled in an&nbsp;<a href=\"x\">eligible</a> degree.</p>\n<p>6 credit points &amp; more</p>"},
		{"description": "PROHIBITION: FIT1008"}
	]}`), &unit); err != nil {
		t.Fatal(err)
	}

	want := "Students must be enrolled in an eligible degree. 6 credit points & more\nPROHIBITION: FIT1008"
	if got := enrolmentRules(unit); got != want {
		t.Errorf("enrolmentRules() = %q, want %q", got, want)
	}
}

func TestFormatUnitsMarksNewCodes(t *testing.T) {
	var raw []map[string]interface{}
	if err := json.Unmarshal([]byte(`[
		{"code": "LAW4575", "yearSwitcher": [{"value": "2028"}]},
		{"code": "FIT3175", "yearSwitcher": [{"value": "2028"}, {"value": "2021"}]},
		{"code": "FIT3176"}
	]`), &raw); err != nil {
		t.Fatal(err)
	}
	for _, unit := range raw {
		unit["implementation_year"] = "2028"
		unit["academic_org"] = map[string]interface{}{}
		unit["school"] = map[string]interface{}{}
		unit["unit_offering"] = []interface{}{}
		unit["assessments"] = []interface{}{}
	}

	formatted := FormatUnits(raw)

	for code, want := range map[string]interface{}{"LAW4575": true, "FIT3175": nil, "FIT3176": nil} {
		if got := formatted[code].(map[string]interface{})["new_code"]; got != want {
			t.Errorf("%s: new_code = %v, want %v", code, got, want)
		}
	}
}

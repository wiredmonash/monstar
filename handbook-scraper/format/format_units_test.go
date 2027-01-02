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
	loosened["loosened"] = true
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
		"written":      []string{},
	}

	if got := handbookRequisites(unit); !reflect.DeepEqual(got, want) {
		t.Errorf("handbookRequisites() = %v, want %v", got, want)
	}
}

func TestRequisiteGroupsMarksOnlyWhatItLoosens(t *testing.T) {
	const a, b, c = `{"academic_item_code": "AAA1001"}`, `{"academic_item_code": "AAA1002"}`, `{"academic_item_code": "AAA1003"}`
	container := func(connector, units, inner string) string {
		return `{"parent_connector": {"value": "` + connector + `"}, "relationships": [` + units + `], "containers": [` + inner + `]}`
	}

	for _, test := range []struct {
		name, container string
		loosened        bool
	}{
		{"a or b", container("OR", a+","+b, ""), false},
		{"a or (b or c)", container("OR", a, container("OR", b+","+c, "")), false},
		{"a or (b)", container("OR", a, container("AND", b, "")), false},
		{"a or ((b or c))", container("OR", a, container("AND", "", container("OR", b+","+c, ""))), false},
		{"a or nothing", container("OR", a+","+b, container("AND", "", "")), false},
		{"a or (b and c)", container("OR", a, container("AND", b+","+c, "")), true},
		{"a or (b and (c))", container("OR", a, container("AND", b, container("OR", c, ""))), true},
		{"a or (b or (a and c))", container("OR", a, container("OR", b, container("AND", a+","+c, ""))), true},
	} {
		var parsed map[string]interface{}
		if err := json.Unmarshal([]byte(test.container), &parsed); err != nil {
			t.Fatal(err)
		}
		groups := requisiteGroups(parsed)
		if len(groups) != 1 {
			t.Fatalf("%s: %d groups", test.name, len(groups))
		}
		if _, loosened := groups[0]["loosened"]; loosened != test.loosened {
			t.Errorf("%s: loosened = %v, want %v", test.name, loosened, test.loosened)
		}
	}
}

func TestWrittenRulesGivesPlainText(t *testing.T) {
	// The first is from the 2027 page of PSY4100, shortened. The rest are made up.
	var unit map[string]interface{}
	if err := json.Unmarshal([]byte(`{"enrolment_rules": [
		{"description": "<p>Prerequisite: a major sequence in psychology,\nwith a distinction average.</p>\n<p>Prohibitions:\u00a0PSY4001,&nbsp;<a href=\"https://handbook.monash.edu/current/units/PSY4002\" target=\"_blank\">PSY4002</a>.</p>\n<p>\u00a0</p>"},
		{"description": "<ul><li>54 credit points of <strong>law</strong> study</li><li>WAM &lt; 60 &amp; more<br>Ask first</li></ul>"},
		{"description": "Either:<ul><li>FIT1008</li></ul><table><tr><td>FIT1045</td><td>Distinction</td></tr></table>"},
		{"description": "<p>&nbsp;</p>"},
		{"description": null}
	]}`), &unit); err != nil {
		t.Fatal(err)
	}

	want := []string{
		"Prerequisite: a major sequence in psychology, with a distinction average.\nProhibitions: PSY4001, PSY4002.",
		"54 credit points of law study\nWAM < 60 & more\nAsk first",
		"Either:\nFIT1008\nFIT1045\nDistinction",
	}
	if got := handbookRequisites(unit)["written"]; !reflect.DeepEqual(got, want) {
		t.Errorf("written = %q, want %q", got, want)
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

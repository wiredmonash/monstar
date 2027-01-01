package format

import (
	"encoding/json"
	"reflect"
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

	loosened := func(units ...string) map[string]interface{} {
		return map[string]interface{}{"NumReq": 1, "units": units, "loosened": true}
	}
	group := func(numReq int, units ...string) map[string]interface{} {
		return map[string]interface{}{"NumReq": numReq, "units": units}
	}
	want := map[string]interface{}{
		// Course codes are not units, nested containers count, and stray spaces go
		"prohibitions": []string{"FIT1008", "FIT1054"},
		"prerequisites": []map[string]interface{}{
			group(2, "FIT1045", "MAT1830"), // all of the AND's own units
			group(1, "FIT1008", "FIT2085"), // one of a nested OR
			// An OR over a nested AND is loosened to one of all its units
			loosened("ENG1005", "ENG1013", "ENG1014"),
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

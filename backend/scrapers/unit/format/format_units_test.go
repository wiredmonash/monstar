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
			group(1, "ENG1005", "ENG1013", "ENG1014"),
		},
		"corequisites": []map[string]interface{}{group(1, "FIT2099")},
	}

	if got := handbookRequisites(unit); !reflect.DeepEqual(got, want) {
		t.Errorf("handbookRequisites() = %v, want %v", got, want)
	}
}

func TestFormatAssessment(t *testing.T) {
	var assessment map[string]interface{}
	json.Unmarshal([]byte(`{
		"assessment_name": "2 - Project", "name": "Assignment 2", "weight": "12.5",
		"assessment_type": {"value": "project"}, "hurdle_type": {"value": "threshold"},
		"hurdle_supplementary_assessment": "<p>A hurdle.</p>",
		"offerings_formatted": "<ul><li>First semester, Clayton</li></ul>"
	}`), &assessment)

	want := map[string]interface{}{
		"name": "2 - Project", "type": "project", "title": "Assignment 2", "weight": "12.5",
		"offerings": "<ul><li>First semester, Clayton</li></ul>",
		"hurdle":    "threshold", "hurdle_text": "<p>A hurdle.</p>",
	}

	if got := formatAssessment(assessment); !reflect.DeepEqual(got, want) {
		t.Errorf("formatAssessment() = %v, want %v", got, want)
	}

	delete(assessment, "hurdle_type")
	if got := formatAssessment(assessment)["hurdle"]; got != nil {
		t.Errorf("an assessment without a hurdle type has hurdle %v", got)
	}
}

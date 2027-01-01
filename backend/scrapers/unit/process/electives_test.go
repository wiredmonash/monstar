package process

import (
	"reflect"
	"testing"
)

func TestConditionsIn(t *testing.T) {
	maths := "To be successful in this unit, background knowledge and application of maths is required at the equivalent of VCE Year 12 level. You may have satisfied this by completing relevant prerequisite unit/s."
	for rules, want := range map[string][]string{
		"": {},
		"PROHIBITION : BMS1031 , PHS1001 and PHS1080.": {},
		maths: {"Year 12 maths"},
		"If you are enrolled in course B2007 you cannot undertake this unit " + maths: {"Not for course B2007", "Year 12 maths"},
		"You must have completed 48 credit points of study to undertake this unit.":   {"After 8 units"},
		"Pre-requisite: 12 credit points of level 1 Arts units":                       {"After 2 level 1 Arts units"},
		"Prerequisite: Twelve credit points of second-year units.":                    {"After 2 level 2 units"},
		"Must have passed 6 credit points at Level 1":                                 {"After 1 level 1 unit"},
		"Must have passed at least 20 credit points":                                  {"After 20 credit points"},
		"Must be enrolled in an Undergraduate Degree":                                 {},
		"Must not be enrolled in course code M2001\nProhibition: ATS2287\nStudents must be enrolled in an eligible degree. ": {
			"Only some degrees", "Check the handbook",
		},
	} {
		if got := conditionsIn(rules); !reflect.DeepEqual(got, want) {
			t.Errorf("conditionsIn(%q) = %q, want %q", rules, got, want)
		}
	}
}

func TestElectiveOf(t *testing.T) {
	taught := []interface{}{map[string]interface{}{"name": "Essay"}}
	unit := func(level float64, school string, assessments interface{}) map[string]interface{} {
		return map[string]interface{}{"level": level, "school": school, "assessments": assessments}
	}
	arts := unit(2, "Faculty of Arts", taught)
	none := RefinedRequisite{}

	for _, test := range []struct {
		name       string
		unit       map[string]interface{}
		requisites RefinedRequisite
		rules      string
		listed     bool
		elective   string
		conditions []string
	}{
		{"listed", arts, none, "", true, "open", []string{}},
		{"listed, without assessments", unit(1, "Faculty of Law", nil), none, "", true, "open", []string{}},
		{"listed, for postgraduates", unit(5, "Faculty of Arts", taught), none, "", true, "", nil},
		{
			"listed, after another unit", arts,
			RefinedRequisite{Prerequisites: []map[string]interface{}{group(1, "ATS1310")}}, "", true, "", nil,
		},
		{
			"listed, together with another unit", arts,
			RefinedRequisite{Corequisites: []map[string]interface{}{group(1, "ATS1310")}}, "", true, "", nil,
		},
		{
			"listed, with a safety course and permission", arts,
			RefinedRequisite{Corequisites: []map[string]interface{}{group(1, "OHS1000")}, Permission: true}, "", true,
			"open", []string{"Also OHS1000", "Ask the faculty first"},
		},
		{
			"the handbook names another number than MonPlan did", arts,
			RefinedRequisite{CPRequired: 72}, "48 credit points", true, "open", []string{"After 8 units"},
		},
		{
			"only MonPlan knew the number", arts,
			RefinedRequisite{CPRequired: 48}, "Prohibition: ATS2287", true, "open", []string{"After 8 units"},
		},
		{
			"the handbook says at which level", arts,
			RefinedRequisite{CPRequired: 12}, "12 credit points at level 1", true, "open", []string{"After 2 level 1 units"},
		},
		{"not listed, nothing against it", arts, none, "Prohibition: ATS2287", false, "ask", []string{}},
		{"not listed, with a condition", arts, none, "48 credit points", false, "", nil},
		{"not listed, for that faculty's students", unit(2, "Faculty of Law", taught), none, "", false, "", nil},
		{
			"not listed, its rules name another unit", arts, none,
			"PREREQUISITE : CHM1011 or CHM1051 and CHM1022 or CHM1052", false, "", nil,
		},
		{
			"listed, its rules name another unit", arts, none,
			"Pre-requisite: one of the following units: ATS1279, ATS1280 PROHIBITION : ATS2287", true, "", nil,
		},
		{
			"listed, its rules recommend another unit", arts, none,
			"COREQUISITE : Recommended: MTH1020 or ENG1090", true, "open", []string{},
		},
		{
			"listed, another unit or school maths", arts, none,
			"Prerequisite: MTH1010 or VCE Mathematics Methods.", true, "open", []string{"Check the handbook"},
		},
		{"not listed, an exchange unit", unit(2, "Faculty of Arts", nil), none, "", false, "", nil},
	} {
		elective, conditions := electiveOf(test.unit, &test.requisites, test.rules, test.listed)
		if elective != test.elective || !reflect.DeepEqual(conditions, test.conditions) {
			t.Errorf("%s: %q %q, want %q %q", test.name, elective, conditions, test.elective, test.conditions)
		}
	}
}

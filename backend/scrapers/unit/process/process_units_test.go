package process

import (
	"reflect"
	"testing"
)

func group(numReq int, units ...string) map[string]interface{} {
	return map[string]interface{}{"NumReq": numReq, "units": units}
}

// The handbook blocks as they come back from formatted_units.json
var handbook = map[string]interface{}{
	"prohibitions":  []interface{}{"FIT1008", "FIT2115", "FIT1054"},
	"prerequisites": []interface{}{group(1, "FIT1045", "FIT1053")},
	"corequisites":  []interface{}{group(1, "MAT1830")},
}

func TestMergeRequisitesPrefersThePageAndAddsItsProhibitions(t *testing.T) {
	monplan := &RefinedRequisite{
		Permission:    true,
		Prohibitions:  []string{"FIT2085", "FIT1008", "FIT2085"},
		Prerequisites: []map[string]interface{}{group(2, "FIT1047", "FIT1058")},
		Corequisites:  []map[string]interface{}{group(1, "FIT1058")},
		CPRequired:    24,
	}

	got := mergeRequisites("FIT2115", monplan, handbook)

	// Deduped, sorted, and without the unit itself
	if want := []string{"FIT1008", "FIT1054", "FIT2085"}; !reflect.DeepEqual(got.Prohibitions, want) {
		t.Errorf("prohibitions = %v, want %v", got.Prohibitions, want)
	}
	if want := []map[string]interface{}{group(1, "FIT1045", "FIT1053")}; !reflect.DeepEqual(got.Prerequisites, want) {
		t.Errorf("prerequisites = %v, want %v", got.Prerequisites, want)
	}
	if want := []map[string]interface{}{group(1, "MAT1830")}; !reflect.DeepEqual(got.Corequisites, want) {
		t.Errorf("corequisites = %v, want %v", got.Corequisites, want)
	}
	if !got.Permission || got.CPRequired != 24 {
		t.Errorf("permission and credit points changed: %+v", got)
	}
}

func TestMergeRequisitesUsesHandbookWhenMonPlanHasNothing(t *testing.T) {
	got := mergeRequisites("FIT2115", nil, handbook)

	if want := []map[string]interface{}{group(1, "FIT1045", "FIT1053")}; !reflect.DeepEqual(got.Prerequisites, want) {
		t.Errorf("prerequisites = %v, want %v", got.Prerequisites, want)
	}
	if want := []string{"FIT1008", "FIT1054"}; !reflect.DeepEqual(got.Prohibitions, want) {
		t.Errorf("prohibitions = %v, want %v", got.Prohibitions, want)
	}
}

func TestMergeRequisitesKeepsMonPlanWhereThePageHasNothing(t *testing.T) {
	monplan := &RefinedRequisite{
		Prohibitions:  []string{"FIT2085"},
		Prerequisites: []map[string]interface{}{group(2, "FIT1047", "FIT1058")},
		Corequisites:  []map[string]interface{}{group(1, "MAT1830")},
	}

	got := mergeRequisites("FIT2115", monplan, map[string]interface{}{"prerequisites": []interface{}{}})

	if want := []map[string]interface{}{group(2, "FIT1047", "FIT1058")}; !reflect.DeepEqual(got.Prerequisites, want) {
		t.Errorf("prerequisites = %v, want %v", got.Prerequisites, want)
	}
	if want := []map[string]interface{}{group(1, "MAT1830")}; !reflect.DeepEqual(got.Corequisites, want) {
		t.Errorf("corequisites = %v, want %v", got.Corequisites, want)
	}
	if want := []string{"FIT2085"}; !reflect.DeepEqual(got.Prohibitions, want) {
		t.Errorf("prohibitions = %v, want %v", got.Prohibitions, want)
	}
}

func TestMergeRequisitesWithNoSourceGivesEmptyLists(t *testing.T) {
	got := mergeRequisites("FIT2115", nil, nil)

	if got.Prohibitions == nil || got.Prerequisites == nil || got.Corequisites == nil {
		t.Errorf("lists must be empty, not null, in the JSON: %+v", got)
	}
	if len(got.Prohibitions)+len(got.Prerequisites)+len(got.Corequisites) != 0 {
		t.Errorf("expected no requisites: %+v", got)
	}
}

// This package combines the Handbook data and MonPlan's last requisite data.

package process

import (
	"encoding/json"
	"log"
	"os"
	"slices"
	"sort"
)

type RefinedRequisite struct {
	Permission    bool                     `json:"permission"`
	Prohibitions  []string                 `json:"prohibitions"`
	Corequisites  []map[string]interface{} `json:"corequisites"`
	Prerequisites []map[string]interface{} `json:"prerequisites"`
	CPRequired    int                      `json:"cp_required"`
}

func lastFromMonPlan() map[string]*RefinedRequisite {
	file, err := os.ReadFile("monplan.json")
	if err != nil {
		log.Fatal(err)
	}

	var requisites map[string]*RefinedRequisite
	if err := json.Unmarshal(file, &requisites); err != nil {
		log.Fatal(err)
	}
	return requisites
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

// mergeRequisites combines what MonPlan last said about a unit (nil if nothing)
// with the requisite blocks from its handbook page.
func mergeRequisites(unitCode string, requisites *RefinedRequisite, handbook map[string]interface{}) *RefinedRequisite {
	if requisites == nil {
		requisites = &RefinedRequisite{
			Corequisites:  make([]map[string]interface{}, 0),
			Prerequisites: make([]map[string]interface{}, 0),
		}
	}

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

	if groups := requisiteGroups(handbook["prerequisites"]); len(groups) > 0 {
		requisites.Prerequisites = groups
	}
	if groups := requisiteGroups(handbook["corequisites"]); len(groups) > 0 {
		requisites.Corequisites = groups
	}
	return requisites
}

func ProcessHandbook(electives []string) map[string]interface{} {

	monPlan := lastFromMonPlan()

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

		requisites := mergeRequisites(unitCode, monPlan[unitCode], handbook)
		unit["requisites"] = requisites

		rules, _ := unit["enrolment_rules"].(string)
		delete(unit, "enrolment_rules")
		if elective, conditions := electiveOf(unit, requisites, rules, slices.Contains(electives, unitCode)); elective != "" {
			unit["elective"] = elective
			unit["conditions"] = conditions
		}
	}

	return processedHandbook

}

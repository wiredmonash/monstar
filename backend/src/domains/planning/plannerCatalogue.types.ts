interface RequisiteGroup {
  need: number;
  units: string[];
}

export interface PlannerUnit {
  code: string;
  name: string;
  creditPoints: number;
  offerings?: Record<string, string[]>;
  prerequisites?: RequisiteGroup[];
  corequisites?: RequisiteGroup[];
  prohibitions?: string[];
  cpRequired?: number;
  permission?: true;
  discontinued?: true;
}

export interface PlannerCatalogue {
  year?: number;
  units: PlannerUnit[];
}

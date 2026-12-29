export interface IGroupResponse {
  need: number;
  units: string[];
  loosened?: true;
}

export interface ICatalogueResponse {
  year?: number;
  units: {
    code: string;
    name: string;
    creditPoints: number;
    offerings?: Record<string, string[]>;
    prerequisites?: IGroupResponse[];
    corequisites?: IGroupResponse[];
    prohibitions?: string[];
    cpRequired?: number;
    permission?: true;
    written?: true;
    discontinued?: true;
    rating?: number;
    reviews?: number;
  }[];
}

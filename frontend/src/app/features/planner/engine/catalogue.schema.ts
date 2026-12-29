export interface ICatalogueResponse {
  year?: number;
  units: {
    code: string;
    name: string;
    creditPoints: number;
    offerings?: Record<string, string[]>;
    prerequisites?: { need: number; units: string[] }[];
    corequisites?: { need: number; units: string[] }[];
    prohibitions?: string[];
    cpRequired?: number;
    permission?: true;
    discontinued?: true;
    rating?: number;
    reviews?: number;
  }[];
}

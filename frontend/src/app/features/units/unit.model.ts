import { ListedUnit } from './unit.schema';

export interface FilterData {
  offset: number;
  limit: number;
  search: string;
  sort: string;
  showReviewed: boolean;
  showUnreviewed: boolean;
  hideNoOfferings: boolean;
  selectedFaculties: Array<string>;
  selectedSemesters: Array<string>;
  selectedCampuses: Array<string>;
  selectedLevels?: Array<string>;
}
export interface FilteredUnitsResponse {
  units: Array<ListedUnit>;
  total: number;
}

import { IUnitCardEnum } from './enums';
import {
  IReview,
  IReviewAuthorPopulated,
} from '@features/reviews/review.schema';

interface Requisite {
  NumReq?: number;
  units: string[];
  rule?: string;
}

export interface IOffering {
  location: string;
  mode: string;
  name: string;
  period: string;
}

export interface IAssessment {
  name: string;
  type: string;
  weight: number | null;
  hurdle: string | null;
  offerings?: string[] | null;
}

export interface AiOverview {
  summary?: string;
  generatedAt?: Date;
  model?: string;
  totalReviewsConsidered?: number;
}

interface BaseUnit {
  _id: string;
  unitCode: string;
  name: string;
  description: string;

  avgOverallRating: number;
  avgRelevancyRating: number;
  avgFacultyRating: number;
  avgContentRating: number;
  betterHandbookRatings?: number[];
  quickRatings?: number[];

  level: number;
  creditPoints: number;
  school: string;
  academicOrg: string;
  scaBand: string;

  requisites: {
    permission: boolean;
    prohibitions: string[];
    corequisites: Requisite[];
    prerequisites: Requisite[];
    cpRequired: number;
  };
  offerings: IOffering[];
  assessments?: IAssessment[];
  classes?: { type: string; hours: number }[];

  // Written by the backend's handbook sync. Units it has not reached yet have
  // none of these.
  handbookYear?: number;
  discontinued?: boolean;
  newIn?: number | null;
  tookOver?: { year: number; from: string[] } | null;
  replacedBy?: string[];
  knownPrerequisites?: string[];
  leadsTo?: string[];

  tags: IUnitCardEnum[];

  aiOverview?: AiOverview;
}

export interface IUnit extends BaseUnit {
  reviews: (string | IReview)[];
}

/** What a unit card shows. `offerings` is null for a unit nobody can take. */
export type UnitCardData = Pick<
  IUnit,
  | 'unitCode'
  | 'name'
  | 'reviews'
  | 'avgOverallRating'
  | 'betterHandbookRatings'
  | 'quickRatings'
  | 'tags'
  | 'handbookYear'
  | 'discontinued'
  | 'newIn'
  | 'tookOver'
> & { offerings: Pick<IOffering, 'location' | 'period'>[] | null };

export interface IUnitDeeplyPopulated extends BaseUnit {
  reviews: IReviewAuthorPopulated[];
}

/**
 * A unit in the filtered or the popular list. The backend leaves the other
 * fields out (`NOT_ON_CARDS` in its unit.repository.ts).
 */
export type ListedUnit = UnitCardData &
  Pick<IUnit, '_id' | 'level' | 'creditPoints'>;

export interface IElective extends Pick<
  IUnit,
  'unitCode' | 'name' | 'level' | 'creditPoints' | 'school' | 'academicOrg'
> {
  elective: 'open' | 'ask';
  conditions: string[];
  assessments: IAssessment[];
  offerings: Pick<IOffering, 'location' | 'period'>[];
  reviewCount: number;
  ratingCount: number;
  overallRating: number;
  score: number;
}

export interface INewUnit extends Pick<
  IUnit,
  'unitCode' | 'name' | 'level' | 'school' | 'newIn' | 'tookOver'
> {
  offerings: Pick<IOffering, 'location' | 'period'>[];
}

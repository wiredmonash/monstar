export type ScrapedAssessment = {
  name: string;
  title: string | null;
  weight: string | null;
  offerings: string | null;
  hurdle: string | null;
  hurdle_text: string | null;
};

export type ScrapedUnit = {
  handbook_year: number;
  assessment_summary: string | null;
  assessments: ScrapedAssessment[] | null;
};

export type Hurdle = {
  assessments: number[];
  minimum: number;
  quote: string;
};

export type UnitAssessments = {
  assessments: {
    name: string;
    weight: number;
    offerings: string[];
    hurdle: string | null;
  }[];
  rules: string;
  hurdles: Hurdle[];
  review: number[];
};

export type HurdleAnswer = { code: string; hurdles: Hurdle[] }[];

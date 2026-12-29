import { Fraction } from './fraction';

export type BandGrade = 'HD' | 'D' | 'C' | 'P' | 'N';
export type SetFail = 'NH' | 'WN';
export type Grade = BandGrade | SetFail;
export type GpaScale = 'gpa' | 'cgpa';

export interface Task {
  weight: number;
  marks: (number | null)[];
  outOf: number;
  hurdle: number | null;
}

export interface Result {
  mark: number;
  grade: Grade;
}

export interface CountedUnit {
  level: number;
  creditPoints: number;
  result: Result;
}

export interface OpenUnit {
  level: number;
  creditPoints: number;
  low: number;
  high: number;
}

export type Need =
  | { status: 'certain' }
  | { status: 'impossible'; best: number }
  | { status: 'needed'; average: Fraction };

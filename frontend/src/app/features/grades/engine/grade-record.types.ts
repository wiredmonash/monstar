import { Need, SetFail, Task } from './grade-math.types';

type Uncounted = 'CREDIT' | 'SFR' | 'NSR' | 'PGO' | 'NGO' | 'WDN';

export interface RecordTask extends Task {
  id: number;
  name: string;
  guess: number | null;
}

export interface RecordUnit {
  id: string;
  code: string;
  name: string;
  level: number | null;
  creditPoints: number | null;
  tasks: RecordTask[];
  mark: number | null;
  outcome: SetFail | Uncounted | null;
  guess: number | null;
  handbookYear?: number | null;
}

export type HandbookTasks = Partial<Pick<RecordUnit, 'tasks' | 'handbookYear'>>;

export interface GradeRecord {
  version: 1;
  units: RecordUnit[];
  targetWam: number;
  laterUnits: number;
  malaysia: boolean;
  removed: string[];
}

export type SizedUnit = RecordUnit & { level: number; creditPoints: number };

export type WamNeed = Need & {
  mixed: boolean;
};

export interface UnitNeeds {
  task: RecordTask | null;
  hurdles: RecordTask[];
  guessed: RecordTask[];
  rows: { grade: string; need: Need }[];
}

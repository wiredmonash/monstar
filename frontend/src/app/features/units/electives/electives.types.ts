export type TaskKind =
  | 'exam'
  | 'test'
  | 'writing'
  | 'project'
  | 'presenting'
  | 'exercise';

export interface Task {
  kind: TaskKind;
  name: string;
  weight: number;
  hurdle: boolean;
}

export type LeftOut = 'exams' | 'tests' | 'hurdles';
export type Time = 'semester-1' | 'semester-2' | 'summer' | 'winter';
export type Sort = 'rating' | 'subject' | 'smallest-tasks';

export interface Choices {
  campus: string;
  when: Time;
  without: LeftOut[];
  level: string[];
  faculty: string[];
  sort: Sort;
}

export interface Elective {
  unitCode: string;
  name: string;
  level: string;
  faculty: string;
  subject: string;
  open: boolean;
  notes: string[];
  tasks: Task[];
  has: LeftOut[];
  reviewCount: number;
  ratingCount: number;
  rating: number;
  score: number;
}

export interface Part {
  title?: string;
  note?: string;
  long?: boolean;
  electives: Elective[];
}

export interface WayBack {
  label: string;
  change: Partial<Choices>;
  count: number;
}

import { FACULTIES } from '../enums';

export type Faculty = (typeof FACULTIES)[number];

export interface Choices {
  campus: string;
  level: string[];
  faculty: string[];
}

export interface Ticket {
  name: string;
  longestWord: number;
  codes: string[];
  older: string[];
  faculty: Faculty;
  where: string;
}

export interface Roll {
  title: string;
  tab: string;
  count: number;
  tickets: Ticket[];
}

export interface Poster {
  unitCode: string;
  name: string;
  size: number;
  faculty: Faculty;
  when: string;
  where: string;
}

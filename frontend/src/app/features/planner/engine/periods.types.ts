export type LoadTerm = 'summerB' | 'sem1' | 'winter' | 'sem2' | 'summerA';

export interface Period {
  name: string;
  id: string;
  label: string;
  start: number;
  end: number;
  load: { term: LoadTerm; offset: number }[];
}

export type Row = [
  name: string,
  id: string,
  label: string,
  start: number,
  end: number,
  load: Period['load'],
];

export interface Slot {
  key: string;
  year: number;
  period: Period;
  start: number;
  end: number;
}

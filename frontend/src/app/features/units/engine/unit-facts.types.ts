export interface FactPart {
  text: string;
  is?: 'unit' | 'campus';
}

export interface Fact {
  label: string;
  lines: FactPart[][];
}

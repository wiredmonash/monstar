export type Literal = number;

export type Term = readonly [weight: number, literal: Literal];

export type Outcome =
  | { status: 'sat'; isTrue: (literal: Literal) => boolean }
  | { status: 'unsat'; core: Literal[] }
  | { status: 'timeout' };

export interface Clause {
  literals: Literal[];
  spread: number;
  learnt: boolean;
  deleted: boolean;
}

export interface Linear {
  literals: Literal[];
  weights: number[];
  bound: number;
  total: number;
  slack: number;
}

export type Reason = Clause | Linear;

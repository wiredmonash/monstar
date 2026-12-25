/**
 * An exact solver for yes/no variables under linear constraints, such as
 * "3a + 2b + 2(not c) >= 4". It searches with conflict-driven clause learning,
 * the method of modern SAT solvers: it always ends with a solution or a proof
 * that there is none, unless the deadline comes first.
 *
 * Eén & Sörensson, "Translating Pseudo-Boolean Constraints into SAT" and "An
 * Extensible SAT-solver" (MiniSat) describe the parts used here.
 */

/** A variable `v` or its negation. Even is `v` itself, odd is "not v". */
export type Literal = number;

export const not = (literal: Literal): Literal => literal ^ 1;

export type Term = readonly [weight: number, literal: Literal];

export type Outcome =
  | { status: 'sat'; isTrue: (literal: Literal) => boolean }
  /** `core`: assumptions that cannot all hold together */
  | { status: 'unsat'; core: Literal[] }
  | { status: 'timeout' };

/** At least one literal is true. The first two are watched. */
interface Clause {
  literals: Literal[];
  /** Decision levels it spans when learnt. Low ones are the useful ones. */
  spread: number;
  learnt: boolean;
  deleted: boolean;
}

/** Weights of true literals add up to at least `bound` */
interface Linear {
  /** Heaviest first */
  literals: Literal[];
  weights: number[];
  bound: number;
  total: number;
  /** What the literals not yet false can still give, minus `bound` */
  slack: number;
}

type Reason = Clause | Linear;

const isLinear = (reason: Reason): reason is Linear => 'weights' in reason;

const luby = (i: number): number => {
  let size = 1;
  while (size < i + 1) size = 2 * size + 1;
  while (size - 1 !== i) {
    size = (size - 1) >> 1;
    i %= size;
  }
  return (size + 1) >> 1;
};

export class PbSolver {
  /** Per literal: 1 true, -1 false, 0 open */
  private values: number[] = [];
  private watches: Clause[][] = [];
  private uses: { linear: Linear; weight: number }[][] = [];

  // Per variable
  private levels: number[] = [];
  private positions: number[] = [];
  private reasons: (Reason | undefined)[] = [];
  private phases: Literal[] = [];
  private activity: number[] = [];
  private seen: boolean[] = [];

  /** Assigned literals in order, and where each decision level starts */
  private trail: Literal[] = [];
  private marks: number[] = [];
  private head = 0;

  private heap: number[] = [];
  private heapIndex: number[] = [];
  private bump = 1;

  private learnts: Clause[] = [];
  private contradiction = false;

  /** `phase` is the value the search tries first */
  newVariable(phase = false): Literal {
    const variable = this.levels.length;
    this.values.push(0, 0);
    this.watches.push([], []);
    this.uses.push([], []);
    this.levels.push(0);
    this.positions.push(0);
    this.reasons.push(undefined);
    this.phases.push(2 * variable + (phase ? 0 : 1));
    this.activity.push(0);
    this.seen.push(false);
    this.heapIndex.push(-1);
    this.heapInsert(variable);
    return 2 * variable;
  }

  /** At least one of the literals */
  addClause(literals: readonly Literal[]) {
    this.addAtLeast(
      literals.map((literal) => [1, literal] as const),
      1
    );
  }

  /** The weights of the true literals add up to at least `bound` */
  addAtLeast(terms: readonly Term[], bound: number) {
    this.backtrack(0);
    if (this.contradiction) return;

    // Bring it to positive weights with one term per variable
    const weights = new Map<number, number>();
    for (const [weight, literal] of terms) {
      const variable = literal >> 1;
      let signed = weight;
      if (literal & 1) {
        bound -= weight;
        signed = -weight;
      }
      weights.set(variable, (weights.get(variable) ?? 0) + signed);
    }
    let entries: [number, Literal][] = [];
    for (const [variable, weight] of weights) {
      if (weight > 0) entries.push([weight, 2 * variable]);
      else if (weight < 0) {
        entries.push([-weight, 2 * variable + 1]);
        bound -= weight;
      }
    }
    entries = entries.filter(([weight, literal]) => {
      const value = this.values[literal];
      if (value > 0) bound -= weight;
      return value === 0;
    });
    if (bound <= 0) return;

    entries = entries.map(([weight, literal]) => [
      Math.min(weight, bound),
      literal,
    ]);
    entries.sort((a, b) => b[0] - a[0]);
    const total = entries.reduce((sum, [weight]) => sum + weight, 0);
    if (total < bound) {
      this.contradiction = true;
      return;
    }

    const literals = entries.map(([, literal]) => literal);
    if (entries[entries.length - 1][0] === bound) {
      this.attachClause({
        literals,
        spread: 0,
        learnt: false,
        deleted: false,
      });
    } else {
      const linear: Linear = {
        literals,
        weights: entries.map(([weight]) => weight),
        bound,
        total,
        slack: total - bound,
      };
      entries.forEach(([weight, literal]) =>
        this.uses[literal].push({ linear, weight })
      );
      this.propagateLinear(linear);
    }
    if (this.propagate()) this.contradiction = true;
  }

  /** The weights of the true literals add up to at most `bound` */
  addAtMost(terms: readonly Term[], bound: number) {
    this.addAtLeast(
      terms.map(([weight, literal]) => [weight, not(literal)] as const),
      terms.reduce((sum, [weight]) => sum + weight, 0) - bound
    );
  }

  solve(
    assumptions: readonly Literal[] = [],
    deadline = Number.POSITIVE_INFINITY
  ): Outcome {
    this.backtrack(0);
    if (this.contradiction) return { status: 'unsat', core: [] };

    let restarts = 0;
    let conflictsLeft = 100;
    let steps = 0;

    for (;;) {
      if ((++steps & 255) === 0 && performance.now() > deadline) {
        this.backtrack(0);
        return { status: 'timeout' };
      }

      const conflict = this.propagate();
      if (conflict) {
        if (!this.learn(conflict)) {
          this.contradiction = true;
          return { status: 'unsat', core: [] };
        }
        conflictsLeft--;
        continue;
      }

      if (conflictsLeft <= 0) {
        conflictsLeft = 100 * luby(++restarts);
        this.backtrack(0);
        this.forgetLearnts();
        continue;
      }

      let next: Literal | undefined;
      while (next === undefined && this.marks.length < assumptions.length) {
        const assumption = assumptions[this.marks.length];
        const value = this.values[assumption];
        if (value < 0) {
          const core = this.explainAssumption(assumption);
          this.backtrack(0);
          return { status: 'unsat', core };
        }
        if (value > 0) this.marks.push(this.trail.length);
        else next = assumption;
      }
      next ??= this.pickBranch();
      if (next === undefined) {
        const values = this.values.slice();
        this.backtrack(0);
        return { status: 'sat', isTrue: (literal) => values[literal] > 0 };
      }
      this.marks.push(this.trail.length);
      this.assign(next, undefined);
    }
  }

  /* ------------------------------ Propagation ------------------------------ */

  private assign(literal: Literal, reason: Reason | undefined) {
    const variable = literal >> 1;
    this.values[literal] = 1;
    this.values[not(literal)] = -1;
    this.levels[variable] = this.marks.length;
    this.positions[variable] = this.trail.length;
    this.reasons[variable] = reason;
    this.trail.push(literal);
  }

  /** Follow every consequence. Returns a constraint that cannot hold, if any. */
  private propagate(): Reason | undefined {
    while (this.head < this.trail.length) {
      const falsified = not(this.trail[this.head++]);

      // Every slack has to be updated before stopping, backtrack() undoes all
      const uses = this.uses[falsified];
      for (const { linear, weight } of uses) linear.slack -= weight;
      for (const { linear } of uses) {
        if (linear.slack < 0) return linear;
        this.propagateLinear(linear);
      }

      const conflict = this.propagateClauses(falsified);
      if (conflict) return conflict;
    }
    return undefined;
  }

  private propagateLinear(linear: Linear) {
    const { literals, weights, slack } = linear;
    for (let i = 0; i < literals.length && weights[i] > slack; i++)
      if (this.values[literals[i]] === 0) this.assign(literals[i], linear);
  }

  private propagateClauses(falsified: Literal): Clause | undefined {
    const watching = this.watches[falsified];
    let kept = 0;
    for (let i = 0; i < watching.length; i++) {
      const clause = watching[i];
      if (clause.deleted) continue;
      const { literals } = clause;
      if (literals[0] === falsified) {
        literals[0] = literals[1];
        literals[1] = falsified;
      }
      if (this.values[literals[0]] > 0) {
        watching[kept++] = clause;
        continue;
      }
      let moved = false;
      for (let k = 2; k < literals.length; k++)
        if (this.values[literals[k]] >= 0) {
          literals[1] = literals[k];
          literals[k] = falsified;
          this.watches[literals[1]].push(clause);
          moved = true;
          break;
        }
      if (moved) continue;
      watching[kept++] = clause;
      if (this.values[literals[0]] < 0) {
        while (++i < watching.length) watching[kept++] = watching[i];
        watching.length = kept;
        return clause;
      }
      this.assign(literals[0], clause);
    }
    watching.length = kept;
    return undefined;
  }

  private attachClause(clause: Clause) {
    const { literals } = clause;
    if (literals.length === 1) {
      // Only ever added at level 0
      if (this.values[literals[0]] === 0) this.assign(literals[0], undefined);
      return;
    }
    this.watches[literals[0]].push(clause);
    this.watches[literals[1]].push(clause);
  }

  private backtrack(level: number) {
    if (this.marks.length <= level) return;
    const start = this.marks[level];
    for (let i = this.trail.length - 1; i >= start; i--) {
      const literal = this.trail[i];
      const variable = literal >> 1;
      if (i < this.head)
        for (const { linear, weight } of this.uses[not(literal)])
          linear.slack += weight;
      this.values[literal] = 0;
      this.values[not(literal)] = 0;
      this.phases[variable] = literal;
      this.reasons[variable] = undefined;
      if (this.heapIndex[variable] < 0) this.heapInsert(variable);
    }
    this.trail.length = start;
    this.marks.length = level;
    this.head = start;
  }

  /* -------------------------------- Learning ------------------------------- */

  /**
   * False literals that explain why `reason` forced `implied`, or why it cannot
   * hold when `implied` is left out.
   */
  private explain(reason: Reason, implied?: Literal): Literal[] {
    if (!isLinear(reason))
      return reason.literals.filter((literal) => literal !== implied);

    const { literals, weights, bound, total } = reason;
    const before =
      implied === undefined ? this.trail.length : this.positions[implied >> 1];
    let left = total;
    if (implied !== undefined) left -= weights[literals.indexOf(implied)];
    const why: Literal[] = [];
    // Heaviest first, so the fewest literals end up in the explanation
    for (let i = 0; i < literals.length && left >= bound; i++) {
      const literal = literals[i];
      if (
        literal !== implied &&
        this.values[literal] < 0 &&
        this.positions[literal >> 1] < before
      ) {
        why.push(literal);
        left -= weights[i];
      }
    }
    return why;
  }

  /** Learn a clause from a conflict and jump back. False if nothing is left. */
  private learn(conflict: Reason): boolean {
    let why = this.explain(conflict);
    const top = why.reduce(
      (level, literal) => Math.max(level, this.levels[literal >> 1]),
      0
    );
    if (top === 0) return false;
    this.backtrack(top);

    const learnt: Literal[] = [];
    const touched: number[] = [];
    let open = 0;
    let index = this.trail.length - 1;
    let asserting: Literal;
    for (;;) {
      for (const literal of why) {
        const variable = literal >> 1;
        if (this.seen[variable] || this.levels[variable] === 0) continue;
        this.seen[variable] = true;
        touched.push(variable);
        this.bumpActivity(variable);
        if (this.levels[variable] === top) open++;
        else learnt.push(literal);
      }
      while (!this.seen[this.trail[index] >> 1]) index--;
      const literal = this.trail[index--];
      asserting = not(literal);
      if (--open === 0) break;
      why = this.explain(this.reasons[literal >> 1]!, literal);
    }

    // Drop literals the others already imply
    const kept = learnt.filter((literal) => {
      const reason = this.reasons[literal >> 1];
      return (
        !reason ||
        this.explain(reason, not(literal)).some(
          (other) => !this.seen[other >> 1] && this.levels[other >> 1] > 0
        )
      );
    });
    for (const variable of touched) this.seen[variable] = false;
    this.bump /= 0.95;

    kept.sort((a, b) => this.levels[b >> 1] - this.levels[a >> 1]);
    const clause: Clause = {
      literals: [asserting, ...kept],
      spread: new Set(kept.map((literal) => this.levels[literal >> 1])).size,
      learnt: true,
      deleted: false,
    };
    this.backtrack(kept.length ? this.levels[kept[0] >> 1] : 0);
    if (kept.length) {
      this.attachClause(clause);
      this.learnts.push(clause);
    }
    this.assign(asserting, kept.length ? clause : undefined);
    return true;
  }

  /** The assumptions that together force `assumption` to be false */
  private explainAssumption(assumption: Literal): Literal[] {
    const core = [assumption];
    const seen = new Set([assumption >> 1]);
    for (let i = this.trail.length - 1; i >= 0; i--) {
      const literal = this.trail[i];
      const variable = literal >> 1;
      if (!seen.has(variable) || this.levels[variable] === 0) continue;
      const reason = this.reasons[variable];
      if (!reason) {
        if (literal !== not(assumption)) core.push(literal);
      } else
        for (const other of this.explain(reason, literal)) seen.add(other >> 1);
    }
    return core;
  }

  /** Drop the less useful half of the learnt clauses once there are many */
  private forgetLearnts() {
    if (this.learnts.length < 4000) return;
    const locked = new Set(
      this.trail.map((literal) => this.reasons[literal >> 1])
    );
    this.learnts.sort((a, b) => a.spread - b.spread);
    this.learnts = this.learnts.filter((clause, i) => {
      const keep = i < 2000 || clause.spread <= 2 || locked.has(clause);
      clause.deleted = !keep;
      return keep;
    });
  }

  /* ------------------------------- Branching ------------------------------- */

  private pickBranch(): Literal | undefined {
    while (this.heap.length) {
      const variable = this.heapPop();
      if (this.values[2 * variable] === 0) return this.phases[variable];
    }
    return undefined;
  }

  private bumpActivity(variable: number) {
    this.activity[variable] += this.bump;
    if (this.activity[variable] > 1e100) {
      this.activity = this.activity.map((value) => value * 1e-100);
      this.bump *= 1e-100;
    }
    if (this.heapIndex[variable] >= 0) this.heapUp(this.heapIndex[variable]);
  }

  private heapInsert(variable: number) {
    this.heapIndex[variable] = this.heap.length;
    this.heap.push(variable);
    this.heapUp(this.heap.length - 1);
  }

  private heapPop(): number {
    const top = this.heap[0];
    const last = this.heap.pop()!;
    this.heapIndex[top] = -1;
    if (this.heap.length) {
      this.heap[0] = last;
      this.heapIndex[last] = 0;
      this.heapDown(0);
    }
    return top;
  }

  private heapUp(index: number) {
    const variable = this.heap[index];
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.activity[this.heap[parent]] >= this.activity[variable]) break;
      this.heap[index] = this.heap[parent];
      this.heapIndex[this.heap[index]] = index;
      index = parent;
    }
    this.heap[index] = variable;
    this.heapIndex[variable] = index;
  }

  private heapDown(index: number) {
    const variable = this.heap[index];
    for (;;) {
      let child = 2 * index + 1;
      if (child >= this.heap.length) break;
      if (
        child + 1 < this.heap.length &&
        this.activity[this.heap[child + 1]] > this.activity[this.heap[child]]
      )
        child++;
      if (this.activity[this.heap[child]] <= this.activity[variable]) break;
      this.heap[index] = this.heap[child];
      this.heapIndex[this.heap[index]] = index;
      index = child;
    }
    this.heap[index] = variable;
    this.heapIndex[variable] = index;
  }
}

/**
 * Lower the total weight of the true literals as far as the deadline allows,
 * then keep it there for later calls. Returns the best solution, undefined if
 * none was found in time, and whether nothing lower exists.
 */
export const minimise = (
  solver: PbSolver,
  cost: readonly Term[],
  deadline: number
) => {
  let outcome = solver.solve([], deadline);
  let best: Extract<Outcome, { status: 'sat' }> | undefined;
  let total = 0;
  while (outcome.status === 'sat') {
    const { isTrue } = (best = outcome);
    total = cost.reduce(
      (sum, [weight, literal]) => sum + (isTrue(literal) ? weight : 0),
      0
    );
    if (total === 0) break;
    // Switched off again once it proves too much to ask
    const lower = solver.newVariable();
    const weight = cost.reduce((sum, [w]) => sum + w, 0);
    solver.addAtMost([...cost, [weight, lower]], total - 1 + weight);
    outcome = solver.solve([lower], deadline);
    solver.addClause([not(lower)]);
  }
  if (best) solver.addAtMost(cost, total);
  return { best, total, proven: !!best && outcome.status !== 'timeout' };
};

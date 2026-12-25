import { minimise, not, PbSolver, Term } from './pb-solver';
import { randomFrom } from './testing';

type Constraint = { terms: Term[]; bound: number };

const holds = ({ terms, bound }: Constraint, bits: number) =>
  terms.reduce(
    (sum, [weight, literal]) =>
      sum + (((bits >> (literal >> 1)) & 1) !== (literal & 1) ? weight : 0),
    0
  ) >= bound;

/** Random constraints over a few variables, some repeating a variable */
const randomProblem = (seed: number) => {
  const random = randomFrom(seed);
  const variables = 3 + random.below(8);
  const constraints: Constraint[] = Array.from(
    { length: 2 + random.below(3 * variables) },
    () => {
      const terms = Array.from(
        { length: 1 + random.below(5) },
        (): Term => [1 + random.below(4), random.below(2 * variables)]
      );
      const total = terms.reduce((sum, [weight]) => sum + weight, 0);
      return { terms, bound: 1 + random.below(total) };
    }
  );
  const cost = Array.from(
    { length: variables },
    (_, i): Term => [random.below(4), 2 * i + random.below(2)]
  );
  const solutions = Array.from({ length: 1 << variables }, (_, i) => i);
  return { variables, constraints, cost, solutions };
};

describe('PbSolver', () => {
  it('agrees with trying every assignment', () => {
    for (let seed = 0; seed < 1500; seed++) {
      const { variables, constraints, solutions } = randomProblem(seed);
      const solver = new PbSolver();
      for (let i = 0; i < variables; i++) solver.newVariable();
      for (const { terms, bound } of constraints)
        solver.addAtLeast(terms, bound);

      const outcome = solver.solve();
      const possible = solutions.some((bits) =>
        constraints.every((constraint) => holds(constraint, bits))
      );
      if ((outcome.status === 'sat') !== possible)
        fail(`seed ${seed}: ${outcome.status}`);
      if (outcome.status === 'sat') {
        let bits = 0;
        for (let i = 0; i < variables; i++)
          if (outcome.isTrue(2 * i)) bits |= 1 << i;
        if (!constraints.every((constraint) => holds(constraint, bits)))
          fail(`seed ${seed}: wrong solution`);
      }
    }
    expect().nothing();
  });

  it('names assumptions that really conflict, call after call', () => {
    for (let seed = 0; seed < 500; seed++) {
      const { variables, constraints, solutions } = randomProblem(seed);
      const solver = new PbSolver();
      for (let i = 0; i < variables; i++) solver.newVariable();
      const switches = constraints.map(({ terms, bound }) => {
        const literal = solver.newVariable();
        solver.addAtLeast([...terms, [bound, not(literal)]], bound);
        return literal;
      });
      const random = randomFrom(seed);
      for (let call = 0; call < 5; call++) {
        const on = random.some(switches, 0.7);
        const possible = (literals: number[]) =>
          solutions.some((bits) =>
            literals.every((literal) =>
              holds(constraints[switches.indexOf(literal)], bits)
            )
          );
        const outcome = solver.solve(on);
        if ((outcome.status === 'sat') !== possible(on))
          fail(`seed ${seed}: ${outcome.status}`);
        if (
          outcome.status === 'unsat' &&
          (possible(outcome.core) ||
            !outcome.core.every((literal) => on.includes(literal)))
        )
          fail(`seed ${seed}: wrong core`);
      }
    }
    expect().nothing();
  });

  it('minimises to the true optimum', () => {
    for (let seed = 0; seed < 500; seed++) {
      const { variables, constraints, cost, solutions } = randomProblem(seed);
      const solver = new PbSolver();
      for (let i = 0; i < variables; i++) solver.newVariable();
      for (const { terms, bound } of constraints)
        solver.addAtLeast(terms, bound);
      const costs = solutions
        .filter((bits) =>
          constraints.every((constraint) => holds(constraint, bits))
        )
        .map((bits) =>
          cost.reduce(
            (sum, term) =>
              sum +
              (holds({ terms: [[1, term[1]]], bound: 1 }, bits) ? term[0] : 0),
            0
          )
        );
      const { best, total } = minimise(solver, cost, Infinity);
      if (!!best !== costs.length > 0) fail(`seed ${seed}`);
      if (best && total !== Math.min(...costs)) fail(`seed ${seed}: ${total}`);
    }
    expect().nothing();
  });

  it('stops at the deadline', () => {
    // Twelve pigeons, eleven holes: exponential for clause learning
    const solver = new PbSolver();
    const at = Array.from({ length: 12 }, () =>
      Array.from({ length: 11 }, () => solver.newVariable())
    );
    for (const pigeon of at) solver.addClause(pigeon);
    for (let hole = 0; hole < 11; hole++)
      for (let a = 0; a < 12; a++)
        for (let b = 0; b < a; b++)
          solver.addClause([not(at[a][hole]), not(at[b][hole])]);
    const start = performance.now();
    expect(solver.solve([], start + 50).status).toBe('timeout');
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

import { dotRows } from './scale.helper';

describe('dotRows', () => {
  const rows = (...marks: number[]) =>
    dotRows(marks.map((mark) => ({ mark }))).map((row) =>
      row.map(({ mark }) => mark)
    );

  it('puts a dot in the lowest row where it touches no other', () => {
    expect(rows(82, 38, 77, 64, 78, 71, 91, 81)).toEqual([
      [38, 64, 71, 77, 81, 91],
      [78, 82],
    ]);
    expect(rows(75, 75, 75)).toEqual([[75], [75], [75]]);
    expect(rows()).toEqual([]);
  });

  it('stacks marks below 40, which all sit at the start of the scale', () => {
    expect(rows(0, 20, 39, 43, 44)).toEqual([[0, 44], [20], [39], [43]]);
  });
});

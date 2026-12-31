import { dotRows } from './scale.helper';

describe('dotRows', () => {
  const rows = (...marks: number[]) =>
    Array.from(dotRows(marks.map((mark) => ({ mark }))), ([dot, row]) => [
      dot.mark,
      row,
    ]);

  it('puts a dot in the lowest row where it touches no other', () => {
    expect(rows(82, 38, 77, 64, 78, 71, 91, 81)).toEqual([
      [38, 0],
      [64, 0],
      [71, 0],
      [77, 0],
      [78, 1],
      [81, 0],
      [82, 1],
      [91, 0],
    ]);
    expect(rows(75, 75, 75)).toEqual([
      [75, 0],
      [75, 1],
      [75, 2],
    ]);
    expect(rows()).toEqual([]);
  });

  it('stacks marks below 40, which all sit at the start of the scale', () => {
    expect(rows(0, 20, 39, 43, 44)).toEqual([
      [0, 0],
      [20, 1],
      [39, 2],
      [43, 3],
      [44, 0],
    ]);
  });
});

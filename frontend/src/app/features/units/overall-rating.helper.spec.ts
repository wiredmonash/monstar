import { overallRatingOf } from './overall-rating.helper';

describe('overallRatingOf', () => {
  const unit = (
    reviews: number,
    avgOverallRating: number,
    betterHandbookRatings?: number[]
  ) => ({
    reviews: Array<string>(reviews).fill('id'),
    avgOverallRating,
    betterHandbookRatings,
  });

  it('counts the reviews of both sites alike', () => {
    expect(overallRatingOf(unit(3, 4.5, [2]))).toEqual({
      count: 4,
      average: 3.875,
    });
    expect(overallRatingOf(unit(0, 0, [4, 5]))).toEqual({
      count: 2,
      average: 4.5,
    });
  });

  it('keeps the MonSTAR rating of a unit without reviews elsewhere', () => {
    expect(overallRatingOf(unit(3, 4.2))).toEqual({ count: 3, average: 4.2 });
    expect(overallRatingOf(unit(0, 0))).toEqual({ count: 0, average: 0 });
  });

  it('gives a whole number when the average is one', () => {
    expect(overallRatingOf(unit(11, 49 / 11, [1, 2])).average).toBe(4);
  });
});

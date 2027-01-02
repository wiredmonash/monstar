import { countText, overallRatingOf } from './overall-rating.helper';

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
      reviewCount: 4,
      average: 3.875,
    });
    expect(overallRatingOf(unit(0, 0, [4, 5]))).toEqual({
      count: 2,
      reviewCount: 2,
      average: 4.5,
    });
  });

  it('counts a quick rating like a review, but not as one', () => {
    const quickRatings = [2, 3];
    expect(overallRatingOf({ ...unit(1, 4, [5]), quickRatings })).toEqual({
      count: 4,
      reviewCount: 2,
      average: 3.5,
    });
    expect(overallRatingOf({ ...unit(0, 0), quickRatings })).toEqual({
      count: 2,
      reviewCount: 0,
      average: 2.5,
    });
  });

  it('keeps the MonSTAR rating of a unit without reviews elsewhere', () => {
    expect(overallRatingOf(unit(3, 4.2)).average).toBe(4.2);
    expect(overallRatingOf(unit(0, 0)).average).toBe(0);
  });

  it('gives a whole number when the average is one', () => {
    expect(overallRatingOf(unit(11, 49 / 11, [1, 2])).average).toBe(4);
  });
});

describe('countText', () => {
  it('names ratings only when some came without a review', () => {
    expect(countText(0, 0)).toBe('No reviews');
    expect(countText(1, 1)).toBe('1 review');
    expect(countText(4, 4)).toBe('4 reviews');
    expect(countText(1, 0)).toBe('1 rating');
    expect(countText(4, 0)).toBe('4 ratings');
    expect(countText(6, 1)).toBe('6 ratings, 1 review');
  });
});

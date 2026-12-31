import { Review, ReviewService } from '@domains/academics/reviews';
import { TagManager, Unit } from '@domains/academics/units';
import { User, UserService } from '@domains/identity/users';
import CacheProvider from '@infrastructure/cache/cache';

const taggedUnits = async () =>
  (await Unit.find({ tags: 'most-reviews' })).map((unit) => unit.unitCode);

describe(TagManager.name, () => {
  describe(TagManager.updateMostReviewsTag.name, () => {
    it('should move the tag to the unit with the most reviews', async () => {
      // arrange
      const [top] = await Review.aggregate([
        { $group: { _id: '$unit', reviewCount: { $sum: 1 } } },
        { $sort: { reviewCount: -1 } },
        { $limit: 1 },
      ]);
      const stale = await Unit.findOne({ _id: { $ne: top._id } });
      await Unit.updateOne({ _id: stale!._id }, { tags: ['most-reviews'] });
      // act
      await TagManager.updateMostReviewsTag(1);
      // assert
      const tagged = await Unit.find({ tags: 'most-reviews' });
      expect(tagged).toHaveLength(1);
      const reviewCount = await Review.countDocuments({ unit: tagged[0]._id });
      expect(reviewCount).toEqual(top.reviewCount);
    });

    it('should leave no unit tagged when none reaches the threshold', async () => {
      // arrange
      const unit = await Unit.findOne({});
      await Unit.updateOne({ _id: unit!._id }, { tags: ['most-reviews'] });
      // act
      await TagManager.updateMostReviewsTag(10_000);
      // assert
      expect(await Unit.countDocuments({ tags: 'most-reviews' })).toEqual(0);
    });

    it('should clear the home page list only when the tag moves', async () => {
      const invalidate = vi.spyOn(CacheProvider, 'invalidate');
      await Unit.updateMany({}, { $pull: { tags: 'most-reviews' } });

      await TagManager.updateMostReviewsTag(1);
      expect(invalidate).toHaveBeenCalledWith('units:popular-cards');

      invalidate.mockClear();
      await TagManager.updateMostReviewsTag(1);
      expect(invalidate).not.toHaveBeenCalled();
    });

    it('should give a tie to the same unit every time', async () => {
      // arrange
      const units = await Unit.find({}).sort({ _id: 1 }).limit(2);
      await Review.deleteMany({});
      await Review.collection.insertMany([
        { unit: units[1]._id },
        { unit: units[0]._id },
      ]);
      // act
      await TagManager.updateMostReviewsTag(1);
      // assert
      expect(await taggedUnits()).toEqual([units[0].unitCode]);
    });
  });

  describe('when reviews change', () => {
    const rating = {
      title: 'Solid unit',
      semester: 'First semester',
      year: 2026,
      overallRating: 4,
      relevancyRating: 4,
      facultyRating: 4,
      contentRating: 4,
      description: 'Worth taking',
    };

    /** Tags the leader, then gives another unit just as many reviews. */
    const seedCloseSecond = async () => {
      await TagManager.updateMostReviewsTag(1);
      const leader = (await Unit.findOne({ tags: 'most-reviews' }))!;
      const second = (await Unit.findOne({ unitCode: 'fit2095' }))!;
      expect(leader.unitCode).not.toEqual(second.unitCode);

      const reviews = await Review.countDocuments({ unit: leader._id });
      await Review.deleteMany({ unit: second._id });
      await Review.collection.insertMany(
        Array.from({ length: reviews }, () => ({ ...rating, unit: second._id }))
      );
      const author = await User.create({
        email: 'test0001@student.monash.edu',
        username: 'tagger',
      });
      return { leader, second, author };
    };

    it('should tag the unit whose new review puts it in front', async () => {
      const { second, author } = await seedCloseSecond();

      await ReviewService.createReview('fit2095', {
        ...rating,
        author: author._id,
      });

      expect(await taggedUnits()).toEqual([second.unitCode]);
    });

    it('should save the review when the home page list cannot be cleared', async () => {
      const { second, author } = await seedCloseSecond();
      vi.spyOn(CacheProvider, 'invalidate').mockRejectedValueOnce(
        new Error('redis down')
      );

      await ReviewService.createReview('fit2095', {
        ...rating,
        author: author._id,
      });

      expect(await taggedUnits()).toEqual([second.unitCode]);
    });

    it.each(['review', 'account'])(
      'should tag the old leader again when the %s is deleted',
      async (deleted) => {
        const { leader, second, author } = await seedCloseSecond();
        const review = await ReviewService.createReview('fit2095', {
          ...rating,
          author: author._id,
        });
        await Review.deleteOne({ unit: second._id, author: null });

        if (deleted === 'review')
          await ReviewService.deleteReview(review._id, author._id);
        else
          await UserService.deleteUser(
            author._id.toString(),
            author._id.toString()
          );

        expect(await taggedUnits()).toEqual([leader.unitCode]);
      }
    );
  });
});

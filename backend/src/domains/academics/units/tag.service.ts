import Review from '@domains/academics/reviews/review.model';
import CacheProvider from '@infrastructure/cache/cache';

import Unit from './unit.model';

class TagManager {
  /**
   * Move the `most-reviews` tag to the unit with the most reviews, provided it
   * has at least `threshold` of them. Otherwise no unit keeps the tag. On a tie
   * the unit added first wins, so the tag does not jump between equal units.
   */
  static async updateMostReviewsTag(threshold = 10) {
    try {
      const [top] = await Review.aggregate([
        { $group: { _id: '$unit', reviewCount: { $sum: 1 } } },
        {
          $unionWith: {
            coll: Unit.collection.name,
            pipeline: [
              { $match: { betterHandbookRatings: { $exists: true } } },
              {
                $project: { reviewCount: { $size: '$betterHandbookRatings' } },
              },
            ],
          },
        },
        { $group: { _id: '$_id', reviewCount: { $sum: '$reviewCount' } } },
        { $match: { reviewCount: { $gte: threshold } } },
        { $sort: { reviewCount: -1, _id: 1 } },
        { $limit: 1 },
      ]);

      const topId = top?._id ?? null;

      // Usually the same unit still leads, and neither update matches anything.
      // No transaction: it would lock the unit while other requests wait for
      // the one database connection.
      const untagged = await Unit.updateMany(
        { tags: 'most-reviews', _id: { $ne: topId } },
        { $pull: { tags: 'most-reviews' } }
      );
      const tagged = await Unit.updateOne(
        { _id: topId, tags: { $ne: 'most-reviews' } },
        { $addToSet: { tags: 'most-reviews' } }
      );
      // The home page shows the tag from this list
      if (untagged.modifiedCount || tagged.modifiedCount)
        await CacheProvider.invalidate('units:popular-cards');
    } catch (error) {
      console.error(`[TagManager] Update failed: ${error}`);
    }
  }
}

export default TagManager;

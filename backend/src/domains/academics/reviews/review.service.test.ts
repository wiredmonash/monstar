import mongoose, { Types } from 'mongoose';

import { Error409Conflict } from '@shared/errors/errors';
import ReviewRepository from '@domains/academics/reviews/review.repository';
import { Review, ReviewService } from '@domains/academics/reviews';
import { Unit } from '@domains/academics/units';
import { User, UserRepository } from '@domains/identity/users';
import NotificationService from '@domains/identity/notifications/notification.service';

vi.mock('@domains/identity/notifications/notification.service');

describe(ReviewService.name, () => {
  afterEach(() => vi.clearAllMocks());

  /* -------------------------------- Retrieval ------------------------------- */

  describe(ReviewService.fetchByUnit.name, () => {
    it('should return correct reviews from the chosen unit', async () => {
      const reviews = await ReviewService.fetchByUnit('fit1049');

      const controlUnit = (await Unit.findOne({ unitCode: 'fit1049' }))!;
      const controlReviews = await Review.find({ unit: controlUnit._id });

      expect(reviews.map((r) => r.toObject())).toEqual(
        controlReviews.map((r) => r.toObject())
      );
    });
  });

  describe(ReviewService.fetchByUser.name, () => {
    it('should return the exact reviews that a user has written', async () => {
      const controlUser = (await User.findById('678e359d39d199c3f6b3b44f'))!;
      const controlReviews = new Set(controlUser.reviews.map((r) => r._id));
      const reviews = new Set(
        (await ReviewService.fetchByUser(controlUser._id)).map((r) => r._id)
      );

      expect(controlReviews).toEqual(reviews);
    });
  });

  describe(ReviewService.fetchMostLiked.name, () => {
    it('caps the count at 50 and falls back to 10 for a non-positive count', async () => {
      // Fixtures hold 18 reviews; seed 60 more so the cap is what limits the result
      await mongoose.connection
        .collection('reviews')
        .insertMany(Array.from({ length: 60 }, (_, likes) => ({ likes })));

      expect(await ReviewService.fetchMostLiked(1000)).toHaveLength(50);
      expect(await ReviewService.fetchMostLiked(0)).toHaveLength(10);
    });
  });

  /* -------------------------------- Creation -------------------------------- */

  describe(ReviewService.createReview.name, () => {
    it('should create a new review in the database', async () => {
      // arrange
      const unitCode = 'fit5145';
      const author = '678e359d39d199c3f6b3b44f';
      const unitBeforeReview = (await Unit.findOne({ unitCode: unitCode }))!;

      // act
      const newReview = await ReviewService.createReview(unitCode, {
        title: 'Testing title',
        semester: 'Semester 2',
        grade: 'HD',
        year: 2025,
        overallRating: 5,
        relevancyRating: 5,
        contentRating: 5,
        facultyRating: 5,
        description: 'The quick brown fox jumps over the lazy dog',
        author: new Types.ObjectId(author),
      });

      // assert
      // check if review got stored in unit
      const newReviewId = newReview._id;
      const reviewedUnit = (await Unit.findOne({ unitCode: unitCode }))!;
      const foundReviewId = reviewedUnit.reviews.find((r) =>
        r.equals(newReviewId)
      );
      expect(newReviewId).toEqual(foundReviewId);

      // check if review is in stored in user
      const user = (await User.findById(author))!;
      const reviewIdInUser = user.reviews.find((r) => r.equals(newReviewId));
      expect(newReviewId).toEqual(reviewIdInUser);

      // check if averages are recalculated after review creation
      expect(reviewedUnit.avgOverallRating).toBeGreaterThan(
        unitBeforeReview.avgOverallRating
      );
      expect(reviewedUnit.avgContentRating).toBeGreaterThan(
        unitBeforeReview.avgContentRating
      );
      expect(reviewedUnit.avgFacultyRating).toBeGreaterThan(
        unitBeforeReview.avgFacultyRating
      );
      expect(reviewedUnit.avgRelevancyRating).toBeGreaterThan(
        unitBeforeReview.avgRelevancyRating
      );
    });

    it('should store grade as null when none is provided', async () => {
      const newReview = await ReviewService.createReview('fit5145', {
        title: 'Testing title',
        semester: 'Semester 2',
        year: 2025,
        overallRating: 5,
        relevancyRating: 5,
        contentRating: 5,
        facultyRating: 5,
        description: 'The quick brown fox jumps over the lazy dog',
        author: '678e359d39d199c3f6b3b44f' as unknown as Types.ObjectId,
      });

      const stored = (await Review.findById(newReview._id))!;
      expect(stored.grade).toBeNull();
    });

    describe('with the unique index', () => {
      const author = new Types.ObjectId('678e359d39d199c3f6b3b44f');
      const write = (unitCode: string) =>
        ReviewService.createReview(unitCode, {
          title: 'Testing title',
          semester: 'Semester 2',
          year: 2025,
          overallRating: 5,
          relevancyRating: 5,
          contentRating: 5,
          facultyRating: 5,
          description: 'The quick brown fox jumps over the lazy dog',
          author,
        });

      beforeEach(async () => {
        // The fixtures hold repeat reviews, which would block the index
        await Review.deleteMany({});
        await Review.createIndexes();
      });
      afterEach(() => Review.collection.dropIndexes());

      it('should keep one review when two creates overlap', async () => {
        // Neither request finds the other's review before it saves
        const lookup = vi
          .spyOn(ReviewRepository, 'findByAuthorAndUnit')
          .mockResolvedValue(null);

        const results = await Promise.allSettled([
          write('fit5145'),
          write('fit5145'),
        ]);
        lookup.mockRestore();

        const refused = results.filter((r) => r.status === 'rejected');
        expect(refused.map((r) => r.reason)).toEqual([
          expect.any(Error409Conflict),
        ]);
        const reviews = await Review.find({ author });
        expect(reviews).toHaveLength(1);
        const user = (await User.findById(author))!;
        expect(user.reviews.map(String)).toContain(reviews[0].id);
        const unit = (await Unit.findOne({ unitCode: 'fit5145' }))!;
        expect(
          unit.reviews.filter((r) => r.equals(reviews[0]._id))
        ).toHaveLength(1);
      });

      it('should let one user review two units', async () => {
        await write('fit5145');
        await write('fit1049');

        expect(await Review.countDocuments({ author })).toBe(2);
      });
    });
  });

  /* -------------------------------- Reactions ------------------------------- */

  describe(ReviewService.toggleReaction.name, () => {
    const TEST_REVIEW = '67ace2823004f1f8e6d8f6be';
    const TEST_USER = '679196d09f43c367d007afad';

    it('should give a like reaction to a review', async () => {
      // arrange
      const reviewId = TEST_REVIEW;
      const userId = TEST_USER;
      const reactionType = 'like';
      // act
      const reviewBefore = (await Review.findOne({ _id: reviewId }))!;
      const { review: reviewAfter, reactions } =
        await ReviewService.toggleReaction(reviewId, userId, reactionType);
      // assert
      expect(reviewBefore.likes).toBeLessThan(reviewAfter.likes);
      expect(reactions.liked).toBeTruthy();
      expect(reactions.disliked).not.toBeTruthy();

      expect(NotificationService.createLike).toHaveBeenCalledTimes(1);
    });

    it('should give a dislike reaction to a review', async () => {
      // arrange
      const reviewId = TEST_REVIEW;
      const userId = TEST_USER;
      const reactionType = 'dislike';
      // act
      const reviewBefore = (await Review.findOne({ _id: reviewId }))!;
      const { review: reviewAfter, reactions } =
        await ReviewService.toggleReaction(reviewId, userId, reactionType);
      // assert
      expect(reviewBefore.dislikes).toBeLessThan(reviewAfter.dislikes);
      expect(reactions.disliked).toBeTruthy();
      expect(reactions.liked).not.toBeTruthy();
    });

    it('should give a like and then dislike, exclusively', async () => {
      // arrange
      const reviewId = TEST_REVIEW;
      const userId = TEST_USER;
      const reactionFlow = ['like', 'dislike'] as const;
      // act
      let reviewBefore = (await Review.findOne({ _id: reviewId }))!;
      const { review, reactions } = await ReviewService.toggleReaction(
        reviewId,
        userId,
        reactionFlow[0]
      );
      // assert
      expect(reviewBefore.likes).toBeLessThan(review.likes);
      expect(reactions.liked).toBeTruthy();
      expect(reactions.disliked).not.toBeTruthy();
      // act
      const { likes, dislikes } = reviewBefore;
      reviewBefore = (await Review.findOne({ _id: reviewId }))!;
      expect(reviewBefore.likes).toBe(likes + 1);
      const { review: review2, reactions: reactions2 } =
        await ReviewService.toggleReaction(reviewId, userId, reactionFlow[1]);
      // assert
      expect(review2).toMatchObject({ likes, dislikes: dislikes + 1 });
      // Reload, because the returned counts are computed and not read back
      const stored = await Review.findOne({ _id: reviewId }).lean();
      expect(stored).toMatchObject({ likes, dislikes: dislikes + 1 }); // like should've been removed
      const user = (await User.findById(userId))!;
      expect(user.likedReviews.map(String)).not.toContain(reviewId);
      expect(user.dislikedReviews.map(String)).toContain(reviewId);
      expect(reactions2.disliked).toBeTruthy();
      expect(reactions2.liked).not.toBeTruthy();

      expect(NotificationService.delete).toHaveBeenCalledTimes(1);
    });

    // Runs two reactions that both read the user before either one writes
    const reactOverlapping = async (
      first: 'like' | 'dislike',
      second: 'like' | 'dislike'
    ) => {
      const findById = UserRepository.findById;
      let reads = 0;
      let release = () => {};
      const bothRead = new Promise<void>((resolve) => (release = resolve));
      const spy = vi
        .spyOn(UserRepository, 'findById')
        .mockImplementation(async (id) => {
          const user = await findById(id);
          if (++reads === 2) release();
          await bothRead;
          return user;
        });
      await Promise.all([
        ReviewService.toggleReaction(TEST_REVIEW, TEST_USER, first),
        ReviewService.toggleReaction(TEST_REVIEW, TEST_USER, second),
      ]);
      spy.mockRestore();
    };

    // TEST_REVIEW starts at 0 likes and 0 dislikes, so its counts must equal
    // the reactions its only voter holds
    const readVotes = async () => {
      const [user, review] = await Promise.all([
        User.findById(TEST_USER),
        Review.findById(TEST_REVIEW),
      ]);
      const holds = (ids: Types.ObjectId[]) =>
        ids.filter((id) => id.equals(TEST_REVIEW)).length;
      return {
        counts: [review!.likes, review!.dislikes],
        held: [holds(user!.likedReviews), holds(user!.dislikedReviews)],
      };
    };

    // Two overlapping toggles must end where two separate ones would
    it.each([
      { start: 'none', reaction: 'like', end: [0, 0] },
      { start: 'none', reaction: 'dislike', end: [0, 0] },
      { start: 'like', reaction: 'like', end: [1, 0] },
      { start: 'dislike', reaction: 'dislike', end: [0, 1] },
      { start: 'like', reaction: 'dislike', end: [0, 0] },
      { start: 'dislike', reaction: 'like', end: [0, 0] },
    ] as const)(
      'should count two overlapping $reaction requests correctly, starting from $start',
      async ({ start, reaction, end }) => {
        if (start !== 'none')
          await ReviewService.toggleReaction(TEST_REVIEW, TEST_USER, start);

        await reactOverlapping(reaction, reaction);

        expect(await readVotes()).toEqual({ counts: end, held: end });
      }
    );

    it('should keep one reaction when a like and a dislike overlap', async () => {
      await reactOverlapping('like', 'dislike');

      const { counts, held } = await readVotes();
      expect(counts).toEqual(held);
      expect(counts[0] + counts[1]).toBe(1);
    });

    it('should log a failed notification instead of leaving it unhandled', async () => {
      // arrange
      const failure = new Error('notification failed');
      vi.mocked(NotificationService.createLike).mockRejectedValueOnce(failure);
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      // act
      const { reactions } = await ReviewService.toggleReaction(
        TEST_REVIEW,
        TEST_USER,
        'like'
      );
      // assert
      expect(reactions.liked).toBeTruthy();
      await vi.waitFor(() =>
        expect(logged).toHaveBeenCalledWith(expect.any(String), failure)
      );
      logged.mockRestore();
    });
  });
});

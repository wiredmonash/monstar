import type { FilterQuery, UpdateQuery } from 'mongoose';

import { UnitRepository } from '@domains/academics/units';
import { NotificationService } from '@domains/identity/notifications';
import { UserRepository } from '@domains/identity/users';
import type { Id } from '@shared/types';
import {
  Error400BadRequest,
  Error404NotFound,
  Error409Conflict,
  Error401NotAuthorized,
  Error422Unprocessable,
} from '@shared/errors/errors';

import ReviewRepository from './review.repository';
import type { IReview } from './review.types';

// Longest text a review may hold, in characters as a browser's maxlength counts
// them. The write-review form has the same title and description limits.
const MAX_LENGTHS = { title: 100, description: 5000, semester: 100 };

/**
 * Reject text over its limit. The schema has no maxlength on purpose: it would
 * also refuse any later save() of a longer review from before the limits.
 */
const checkLengths = (
  data: Record<string, unknown>,
  stored?: Pick<IReview, keyof typeof MAX_LENGTHS>
) => {
  for (const [field, max] of Object.entries(MAX_LENGTHS)) {
    const value = data[field];
    // The edit form sends every field, so an old review keeps its longer text
    if (value == null || value === stored?.[field as keyof typeof MAX_LENGTHS])
      continue;
    // Mongoose would turn some objects into text, so only a string can pass
    if (typeof value !== 'string' || value.length > max)
      throw new Error400BadRequest(
        `The review ${field} must be at most ${max} characters of text`
      );
  }
};

class ReviewService {
  /**
   * Fetch all reviews with optional filter
   */
  static fetchAll = async (filter: FilterQuery<IReview> = {}) => {
    return await ReviewRepository.findAll(filter);
  };

  /**
   * Fetch N most liked reviews (capped at 50)
   */
  static fetchMostLiked = async (n = 10) => {
    // Junk (NaN, negative) or 0 (which Mongo treats as "no limit") falls back to the default
    const requested = Math.trunc(n);
    const limit = requested > 0 ? Math.min(requested, 50) : 10;
    return await ReviewRepository.findMostLiked(limit);
  };

  /**
   * Fetch all reviews for a specific unit
   */
  static fetchByUnit = async (unitCode: string) => {
    // Find the unit first
    const unit = await UnitRepository.findOneByUnitcode(unitCode);
    if (!unit) throw new Error404NotFound(`Unit not found`);

    return await ReviewRepository.findByUnitId(unit._id);
  };

  /**
   * Fetch all reviews by a specific user
   */
  static fetchByUser = async (userId: Id) => {
    return await ReviewRepository.findByUserId(userId);
  };

  /**
   * Create a new review for a unit
   */
  static createReview = async (
    unitCode: string,
    reviewData: Partial<IReview> & Pick<IReview, 'author'>
  ) => {
    checkLengths({ ...reviewData });

    const unit = await UnitRepository.findOneByUnitcode(unitCode);
    if (!unit)
      throw new Error404NotFound(`Unit with code ${unitCode} not found in DB`);

    const existingReview = await ReviewRepository.findByAuthorAndUnit(
      reviewData.author,
      unit._id
    );
    if (existingReview) {
      throw new Error409Conflict('You have already reviewed this unit');
    }

    const review = await ReviewRepository.create({
      ...reviewData,
      unit: unit._id,
    });

    await ReviewRepository.addReviewToUnit(unit._id, review._id);
    await ReviewRepository.addReviewToUser(reviewData.author, review._id);
    await this._recalculateUnitAverages(unit._id);

    return review;
  };

  /**
   * Update a review by ID
   */
  static updateReview = async (
    reviewId: Id,
    userId: Id,
    updateData: UpdateQuery<IReview>
  ) => {
    const allowedFields = [
      'title',
      'semester',
      'grade',
      'year',
      'overallRating',
      'relevancyRating',
      'facultyRating',
      'contentRating',
      'description',
    ];
    const hasOnlyAllowedFields = Object.keys(updateData).every((key) =>
      allowedFields.includes(key)
    );
    if (!hasOnlyAllowedFields)
      throw new Error422Unprocessable(
        'Disallowed fields present in update data'
      );

    const review = await ReviewRepository.findById(reviewId);
    if (!review) throw new Error404NotFound('Review not found');

    // Get the requesting user
    const requestingUser = await UserRepository.findById(userId);
    if (!requestingUser)
      throw new Error404NotFound('Requesting user not found');

    // Check authorization (must be author or admin)
    const isAuthor = review.author.toString() === requestingUser._id.toString();
    if (!isAuthor && !requestingUser.admin) {
      throw new Error401NotAuthorized('Unauthorized to update review');
    }

    checkLengths({ ...updateData }, review);

    // Update the review
    const updatedReview = await ReviewRepository.updateById(
      reviewId,
      updateData
    );

    // Recalculate unit averages
    await this._recalculateUnitAverages(review.unit);

    return updatedReview;
  };

  /**
   * Delete a review by ID
   */
  static deleteReview = async (reviewId: Id, userId: Id) => {
    const review = await ReviewRepository.findById(reviewId);
    if (!review) throw new Error404NotFound('Review not found');

    const requestingUser = await UserRepository.findById(userId);
    if (!requestingUser)
      throw new Error404NotFound('Requesting user not found');

    // Check authorization (must be author or admin)
    const isAuthor = review.author.toString() === requestingUser._id.toString();
    const isAdmin = requestingUser.admin;
    if (!isAuthor && !isAdmin) {
      throw new Error401NotAuthorized(
        'You are not authorized to delete this review'
      );
    }

    const unitId = review.unit;

    await ReviewRepository.deleteById(reviewId);
    await ReviewRepository.removeReviewFromUser(review.author, reviewId);
    await ReviewRepository.removeReviewFromUnit(unitId, reviewId);
    await this._recalculateUnitAverages(unitId);
  };

  /**
   * Toggle like/dislike reaction on a review
   *
   * NOTE: NotificationService calls are not awaited, we let those happen in the
   * background to make this faster.
   */
  static toggleReaction = async (
    reviewId: Id,
    userId: Id,
    reactionType: string
  ) => {
    const [user, review] = await Promise.all([
      UserRepository.findById(userId),
      ReviewRepository.findById(reviewId),
    ]);
    if (!review) throw new Error404NotFound('Review not found');
    if (!user) throw new Error404NotFound('User not found');

    const strReviewId = review._id.toString();
    const hasLiked = user.likedReviews
      .map((id) => id.toString())
      .includes(strReviewId);
    const hasDisliked = user.dislikedReviews
      .map((id) => id.toString())
      .includes(strReviewId);

    const operations = [];

    let likesDelta = 0;
    let dislikesDelta = 0;
    let finalHasLiked = hasLiked;
    let finalHasDisliked = hasDisliked;

    if (reactionType === 'like') {
      if (hasLiked) {
        // Action: Un-Like
        operations.push(ReviewRepository.decrementLikes(reviewId));
        operations.push(UserRepository.removeLikedReview(userId, reviewId));

        void NotificationService.delete(review.author, reviewId);

        likesDelta = -1;
        finalHasLiked = false;
      } else {
        // Action: Like
        operations.push(ReviewRepository.incrementLikes(reviewId));
        operations.push(UserRepository.addLikedReview(userId, reviewId));

        void NotificationService.createLike(user, review);

        likesDelta = 1;
        finalHasLiked = true;

        if (hasDisliked) {
          // If previously disliked, remove dislike
          operations.push(ReviewRepository.decrementDislikes(reviewId));
          operations.push(
            UserRepository.removeDislikedReview(userId, reviewId)
          );
          dislikesDelta = -1;
          finalHasDisliked = false;
        }
      }
    } else if (reactionType === 'dislike') {
      if (hasDisliked) {
        // Action: Un-Dislike
        operations.push(ReviewRepository.decrementDislikes(reviewId));
        operations.push(UserRepository.removeDislikedReview(userId, reviewId));

        dislikesDelta = -1;
        finalHasDisliked = false;
      } else {
        // Action: Dislike
        operations.push(ReviewRepository.incrementDislikes(reviewId));
        operations.push(UserRepository.addDislikedReview(userId, reviewId));

        dislikesDelta = 1;
        finalHasDisliked = true;

        if (hasLiked) {
          // if previously liked, remove like
          operations.push(ReviewRepository.decrementLikes(reviewId));
          operations.push(UserRepository.removeLikedReview(userId, reviewId));

          void NotificationService.delete(review.author, reviewId);

          likesDelta = -1;
          finalHasLiked = false;
        }
      }
    }

    await Promise.all(operations);

    return {
      review: {
        ...review.toObject(),
        likes: review.likes + likesDelta,
        dislikes: review.dislikes + dislikesDelta,
      },
      reactions: {
        liked: finalHasLiked,
        disliked: finalHasDisliked,
      },
    };
  };

  /**
   * Private helper to recalculate and update unit rating averages
   */
  static _recalculateUnitAverages = async (unitId: Id) => {
    const allReviews = await ReviewRepository.findByUnitId(unitId);

    const avgOverallRating = allReviews.length
      ? allReviews.reduce((sum, rev) => sum + rev.overallRating, 0) /
        allReviews.length
      : 0;
    const avgContentRating = allReviews.length
      ? allReviews.reduce((sum, rev) => sum + rev.contentRating, 0) /
        allReviews.length
      : 0;
    const avgFacultyRating = allReviews.length
      ? allReviews.reduce((sum, rev) => sum + rev.facultyRating, 0) /
        allReviews.length
      : 0;
    const avgRelevancyRating = allReviews.length
      ? allReviews.reduce((sum, rev) => sum + rev.relevancyRating, 0) /
        allReviews.length
      : 0;

    await UnitRepository.updateOneByUnitcode(unitId, {
      avgOverallRating,
      avgContentRating,
      avgFacultyRating,
      avgRelevancyRating,
    });
  };
}

export default ReviewService;

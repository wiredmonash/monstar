import type { FilterQuery, Types, UpdateQuery } from 'mongoose';

import { TagManager, UnitRepository } from '@domains/academics/units';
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

// Nothing awaits background notification work, so a failure must be handled here
const logFailure = async (task: Promise<unknown>) => {
  try {
    await task;
  } catch (error) {
    console.error('[ReviewService] Notification update failed:', error);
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

    // An access token outlives a deleted account by up to 15 minutes
    const author = await UserRepository.findById(reviewData.author);
    if (!author) throw new Error404NotFound('User not found');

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
    await TagManager.updateMostReviewsTag(1);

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
    await TagManager.updateMostReviewsTag(1);
  };

  /**
   * Toggle like/dislike reaction on a review
   *
   * The user's own likes and dislikes decide what happened: one atomic update
   * changes them, and the counts move only by what that update changed.
   *
   * NOTE: NotificationService calls are not awaited, we let those happen in the
   * background to make this faster.
   */
  static toggleReaction = async (
    reviewId: Id,
    userId: Id,
    reactionType: 'like' | 'dislike'
  ) => {
    const review = await ReviewRepository.findById(reviewId);
    if (!review) throw new Error404NotFound('Review not found');

    const isLike = reactionType === 'like';
    const includesReview = (ids: Types.ObjectId[]) =>
      ids.some((id) => id.equals(review._id));

    let before;
    let removing = false;
    // No update means an overlapping request from this user got in first, so
    // read again and toggle what it left
    while (!before) {
      const user = await UserRepository.findById(userId);
      if (!user) throw new Error404NotFound('User not found');

      removing = includesReview(
        isLike ? user.likedReviews : user.dislikedReviews
      );
      before = removing
        ? await UserRepository.removeReaction(userId, reviewId, reactionType)
        : await UserRepository.addReaction(userId, reviewId, reactionType);
    }

    const hadLiked = includesReview(before.likedReviews);
    const hadDisliked = includesReview(before.dislikedReviews);
    // Adding either reaction drops the other
    const liked = isLike ? !removing : removing && hadLiked;
    const disliked = isLike ? removing && hadDisliked : !removing;

    const updatedReview = await ReviewRepository.changeReactionCounts(
      reviewId,
      Number(liked) - Number(hadLiked),
      Number(disliked) - Number(hadDisliked)
    );
    if (!updatedReview) throw new Error404NotFound('Review not found');

    if (liked && !hadLiked)
      void logFailure(NotificationService.createLike(before, updatedReview));
    if (hadLiked && !liked)
      void logFailure(NotificationService.delete(before, updatedReview));

    return {
      review: updatedReview.toObject(),
      reactions: { liked, disliked },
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

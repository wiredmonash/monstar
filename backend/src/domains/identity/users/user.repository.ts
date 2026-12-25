import type { Id } from '@shared/types';

import User from './user.model';
import type { IUser } from './user.types';

class UserRepository {
  /* -------------------------------- Retrieval ------------------------------- */

  /**
   * Find a user by ID
   */
  static async findById(userId: Id) {
    return await User.findById(userId);
  }

  /**
   * Find a user by email or google id
   */
  static async findByEmailOrGoogleId(email: string, googleId: string) {
    return await User.findOne({
      $or: [{ email: email }, { googleID: googleId }],
    });
  }

  /**
   * Find a user by username (public profile fields only)
   */
  static async findByUsername(username: string) {
    return await User.findOne({ username }, 'username profileImg');
  }

  /**
   * Find all users
   */
  static async findAll() {
    return await User.find({});
  }

  /* -------------------------------- Creation -------------------------------- */

  /**
   * Create a user
   */
  static async create(userData: Partial<IUser>) {
    const user = new User(userData);
    return await user.save();
  }

  /* ------------------------------ Modification ------------------------------ */

  /**
   * Update user's profile image
   */
  static async updateProfileImage(userId: Id, profileImgUrl: string) {
    return await User.findByIdAndUpdate(
      userId,
      { profileImg: profileImgUrl },
      { new: true }
    );
  }

  /* ----------------------------- Authentication ----------------------------- */

  /**
   * Update the refresh token of a user
   */
  static async updateRefreshToken(
    userId: Id,
    hashedToken: string,
    expiry: Date | number
  ) {
    return await User.findByIdAndUpdate(
      userId,
      {
        refreshToken: hashedToken,
        refreshTokenExpires: expiry,
      },
      { new: true }
    );
  }

  /**
   * Find a user by their hashed refresh token
   */
  static async findByHashedRefreshToken(hashedRefreshToken: string) {
    return await User.findOne({
      refreshToken: hashedRefreshToken,
      refreshTokenExpires: { $gt: Date.now() },
    });
  }

  /**
   * Unsets the refreshToken and expiry fields
   */
  static async invalidateRefreshToken(userId: Id) {
    return await User.findByIdAndUpdate(userId, {
      $unset: { refreshToken: 1, refreshTokenExpires: 1 },
    });
  }

  /* --------------------------------- Removal -------------------------------- */

  /**
   * Delete a user by ID.
   *
   * NOTE: uses findOneAndDelete so the user model's deletion-cascade hook fires
   * (removes the user's reviews, notifications, avatar and reaction counts).
   */
  static async deleteById(userId: Id) {
    return await User.findOneAndDelete({ _id: userId });
  }

  /* -------------------------------- Reactions ------------------------------- */

  /**
   * Add a like or dislike and drop the opposite one, unless the user already
   * reacted this way. Returns the user as they were before, or null when
   * nothing changed.
   */
  static async addReaction(
    userId: Id,
    reviewId: Id,
    reactionType: 'like' | 'dislike'
  ) {
    const [added, dropped] =
      reactionType === 'like'
        ? ['likedReviews', 'dislikedReviews']
        : ['dislikedReviews', 'likedReviews'];
    return await User.findOneAndUpdate(
      { _id: userId, [added]: { $ne: reviewId } },
      { $addToSet: { [added]: reviewId }, $pull: { [dropped]: reviewId } }
    );
  }

  /**
   * Remove a like or dislike, if the user still has it. Returns the user as
   * they were before, or null when nothing changed.
   */
  static async removeReaction(
    userId: Id,
    reviewId: Id,
    reactionType: 'like' | 'dislike'
  ) {
    const removed =
      reactionType === 'like' ? 'likedReviews' : 'dislikedReviews';
    return await User.findOneAndUpdate(
      { _id: userId, [removed]: reviewId },
      { $pull: { [removed]: reviewId } }
    );
  }

  /**
   * Remove every user's like or dislike of a review
   */
  static async removeReviewReactions(reviewId: Id) {
    return await User.updateMany(
      { $or: [{ likedReviews: reviewId }, { dislikedReviews: reviewId }] },
      { $pull: { likedReviews: reviewId, dislikedReviews: reviewId } }
    );
  }

  /* ------------------------------ Notifications ----------------------------- */

  /**
   * Add a notification to user's notifications array
   */
  static async addNotification(userId: Id, notificationId: Id) {
    return await User.findByIdAndUpdate(
      userId,
      { $addToSet: { notifications: notificationId } },
      { new: true }
    );
  }

  /**
   * Remove a notification from user's notifications array
   */
  static async removeNotification(userId: Id, notificationId: Id) {
    return await User.findByIdAndUpdate(
      userId,
      { $pull: { notifications: notificationId } },
      { new: true }
    );
  }

  /**
   * Remove several notifications from user's notifications array
   */
  static async removeNotifications(userId: Id, notificationIds: Id[]) {
    return await User.findByIdAndUpdate(userId, {
      $pull: { notifications: { $in: notificationIds } },
    });
  }
}

export default UserRepository;

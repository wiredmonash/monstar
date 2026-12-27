import type { Types } from 'mongoose';

import type { Id } from '@shared/types';

import User, { restoreUser, softDeleteUser } from './user.model';
import type { IUser } from './user.types';

class UserRepository {
  /* -------------------------------- Retrieval ------------------------------- */

  /**
   * Find a user by ID (skips deleted accounts)
   */
  static async findById(userId: Id) {
    return await User.findOne({ _id: userId, deletedAt: null });
  }

  static async exists(userId: Id) {
    return (await User.exists({ _id: userId, deletedAt: null })) !== null;
  }

  /**
   * Find a user by email or google id, deleted accounts included so signing
   * in can restore them
   */
  static async findByEmailOrGoogleId(email: string, googleId: string) {
    return await User.findOne({
      $or: [{ email: email }, { googleID: googleId }],
    });
  }

  /**
   * Find a user by username (public profile fields only; skips deleted accounts)
   */
  static async findByUsername(username: string) {
    return await User.findOne(
      { username, deletedAt: null },
      'username profileImg'
    );
  }

  /**
   * Whether any account holds the username, deleted ones included so a
   * restore never meets a duplicate
   */
  static async usernameTakenByOther(username: string, userId: Id) {
    return !!(await User.exists({ username, _id: { $ne: userId } }));
  }

  /**
   * Find all users (skips deleted accounts)
   */
  static async findAll() {
    return await User.find({ deletedAt: null });
  }

  /**
   * Find accounts deleted at or before the given date
   */
  static async findDeletedBefore(date: Date) {
    return await User.find({ deletedAt: { $ne: null, $lte: date } });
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
      deletedAt: null,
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
   * Soft-delete a user: hides the account and its reviews until restore or purge
   */
  static async softDeleteById(userId: Types.ObjectId) {
    return await softDeleteUser(userId);
  }

  /**
   * Restore a soft-deleted user and their reviews
   */
  static async restoreById(userId: Types.ObjectId) {
    return await restoreUser(userId);
  }

  /**
   * Delete a soft-deleted user for good. One who came back since the purge
   * listed them is left alone.
   *
   * NOTE: uses findOneAndDelete so the user model's deletion-cascade hook fires
   * (removes the user's reviews, marks, course plans, notifications, avatar and
   * reaction counts).
   */
  static async deleteById(userId: Id) {
    return await User.findOneAndDelete({
      _id: userId,
      deletedAt: { $ne: null },
    });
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
}

export default UserRepository;

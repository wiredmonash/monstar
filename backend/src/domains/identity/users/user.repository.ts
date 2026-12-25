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
   * Add a session for a device that signed in, keeping the 10 used most recently
   */
  static async addSession(userId: Id, tokenHash: string, expires: Date) {
    return await User.updateOne(
      { _id: userId },
      {
        $push: {
          sessions: {
            $each: [{ tokenHash, expires }],
            $sort: { expires: 1 },
            $slice: -10,
          },
        },
      }
    );
  }

  /**
   * Swap a session's token for the next one. One atomic update, so of two
   * overlapping calls only one swaps. Returns null if the token is not current.
   */
  static async rotateSession(
    tokenHash: string,
    nextTokenHash: string,
    expires: Date
  ) {
    const now = new Date();
    return await User.findOneAndUpdate(
      { sessions: { $elemMatch: { tokenHash, expires: { $gt: now } } } },
      {
        $set: {
          'sessions.$.tokenHash': nextTokenHash,
          'sessions.$.previousHash': tokenHash,
          'sessions.$.rotatedAt': now,
          'sessions.$.expires': expires,
        },
      }
    );
  }

  /**
   * Move a sign-in from before `sessions` existed into a session, with its
   * next token. Returns null if no account holds the token.
   */
  static async moveOldSession(
    tokenHash: string,
    nextTokenHash: string,
    expires: Date
  ) {
    const now = new Date();
    return await User.findOneAndUpdate(
      { refreshToken: tokenHash, refreshTokenExpires: { $gt: now } },
      {
        $push: {
          sessions: {
            tokenHash: nextTokenHash,
            previousHash: tokenHash,
            rotatedAt: now,
            expires,
          },
        },
        $unset: { refreshToken: 1, refreshTokenExpires: 1 },
      }
    );
  }

  /**
   * Find the user whose session replaced this token after the given time
   */
  static async findByReplacedToken(tokenHash: string, since: Date) {
    return await User.findOne({
      sessions: {
        $elemMatch: { previousHash: tokenHash, rotatedAt: { $gt: since } },
      },
    });
  }

  /**
   * End the session that uses this token or has just replaced it
   */
  static async endSession(tokenHash: string) {
    await User.updateOne(
      {
        $or: [
          { 'sessions.tokenHash': tokenHash },
          { 'sessions.previousHash': tokenHash },
        ],
      },
      {
        $pull: {
          sessions: { $or: [{ tokenHash }, { previousHash: tokenHash }] },
        },
      }
    );
    await User.updateOne(
      { refreshToken: tokenHash },
      { $unset: { refreshToken: 1, refreshTokenExpires: 1 } }
    );
  }

  /**
   * End every session of a user
   */
  static async endAllSessions(userId: Id) {
    return await User.updateOne(
      { _id: userId },
      { $unset: { sessions: 1, refreshToken: 1, refreshTokenExpires: 1 } }
    );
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
   * Add a review to user's liked reviews
   */
  static async addLikedReview(userId: Id, reviewId: Id) {
    return await User.findByIdAndUpdate(
      userId,
      { $addToSet: { likedReviews: reviewId } },
      { new: true }
    );
  }

  /**
   * Remove a review from user's liked reviews
   */
  static async removeLikedReview(userId: Id, reviewId: Id) {
    return await User.findByIdAndUpdate(
      userId,
      { $pull: { likedReviews: reviewId } },
      { new: true }
    );
  }

  /**
   * Add a review to user's disliked reviews
   */
  static async addDislikedReview(userId: Id, reviewId: Id) {
    return await User.findByIdAndUpdate(
      userId,
      { $addToSet: { dislikedReviews: reviewId } },
      { new: true }
    );
  }

  /**
   * Remove a review from user's disliked reviews
   */
  static async removeDislikedReview(userId: Id, reviewId: Id) {
    return await User.findByIdAndUpdate(
      userId,
      { $pull: { dislikedReviews: reviewId } },
      { new: true }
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

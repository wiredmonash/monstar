import mongoose from 'mongoose';

import Review from '@domains/academics/reviews/review.model';
import Unit from '@domains/academics/units/unit.model';
import { leaveGroups } from '@domains/freeTime/group.model';
import type { Id } from '@shared/types';

import User, { deletedReviews, unitAverages } from './user.model';
import type { IUser, SessionKey } from './user.types';

class UserRepository {
  /* -------------------------------- Retrieval ------------------------------- */

  /**
   * Find a user by ID
   */
  static async findById(userId: Id) {
    return await User.findOne({ _id: userId, deletedAt: null });
  }

  static async exists(userId: Id) {
    return (await User.exists({ _id: userId, deletedAt: null })) !== null;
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
    return await User.findOne(
      { username, deletedAt: null },
      'username profileImg'
    );
  }

  static async usernameTakenByOther(username: string, userId: Id) {
    return (await User.exists({ username, _id: { $ne: userId } })) !== null;
  }

  /**
   * Find all users
   */
  static async findAll() {
    return await User.find({ deletedAt: null });
  }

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

  static async addSession(
    userId: Id,
    sessionId: string,
    tokenHash: string,
    expires: Date
  ) {
    return await User.updateOne(
      { _id: userId },
      {
        $push: {
          sessions: {
            $each: [{ sessionId, tokenHash, expires }],
            $sort: { expires: 1 },
            $slice: -10,
          },
        },
        $unset: { refreshToken: 1, refreshTokenExpires: 1 },
      }
    );
  }

  static async rotateSession(
    session: SessionKey,
    tokenHash: string,
    nextTokenHash: string,
    expires: Date
  ) {
    const now = new Date();
    return await User.findOneAndUpdate(
      this.withSession(session, { tokenHash, expires: { $gt: now } }),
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

  static async moveOldSession(
    sessionId: string,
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
            $each: [
              {
                sessionId,
                tokenHash: nextTokenHash,
                previousHash: tokenHash,
                rotatedAt: now,
                expires,
              },
            ],
            $sort: { expires: 1 },
            $slice: -10,
          },
        },
        $unset: { refreshToken: 1, refreshTokenExpires: 1 },
      }
    );
  }

  static async findByReplacedToken(
    session: SessionKey,
    tokenHash: string,
    since: Date
  ) {
    return await User.findOne(
      this.withSession(session, {
        previousHash: tokenHash,
        rotatedAt: { $gt: since },
      })
    );
  }

  static async endSession(session: SessionKey) {
    return await User.updateOne(this.withSession(session), {
      $pull: { sessions: { sessionId: session.sessionId } },
    });
  }

  static async endOldSession(tokenHash: string) {
    return await User.updateOne(
      { refreshToken: tokenHash },
      { $unset: { refreshToken: 1, refreshTokenExpires: 1 } }
    );
  }

  static async endAllSessions(userId: Id) {
    return await User.updateOne(
      { _id: userId },
      { $unset: { sessions: 1, refreshToken: 1, refreshTokenExpires: 1 } }
    );
  }

  private static withSession(
    { userId, sessionId }: SessionKey,
    conditions: Record<string, string | { $gt: Date }> = {}
  ) {
    return {
      ...(userId && { _id: userId }),
      sessions: { $elemMatch: { sessionId, ...conditions } },
    };
  }

  /* --------------------------------- Removal -------------------------------- */

  static async softDeleteById(userId: mongoose.Types.ObjectId) {
    await mongoose.connection.transaction(async (session) => {
      const reviews = await Review.collection
        .find({ author: userId }, { session })
        .toArray();
      if (reviews.length) {
        await deletedReviews().insertMany(reviews, { session });
        await Review.deleteMany({ author: userId }, { session });
      }
      for (const { _id, unit } of reviews) {
        await Unit.updateOne(
          { _id: unit },
          { $pull: { reviews: _id }, $set: await unitAverages(unit, session) },
          { session }
        );
      }
      await leaveGroups(userId, {}, session);
      await User.updateOne(
        { _id: userId },
        {
          $set: { deletedAt: new Date() },
          $unset: { sessions: 1, refreshToken: 1, refreshTokenExpires: 1 },
        },
        { session }
      );
      await this.recountUnitsRatedBy(userId, session);
    });
    await leaveGroups(userId);
  }

  static async restoreById(userId: mongoose.Types.ObjectId) {
    await mongoose.connection.transaction(async (session) => {
      const reviews = await deletedReviews()
        .find({ author: userId }, { session })
        .toArray();
      if (reviews.length) {
        await Review.collection.insertMany(reviews, { session });
        await deletedReviews().deleteMany({ author: userId }, { session });
      }
      for (const { _id, unit } of reviews) {
        await Unit.updateOne(
          { _id: unit },
          {
            $addToSet: { reviews: _id },
            $set: await unitAverages(unit, session),
          },
          { session }
        );
      }
      await User.updateOne({ _id: userId }, { deletedAt: null }, { session });
      await this.recountUnitsRatedBy(userId, session);
    });
  }

  /**
   * Delete a user by ID.
   *
   * NOTE: uses findOneAndDelete so the user model's deletion-cascade hook fires
   * (removes the user's reviews, notifications, avatar and reaction counts).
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

  static async removeReviewReactions(reviewId: Id) {
    return await User.updateMany(
      { $or: [{ likedReviews: reviewId }, { dislikedReviews: reviewId }] },
      { $pull: { likedReviews: reviewId, dislikedReviews: reviewId } }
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

  /* ------------------------------ Quick ratings ----------------------------- */

  static async setQuickRating(userId: Id, unitCode: string, stars: number) {
    const path = `quickRatings.${unitCode}`;
    await User.updateOne(
      { _id: userId },
      stars === 0 ? { $unset: { [path]: 1 } } : { $set: { [path]: stars } },
      { runValidators: true }
    );
    return await this.recountQuickRatings(unitCode);
  }

  private static async recountUnitsRatedBy(
    userId: Id,
    session: mongoose.ClientSession
  ) {
    const user = await User.findById(userId, 'quickRatings', { session });
    for (const unitCode of user?.quickRatings?.keys() ?? [])
      await this.recountQuickRatings(unitCode, session);
  }

  private static async recountQuickRatings(
    unitCode: string,
    session?: mongoose.ClientSession
  ) {
    const stars = `quickRatings.${unitCode}`;
    const [rated] = await User.aggregate<{ quickRatings: number[] }>(
      [
        { $match: { [stars]: { $exists: true }, deletedAt: null } },
        { $sort: { [stars]: 1 } },
        { $group: { _id: null, quickRatings: { $push: `$${stars}` } } },
      ],
      { session }
    );
    await Unit.updateOne(
      { unitCode },
      rated
        ? { $set: { quickRatings: rated.quickRatings } }
        : { $unset: { quickRatings: 1 } },
      { session }
    );
    return rated?.quickRatings ?? [];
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

  static async removeNotifications(userId: Id, notificationIds: Id[]) {
    return await User.updateOne(
      { _id: userId },
      { $pull: { notifications: { $in: notificationIds } } }
    );
  }
}

export default UserRepository;

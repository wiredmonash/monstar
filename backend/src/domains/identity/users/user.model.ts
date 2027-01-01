import mongoose, { Schema } from 'mongoose';

import Review from '@domains/academics/reviews/review.model';
import Unit from '@domains/academics/units/unit.model';
import { leaveGroups } from '@domains/freeTime/group.model';
import Timetable from '@domains/freeTime/timetable.model';
import Grades from '@domains/grades/grades.model';
import Notification from '@domains/identity/notifications/notification.model';
import { destroyByUrl } from '@infrastructure/storage/cloudinary';

const INVISIBLE =
  /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800\u{1d159}]/u;

const NEEDED_INVISIBLE =
  /[\d#*]\ufe0f\u20e3|\u{1f3f4}[\u{e0020}-\u{e007f}]+|(?![\d\p{Script=Latin}\p{Default_Ignorable_Code_Point}])[\p{L}\p{Nd}\p{Extended_Pictographic}\p{Emoji_Modifier}][\p{M}\u180e\u200b-\u200f]*/gu;

const userSchema = new Schema({
  email: { type: String, required: true },
  username: {
    type: String,
    required: false,
    validate: {
      validator: (name: string) =>
        !INVISIBLE.test(name.replace(NEEDED_INVISIBLE, '')),
      message: 'Username cannot contain invisible characters',
    },
  },
  password: { type: String, required: false },
  isGoogleUser: { type: Boolean, default: false },
  googleID: { type: String, default: null, select: false },
  reviews: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Review' }],
  profileImg: { type: String, required: false },
  admin: { type: Boolean, default: false },

  verified: { type: Boolean, default: false },
  verificationToken: { type: String, required: false, select: false },
  verificationTokenExpires: { type: Date, required: false, select: false },
  verificationEmailsSent: { type: Number, default: 0 },
  lastVerificationEmail: { type: Date, required: false },

  resetPasswordToken: { type: String, required: false, select: false },
  resetPasswordExpires: { type: Date, required: false, select: false },
  resetPasswordEmailsSent: { type: Number, default: 0 },
  lastResetPasswordEmail: { type: Date, required: false },

  sessions: {
    type: [
      {
        _id: false,
        sessionId: { type: String, required: true },
        tokenHash: { type: String, required: true },
        expires: { type: Date, required: true },
        previousHash: { type: String },
        rotatedAt: { type: Date },
      },
    ],
    default: undefined,
    select: false,
  },

  refreshToken: { type: String, required: false, select: false },
  refreshTokenExpires: { type: Date, required: false, select: false },

  likedReviews: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Review' }],
  dislikedReviews: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Review' }],

  notifications: [
    { type: mongoose.Schema.Types.ObjectId, ref: 'Notification', default: [] },
  ],

  deletedAt: { type: Date, default: null },
});

// Middleware to set default username as authcate from email
userSchema.pre('save', function (next) {
  if (!this.username && this.email && this.isNew) {
    this.username = this.email.slice(0, 8);
  }

  next();
});

// Middleware for findOneAndDelete
userSchema.pre('findOneAndDelete', async function (next) {
  try {
    const user = await this.model.findOne(this.getFilter());
    await handleUserDeletion(user);
    next();
  } catch (error) {
    next(error as Error);
  }
});

/**
 * * Handles cleanup when a user is deleted
 *
 * - When a user is deleted, all reviews written by the user are also deleted.
 * - The likes and dislikes of the reviews are decremented.
 * - The average ratings of the units are recalculated.
 * - The profile image of the user is deleted from Cloudinary.
 * - The user's liked and disliked reviews are removed from the respective arrays in the reviews.
 *
 * The database steps run in one transaction. If one fails, the error reaches
 * the delete hook, which aborts the delete and keeps the account.
 *
 * @param {Object} user - The user document being deleted
 */
async function handleUserDeletion(user: InstanceType<typeof User> | null) {
  if (!user) return;

  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      console.log(`[User] Starting deletion process for user: ${user._id}`);

      // Get all reviews by this user
      const reviews = await Review.find({ author: user._id }).session(session);
      console.log(`[User] Found ${reviews.length} reviews to delete`);

      // Get unique unit IDs from reviews
      const unitIds = [...new Set(reviews.map((review) => review.unit))];
      console.log(`[User] Found ${unitIds.length} units to update`);

      // Delete all reviews by this user
      await Review.deleteMany({ author: user._id }).session(session);

      // Delete all user notifications
      await Notification.deleteMany({ user }).session(session);

      await Grades.deleteOne({ _id: user._id }).session(session);
      await Timetable.deleteOne({ _id: user._id }).session(session);
      await leaveGroups(user._id, {}, session);

      // Delete reviews from units and update averages. One write at a time:
      // the driver doesn't support parallel operations in a transaction.
      for (const unitId of unitIds) {
        // Update unit with new averages and remove reviews
        await Unit.updateOne(
          { _id: unitId },
          {
            $pull: { reviews: { $in: reviews.map((r) => r._id) } },
            $set: await unitAverages(unitId, session),
          }
        ).session(session);
      }

      await deletedReviews().deleteMany({ author: user._id }, { session });

      // Decrement likes for reviews the user liked
      await Review.updateMany(
        { _id: { $in: user.likedReviews } },
        { $inc: { likes: -1 } }
      ).session(session);

      // Decrement dislikes for reviews the user disliked
      await Review.updateMany(
        { _id: { $in: user.dislikedReviews } },
        { $inc: { dislikes: -1 } }
      ).session(session);

      console.log(`[User] Updated reviews' likes/dislikes`);
    });

    // Handle profile image deletion
    if (user.profileImg) {
      try {
        const result = await destroyByUrl(user.profileImg, 'user_avatars');
        if (result.result !== 'ok') {
          console.error(
            `[User] Error deleting profile image from Cloudinary: ${result.result}`
          );
        } else {
          console.log(
            '[User] Successfully deleted profile image from Cloudinary '
          );
        }
      } catch (cloudinaryError) {
        console.error(
          `[User] Error deleting profile image from Cloudinary: ${cloudinaryError}`
        );
      }
    }
  } finally {
    await session.endSession();
    console.log(`[User] Cleanup process completed for user: ${user._id}`);
  }
}

const deletedReviews = () => mongoose.connection.collection('deletedreviews');

async function unitAverages(
  unitId: mongoose.Types.ObjectId,
  session: mongoose.ClientSession
) {
  const [averages] = await Review.aggregate([
    { $match: { unit: unitId } },
    {
      $group: {
        _id: '$unit',
        avgOverallRating: { $avg: '$overallRating' },
        avgContentRating: { $avg: '$contentRating' },
        avgFacultyRating: { $avg: '$facultyRating' },
        avgRelevancyRating: { $avg: '$relevancyRating' },
      },
    },
  ]).session(session);
  return {
    avgOverallRating: averages?.avgOverallRating || 0,
    avgContentRating: averages?.avgContentRating || 0,
    avgFacultyRating: averages?.avgFacultyRating || 0,
    avgRelevancyRating: averages?.avgRelevancyRating || 0,
  };
}

export const softDeleteUser = async (userId: mongoose.Types.ObjectId) => {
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
  });
  await leaveGroups(userId);
};

export const restoreUser = (userId: mongoose.Types.ObjectId) =>
  mongoose.connection.transaction(async (session) => {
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
  });

const User = mongoose.model('User', userSchema);
export default User;

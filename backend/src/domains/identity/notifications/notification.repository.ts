import type { IUser } from '@domains/identity/users';
import type { Id } from '@shared/types';

import Notification from './notification.model';
import type { INotification } from './notification.types';

class NotificationRepository {
  /* -------------------------------- Retrieval ------------------------------- */

  /**
   * Find the notification about one person's like of a review.
   *
   * Older notifications don't store who liked, only the name and picture they
   * had then. Those match when both are still the same. Without a picture they
   * never match, because a name alone can belong to someone else.
   */
  static async findByLikerAndReview(liker: IUser, reviewId: Id) {
    return await Notification.findOne({
      review: reviewId,
      $or: [
        { liker: liker._id },
        ...(liker.profileImg
          ? [
              {
                liker: null,
                'data.user.username': liker.username,
                'data.user.profileImg': liker.profileImg,
              },
            ]
          : []),
      ],
    }).sort({ liker: -1 }); // a stored liker beats a missing one
  }

  /**
   * Find all notifications about a review
   */
  static async findByReview(reviewId: Id) {
    return await Notification.find({ review: reviewId });
  }

  /**
   * Find a notification by ID
   */
  static async findById(notificationId: Id) {
    return await Notification.findById(notificationId);
  }

  /**
   * Find all notifications for a user
   */
  static async findByUserId(userId: Id) {
    return await Notification.find({ user: userId })
      .populate('review')
      .sort({ createdAt: -1 });
  }

  /* -------------------------------- Creation -------------------------------- */

  /**
   * Create a new notification
   */
  static async create(notificationData: Partial<INotification>) {
    const notification = new Notification(notificationData);
    return await notification.save();
  }

  /* --------------------------------- Removal -------------------------------- */

  /**
   * Delete a notification by ID
   */
  static async deleteById(notificationId: Id) {
    return await Notification.findByIdAndDelete(notificationId);
  }

  /**
   * Delete several notifications by ID
   */
  static async deleteByIds(notificationIds: Id[]) {
    return await Notification.deleteMany({ _id: { $in: notificationIds } });
  }
}

export default NotificationRepository;

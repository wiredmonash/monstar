import request from 'supertest';
import mongoose from 'mongoose';

import { Review } from '@domains/academics/reviews';
import { User } from '@domains/identity/users';
import {
  accessTokenCookie,
  getCsrf,
  seedReactionGraph,
} from '@shared/testing/helpers';

import Notification from './notification.model';
import NotificationService from './notification.service';

/**
 * Characterization tests for the LIVE v2 notifications endpoints (used by the
 * notifications popup in the frontend). Both are guarded by userMiddleware;
 * the delete is also behind global CSRF.
 */
describe('GET /api/v2/notifications/user/:userId', () => {
  it('returns the notifications array for the authenticated user (200)', async () => {
    const userId = new mongoose.Types.ObjectId().toString();
    const mine = {
      data: { message: 'someone liked your review on ACB2420' },
      navigateTo: '/unit/acb2420',
      isRead: false,
    };
    await mongoose.connection.collection('notifications').insertMany([
      { ...mine, user: new mongoose.Types.ObjectId(userId) },
      { ...mine, user: new mongoose.Types.ObjectId() },
    ]);

    const res = await request(global.app)
      .get(`/api/v2/notifications/user/${userId}`)
      .set('Cookie', accessTokenCookie(userId));

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      expect.objectContaining({ ...mine, user: userId }),
    ]);
  });

  it('lists the newest notification first', async () => {
    const userId = new mongoose.Types.ObjectId();
    await mongoose.connection.collection('notifications').insertMany(
      ['2026-03-02', '2026-03-03', '2026-03-01'].map((day) => ({
        data: { message: day },
        navigateTo: '/unit/acb2420',
        timestamp: new Date(day),
        user: userId,
      }))
    );

    const res = await request(global.app)
      .get(`/api/v2/notifications/user/${userId}`)
      .set('Cookie', accessTokenCookie(userId));

    expect(
      res.body.map((n: { data: { message: string } }) => n.data.message)
    ).toEqual(['2026-03-03', '2026-03-02', '2026-03-01']);
  });

  it('sends the review as an id, not as a whole review', async () => {
    const userId = new mongoose.Types.ObjectId();
    const reviewId = new mongoose.Types.ObjectId();
    await mongoose.connection.collection('notifications').insertOne({
      data: { message: 'someone liked your review on ACB2420' },
      navigateTo: '/unit/acb2420',
      review: reviewId,
      user: userId,
    });

    const res = await request(global.app)
      .get(`/api/v2/notifications/user/${userId}`)
      .set('Cookie', accessTokenCookie(userId));

    expect(res.body.map((n: { review: string }) => n.review)).toEqual([
      reviewId.toString(),
    ]);
  });

  it("returns 403 when requesting another user's notifications", async () => {
    const res = await request(global.app)
      .get(`/api/v2/notifications/user/${new mongoose.Types.ObjectId()}`)
      .set(
        'Cookie',
        accessTokenCookie(new mongoose.Types.ObjectId().toString())
      );

    expect(res.status).toBe(403);
  });

  it('returns 401 when unauthenticated', async () => {
    const res = await request(global.app).get(
      `/api/v2/notifications/user/${new mongoose.Types.ObjectId()}`
    );

    expect(res.status).toBe(401);
  });
});

describe('POST /api/v2/notifications/clear', () => {
  const clear = async (body: object, userId?: mongoose.Types.ObjectId) => {
    const { token, cookies } = await getCsrf(global.app);
    if (userId) cookies.push(accessTokenCookie(userId));
    return request(global.app)
      .post('/api/v2/notifications/clear')
      .set('Cookie', cookies.join('; '))
      .set('x-csrf-token', token)
      .send(body);
  };

  it('deletes only the listed notifications of the caller', async () => {
    const [caller, other, first, second, unseen, foreign] = Array.from(
      { length: 6 },
      () => new mongoose.Types.ObjectId()
    );
    const notifications = mongoose.connection.collection('notifications');
    await notifications.insertMany(
      [first, second, unseen, foreign].map((_id) => ({
        _id,
        data: { message: 'someone liked your review' },
        navigateTo: '/unit/acb2420',
        user: _id === foreign ? other : caller,
      }))
    );

    const res = await clear({ ids: [first, second, foreign] }, caller);

    expect(res.status).toBe(200);
    const left = await notifications.find().sort({ _id: 1 }).toArray();
    expect(left.map((n) => n._id)).toEqual([unseen, foreign]);
  });

  it.each([{}, { ids: 'all' }, { ids: ['nope'] }, { ids: [{ $ne: null }] }])(
    'rejects %j with 400',
    async (body) => {
      const res = await clear(body, new mongoose.Types.ObjectId());

      expect(res.status).toBe(400);
    }
  );

  it('returns 401 when unauthenticated', async () => {
    expect((await clear({ ids: [] })).status).toBe(401);
  });
});

describe('DELETE /api/v2/notifications/:notificationId', () => {
  it('returns 404 for an unknown notification (auth + CSRF satisfied)', async () => {
    const { token, cookies } = await getCsrf(global.app);
    const userId = new mongoose.Types.ObjectId().toString();

    const res = await request(global.app)
      .delete(`/api/v2/notifications/${new mongoose.Types.ObjectId()}`)
      .set('Cookie', [...cookies, accessTokenCookie(userId)].join('; '))
      .set('x-csrf-token', token);

    expect(res.status).toBe(404);
  });

  it('returns 401 when unauthenticated', async () => {
    const { token, cookies } = await getCsrf(global.app);

    const res = await request(global.app)
      .delete(`/api/v2/notifications/${new mongoose.Types.ObjectId()}`)
      .set('Cookie', cookies.join('; '))
      .set('x-csrf-token', token);

    expect(res.status).toBe(401);
  });

  it("deletes your own notification, but not someone else's", async () => {
    const userId = new mongoose.Types.ObjectId();
    const [mine, theirs] = await Notification.create(
      [userId, new mongoose.Types.ObjectId()].map((user) => ({
        data: { message: 'someone liked your review on ACB2420' },
        navigateTo: '/unit/acb2420',
        user,
      }))
    );
    const { token, cookies } = await getCsrf(global.app);
    const dismiss = (id: string) =>
      request(global.app)
        .delete(`/api/v2/notifications/${id}`)
        .set('Cookie', [...cookies, accessTokenCookie(userId)].join('; '))
        .set('x-csrf-token', token);

    expect((await dismiss(mine.id)).status).toBe(200);
    expect((await dismiss(theirs.id)).status).toBe(403);
    const left = await Notification.find();
    expect(left.map((n) => n.id)).toEqual([theirs.id]);
  });
});

describe('NotificationService.delete', () => {
  it('does nothing when the review has no notification', async () => {
    const { reactorId, reviewId } = await seedReactionGraph();
    const liker = (await User.findById(reactorId))!;
    const review = (await Review.findById(reviewId))!;

    await expect(
      NotificationService.delete(liker, review)
    ).resolves.toBeUndefined();
  });
});

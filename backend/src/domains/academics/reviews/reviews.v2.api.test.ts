import request from 'supertest';
import mongoose from 'mongoose';

import { Review } from '@domains/academics/reviews';
import {
  Notification,
  NotificationRepository,
  NotificationService,
} from '@domains/identity/notifications';
import { User, UserRepository } from '@domains/identity/users';
import {
  accessTokenCookie,
  expectPublicUserFields,
  getCsrf,
  seedReactionGraph,
  seedUserWithReview,
} from '@shared/testing/helpers';

/**
 * Characterization tests for the LIVE v2 review-delete endpoint
 * (delete-review.service.ts -> DELETE /reviews/delete/:id). Guarded by
 * userMiddleware + global CSRF.
 */
describe('DELETE /api/v2/reviews/delete/:reviewId', () => {
  it('returns 401 without authentication', async () => {
    const { token, cookies } = await getCsrf(global.app);

    const res = await request(global.app)
      .delete(`/api/v2/reviews/delete/${new mongoose.Types.ObjectId()}`)
      .set('Cookie', cookies.join('; '))
      .set('x-csrf-token', token);

    expect(res.status).toBe(401);
  });

  it("deletes the requester's own review (200); deleting again 404s", async () => {
    const { userId, reviewId } = await seedUserWithReview();

    const del = async () => {
      const { token, cookies } = await getCsrf(global.app);
      return request(global.app)
        .delete(`/api/v2/reviews/delete/${reviewId}`)
        .set('Cookie', [...cookies, accessTokenCookie(userId)].join('; '))
        .set('x-csrf-token', token);
    };

    const first = await del();
    expect(first.status).toBe(200);

    // The review is really gone, so a second delete now 404s.
    const second = await del();
    expect(second.status).toBe(404);
  });

  it('removes the notifications, likes and dislikes that point to the review', async () => {
    const { authorId, reactorId, reviewId } = await seedReactionGraph();
    const otherReview = new mongoose.Types.ObjectId();
    const [, kept] = await Notification.create(
      [reviewId, otherReview].map((review) => ({
        data: { message: 'liked your review' },
        navigateTo: '/unit/acb2420',
        review,
        user: authorId,
      }))
    );
    await User.updateOne(
      { _id: authorId },
      { dislikedReviews: [reviewId, otherReview] }
    );
    await User.updateOne(
      { _id: reactorId },
      { likedReviews: [reviewId, otherReview] }
    );

    const { token, cookies } = await getCsrf(global.app);
    const res = await request(global.app)
      .delete(`/api/v2/reviews/delete/${reviewId}`)
      .set('Cookie', [...cookies, accessTokenCookie(authorId)].join('; '))
      .set('x-csrf-token', token);

    expect(res.status).toBe(200);
    const notifications = await Notification.find({ user: authorId });
    expect(notifications.map((n) => n.id)).toEqual([kept.id]);
    const author = await User.findById(authorId);
    expect(author!.dislikedReviews.map(String)).toEqual([String(otherReview)]);
    const reactor = await User.findById(reactorId);
    expect(reactor!.likedReviews.map(String)).toEqual([String(otherReview)]);
  });

  it('succeeds even when cleaning up its likes and notifications fails', async () => {
    const { userId, reviewId } = await seedUserWithReview();
    const failure = new Error('connection lost');
    vi.spyOn(UserRepository, 'removeReviewReactions').mockRejectedValueOnce(
      failure
    );
    vi.spyOn(NotificationRepository, 'deleteByReview').mockRejectedValueOnce(
      failure
    );
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await sendAs(
      userId,
      'delete',
      `/api/v2/reviews/delete/${reviewId}`
    );

    expect(res.status).toBe(200);
    expect(await Review.findById(reviewId)).toBeNull();
    expect(logged).toHaveBeenCalledTimes(2);
    vi.restoreAllMocks();
  });
});

describe('GET /api/v2/reviews/popular', () => {
  it('populates each author with public profile fields only', async () => {
    const res = await request(global.app).get('/api/v2/reviews/popular');

    expect(res.status).toBe(200);
    const authors = res.body
      .map((review: { author?: unknown }) => review.author)
      .filter(Boolean);
    expect(authors.length).toBeGreaterThan(0);
    for (const author of authors) expectPublicUserFields(author);
  });
});

describe('the unit on a listed review', () => {
  it.each([
    ['popular', ['_id', 'name', 'unitCode']],
    ['user', ['_id', 'creditPoints', 'name', 'unitCode']],
  ])('/%s sends only what its pages need', async (list, fields) => {
    const { userId } = await seedUserWithReview();
    const res = await request(global.app).get(
      `/api/v2/reviews/${list === 'user' ? `user/${userId}` : list}`
    );

    expect(res.status).toBe(200);
    const units = res.body
      .map((review: { unit?: unknown }) => review.unit)
      .filter(Boolean);
    expect(units.length).toBeGreaterThan(0);
    for (const unit of units) expect(Object.keys(unit).sort()).toEqual(fields);
  });
});

// Send a mutating request as userId, with the CSRF token the app requires
const sendAs = async (
  userId: string,
  method: 'delete' | 'patch' | 'post' | 'put',
  url: string,
  body?: object
) => {
  const { token, cookies } = await getCsrf(global.app);
  return request(global.app)
    [method](url)
    .set('Cookie', [...cookies, accessTokenCookie(userId)].join('; '))
    .set('x-csrf-token', token)
    .send(body);
};

describe('PATCH /api/v2/reviews/toggle-reaction/:reviewId', () => {
  it('reacts as the logged-in user, whatever userId the body names', async () => {
    const { authorId, reactorId, reviewId } = await seedReactionGraph();

    const res = await sendAs(
      reactorId,
      'patch',
      `/api/v2/reviews/toggle-reaction/${reviewId}`,
      { userId: authorId, reactionType: 'like' }
    );

    expect(res.status).toBe(200);
    expect(res.body.reactions).toEqual({ liked: true, disliked: false });
    const reactor = await User.findById(reactorId);
    expect(reactor!.likedReviews.map(String)).toEqual([reviewId]);
    const author = await User.findById(authorId);
    expect(author!.likedReviews).toHaveLength(0);

    // The author's like notification is written in the background
    await vi.waitFor(async () => {
      const notified = await User.findById(authorId);
      expect(notified!.notifications).toHaveLength(1);
    });
  });
});

describe('un-liking a review', () => {
  // Notifications are written in the background, so wait for that work too
  const toggleLike = async (userId: string, reviewId: string) => {
    const spies = [
      vi.spyOn(NotificationService, 'createLike'),
      vi.spyOn(NotificationService, 'delete'),
    ];
    const res = await sendAs(
      userId,
      'patch',
      `/api/v2/reviews/toggle-reaction/${reviewId}`,
      { reactionType: 'like' }
    );
    expect(res.status).toBe(200);
    for (const spy of spies) {
      await Promise.all(spy.mock.results.map((result) => result.value));
      spy.mockRestore();
    }
  };

  it("removes the un-liker's notification and keeps everyone else's", async () => {
    const { authorId, reactorId, reviewId } = await seedReactionGraph();
    const other = await User.create({
      email: 'other@example.com',
      username: 'other',
    });
    await toggleLike(other.id, reviewId);
    await toggleLike(reactorId, reviewId);
    expect(await Notification.countDocuments({ user: authorId })).toBe(2);

    await toggleLike(reactorId, reviewId);

    const left = await Notification.find({ user: authorId });
    expect(left.map((n) => n.data.message)).toEqual([
      'other liked your review on ACB2420',
    ]);
    const author = await User.findById(authorId);
    expect(author!.notifications.map(String)).toEqual([left[0].id]);
  });

  it("keeps other people's notifications when the author un-likes their own review", async () => {
    const { authorId, reactorId, reviewId } = await seedReactionGraph();
    await toggleLike(reactorId, reviewId);

    await toggleLike(authorId, reviewId);
    await toggleLike(authorId, reviewId);

    expect(await Notification.countDocuments({ user: authorId })).toBe(1);
  });

  // Notifications from before the liker's id was stored
  it.each([
    { stored: { username: 'reactor', profileImg: 'a.png' }, left: 0 },
    { stored: { username: 'reactor', profileImg: 'b.png' }, left: 1 },
    { stored: { username: 'other', profileImg: 'a.png' }, left: 1 },
  ])(
    'leaves $left notifications when an old one names $stored.username with $stored.profileImg',
    async ({ stored, left }) => {
      const { authorId, reactorId, reviewId } = await seedReactionGraph();
      await User.updateOne(
        { _id: reactorId },
        { profileImg: 'a.png', likedReviews: [reviewId] }
      );
      await Notification.create({
        data: { message: 'liked your review', user: stored },
        navigateTo: '/unit/acb2420',
        review: reviewId,
        user: authorId,
      });

      await toggleLike(reactorId, reviewId);

      expect(await Notification.countDocuments({ user: authorId })).toBe(left);
    }
  );

  it('keeps an old notification when the liker has no picture to match', async () => {
    const { authorId, reactorId, reviewId } = await seedReactionGraph();
    await User.updateOne(
      { _id: reactorId },
      { $unset: { profileImg: 1 }, likedReviews: [reviewId] }
    );
    await Notification.create({
      data: { message: 'liked your review', user: { username: 'reactor' } },
      navigateTo: '/unit/acb2420',
      review: reviewId,
      user: authorId,
    });

    await toggleLike(reactorId, reviewId);

    expect(await Notification.countDocuments({ user: authorId })).toBe(1);
  });
});

describe('PUT /api/v2/reviews/update/:reviewId', () => {
  it("updates the author's editable fields", async () => {
    const { userId, reviewId } = await seedUserWithReview();

    const res = await sendAs(
      userId,
      'put',
      `/api/v2/reviews/update/${reviewId}`,
      { title: 'Edited', overallRating: 5 }
    );

    expect(res.status).toBe(200);
    expect(await Review.findById(reviewId).lean()).toMatchObject({
      title: 'Edited',
      overallRating: 5,
    });
  });

  it('collapses extra blank lines, as creating a review does', async () => {
    const { userId, reviewId } = await seedUserWithReview();

    const res = await sendAs(
      userId,
      'put',
      `/api/v2/reviews/update/${reviewId}`,
      { description: 'First\n\n\n\n\nSecond\n\nThird' }
    );

    expect(res.status).toBe(200);
    expect((await Review.findById(reviewId))!.description).toBe(
      'First\n\nSecond\n\nThird'
    );
  });

  it.each([
    ['title', 120],
    ['semester', 100],
    ['description', 5000],
  ])('takes a %s of up to %i characters', async (field, limit) => {
    const { userId, reviewId } = await seedUserWithReview();
    const edit = (length: number) =>
      sendAs(userId, 'put', `/api/v2/reviews/update/${reviewId}`, {
        [field]: 'a'.repeat(length),
      });

    expect((await edit(limit)).status).toBe(200);
    expect((await edit(limit + 1)).status).toBe(400);
  });

  it('rejects other fields and out-of-range ratings, leaving the review as it was', async () => {
    const { userId, reviewId } = await seedUserWithReview();
    const update = (body: object) =>
      sendAs(userId, 'put', `/api/v2/reviews/update/${reviewId}`, body);

    expect((await update({ $inc: { likes: 9999 } })).status).toBe(422);
    const otherUser = new mongoose.Types.ObjectId();
    expect((await update({ author: otherUser })).status).toBe(422);
    expect((await update({ grade: 'HD' })).status).toBe(422);
    expect((await update({ overallRating: 99 })).status).toBe(400);

    const review = await Review.findById(reviewId).lean();
    expect(review).toMatchObject({ likes: 0, overallRating: 4 });
    expect(String(review!.author)).toBe(userId);
  });

  it.each([
    [200, { year: 2000 }],
    [400, { year: 1999 }],
    [400, { year: 2025.5 }],
    [200, { relevancyRating: 0, facultyRating: 0.5, contentRating: 5 }],
    [400, { relevancyRating: 3.7 }],
    [400, { facultyRating: 5.5 }],
    [400, { contentRating: -0.5 }],
    [200, { overallRating: 3.7 }],
    [400, { overallRating: 3.75 }],
  ])('answers %i to an edit with %j', async (status, numbers) => {
    const { userId, reviewId } = await seedUserWithReview();

    const res = await sendAs(
      userId,
      'put',
      `/api/v2/reviews/update/${reviewId}`,
      numbers
    );

    expect(res.status).toBe(status);
  });

  it('allows next year, which starts in Melbourne before it does on the server', async () => {
    const { userId, reviewId } = await seedUserWithReview();
    const nextYear = new Date().getFullYear() + 1;
    const update = (year: number) =>
      sendAs(userId, 'put', `/api/v2/reviews/update/${reviewId}`, { year });

    expect((await update(nextYear)).status).toBe(200);
    expect((await update(nextYear + 1)).status).toBe(400);
  });
});

describe('POST /api/v2/reviews/:unit/create', () => {
  it('returns 404 for a deleted account whose token is still valid', async () => {
    const { userId } = await seedUserWithReview();
    const { token, cookies } = await getCsrf(global.app);
    const deletion = await request(global.app)
      .delete(`/api/v2/users/delete/${userId}`)
      .set('Cookie', [...cookies, accessTokenCookie(userId)].join('; '))
      .set('x-csrf-token', token);
    expect(deletion.status).toBe(200);

    const res = await sendAs(userId, 'post', '/api/v2/reviews/fit2095/create', {
      title: 'Posted after deletion',
      semester: 'First semester',
      year: 2025,
      overallRating: 4,
      relevancyRating: 4,
      facultyRating: 4,
      contentRating: 4,
      description: 'The author is gone',
    });

    expect(res.status).toBe(404);
    expect(await Review.countDocuments({ author: userId })).toBe(0);
  });

  it('creates the review as the logged-in user, ignoring likes and a grade in the body', async () => {
    const { userId } = await seedUserWithReview();

    const res = await sendAs(userId, 'post', '/api/v2/reviews/fit2095/create', {
      title: 'Solid unit',
      semester: 'First semester',
      year: 2025,
      overallRating: 4,
      relevancyRating: 4,
      facultyRating: 4,
      contentRating: 4,
      description: 'Worth taking',
      likes: 9999,
      dislikes: 9999,
      grade: 'HD',
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      title: 'Solid unit',
      author: userId,
      likes: 0,
      dislikes: 0,
    });
    expect(res.body).not.toHaveProperty('grade');
  });

  it('answers 400 naming the field when a review is invalid', async () => {
    const { userId } = await seedUserWithReview();
    const review = {
      title: 'Solid unit',
      semester: 'First semester',
      year: 2025,
      overallRating: 4,
      relevancyRating: 4,
      facultyRating: 4,
      contentRating: 4,
      description: 'Worth taking',
    };
    const create = (body: object) =>
      sendAs(userId, 'post', '/api/v2/reviews/fit2095/create', body);

    const untitled = await create({ ...review, title: undefined });
    expect(untitled.status).toBe(400);
    expect(untitled.body.message).toContain('title');

    const long = await create({ ...review, description: 'a'.repeat(5001) });
    expect(long.status).toBe(400);
    expect(long.body.message).toContain('description');

    const overrated = await create({ ...review, overallRating: 99 });
    expect(overrated.status).toBe(400);
    expect(overrated.body.message).toContain('overallRating');

    const misdated = await create({ ...review, year: 2025.5 });
    expect(misdated.status).toBe(400);
    expect(misdated.body.message).toContain('year');
  });
});

describe('GET /api/v2/reviews/user/:userId', () => {
  it('answers 400 for a malformed user id', async () => {
    const res = await request(global.app).get('/api/v2/reviews/user/abc');

    expect(res.status).toBe(400);
  });
});

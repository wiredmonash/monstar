import request from 'supertest';
import mongoose from 'mongoose';

import { Review } from '@domains/academics/reviews';
import { User } from '@domains/identity/users';
import {
  accessTokenCookie,
  getCsrf,
  seedReactionGraph,
  seedUserWithReview,
} from '@shared/testing/helpers';

const FULL_TITLE = 't'.repeat(100);
const FULL_DESCRIPTION = 'd'.repeat(5000);
const OLD_DESCRIPTION = 'o'.repeat(20_000); // Stored before there was a limit

// Send a mutating request as userId, with the CSRF token the app requires
const sendAs = async (
  userId: string,
  method: 'patch' | 'post' | 'put',
  url: string,
  body: object | string,
  type = 'json'
) => {
  const { token, cookies } = await getCsrf(global.app);
  return request(global.app)
    [method](url)
    .set('Cookie', [...cookies, accessTokenCookie(userId)].join('; '))
    .set('x-csrf-token', token)
    .type(type)
    .send(body);
};

const storeOldDescription = (reviewId: string) =>
  Review.collection.updateOne(
    { _id: new mongoose.Types.ObjectId(reviewId) },
    { $set: { description: OLD_DESCRIPTION } }
  );

// Each goes over one limit. Mongoose stores the _id of an object as the text.
const TOO_LONG: [string, object, string][] = [
  ['title', { title: `${FULL_TITLE}t` }, 'title must be at most 100'],
  [
    'description',
    { description: `${FULL_DESCRIPTION}d` },
    'description must be at most 5000',
  ],
  ['semester', { semester: 's'.repeat(101) }, 'semester must be at most 100'],
  [
    'description inside an object',
    { description: { _id: `${FULL_DESCRIPTION}d` } },
    'description must be at most 5000',
  ],
];

describe('review length limits', () => {
  describe('POST /api/v2/reviews/:unit/create', () => {
    const create = (userId: string, body: object) =>
      sendAs(userId, 'post', '/api/v2/reviews/fit2095/create', {
        title: FULL_TITLE,
        semester: 'First semester',
        year: 2025,
        overallRating: 4,
        relevancyRating: 4,
        facultyRating: 4,
        contentRating: 4,
        description: FULL_DESCRIPTION,
        ...body,
      });

    it('accepts text at the limits', async () => {
      const { userId } = await seedUserWithReview();

      const res = await create(userId, {});

      expect(res.status).toBe(201);
      expect(res.body.title).toBe(FULL_TITLE);
      expect(res.body.description).toBe(FULL_DESCRIPTION);
    });

    it.each(TOO_LONG)('rejects a longer %s', async (_, body, message) => {
      const { userId } = await seedUserWithReview();

      const res = await create(userId, body);

      expect(res.status).toBe(400);
      expect(res.body.message).toContain(message);
      expect(await Review.countDocuments({ author: userId })).toBe(1);
    });
  });

  describe('PUT /api/v2/reviews/update/:reviewId', () => {
    it.each(TOO_LONG)('rejects a longer %s', async (_, body, message) => {
      const { userId, reviewId } = await seedUserWithReview();
      const before = await Review.findById(reviewId).lean();

      const res = await sendAs(
        userId,
        'put',
        `/api/v2/reviews/update/${reviewId}`,
        body
      );

      expect(res.status).toBe(400);
      expect(res.body.message).toContain(message);
      expect(await Review.findById(reviewId).lean()).toEqual(before);
    });
  });

  // The API also reads form bodies. There a control character is one byte, but
  // six in the JSON of a response, so the limit has to count characters.
  describe('form-encoded bodies', () => {
    const form = (length: number) =>
      'title=Form&semester=First+semester&year=2025&overallRating=4' +
      '&relevancyRating=4&facultyRating=4&contentRating=4' +
      `&description=${'\u0001'.repeat(length)}`;

    it.each([
      ['create', 'post', 201],
      ['update', 'put', 200],
    ] as const)('get the same limit on %s', async (action, method, status) => {
      const { userId, reviewId } = await seedUserWithReview();
      const url =
        action === 'create'
          ? '/api/v2/reviews/fit2095/create'
          : `/api/v2/reviews/update/${reviewId}`;

      const tooLong = await sendAs(userId, method, url, form(5001), 'form');
      expect(tooLong.status).toBe(400);
      expect(tooLong.body.message).toContain('description must be at most');

      const full = await sendAs(userId, method, url, form(5000), 'form');
      expect(full.status).toBe(status);
      const stored = await Review.findOne({ author: userId, title: 'Form' });
      expect(stored!.description).toBe('\u0001'.repeat(5000));
    });
  });

  describe('a longer review from before the limits', () => {
    it('can still be read', async () => {
      const { reviewId } = await seedUserWithReview();
      await storeOldDescription(reviewId);

      const res = await request(global.app).get('/api/v2/reviews/acb2420');

      expect(res.status).toBe(200);
      const review = res.body.find((r: { _id: string }) => r._id === reviewId);
      expect(review.description).toBe(OLD_DESCRIPTION);
    });

    // The edit form sends every field, changed or not
    it('can change its ratings, with the same text in the request', async () => {
      const { userId, reviewId } = await seedUserWithReview();
      await storeOldDescription(reviewId);

      const res = await sendAs(
        userId,
        'put',
        `/api/v2/reviews/update/${reviewId}`,
        {
          title: 'Seed review',
          description: OLD_DESCRIPTION,
          overallRating: 1,
        }
      );

      expect(res.status).toBe(200);
      expect(await Review.findById(reviewId).lean()).toMatchObject({
        description: OLD_DESCRIPTION,
        overallRating: 1,
      });
    });

    it('cannot get different text that is still too long', async () => {
      const { userId, reviewId } = await seedUserWithReview();
      await storeOldDescription(reviewId);

      const res = await sendAs(
        userId,
        'put',
        `/api/v2/reviews/update/${reviewId}`,
        { description: OLD_DESCRIPTION.slice(1) }
      );

      expect(res.status).toBe(400);
    });

    it('can be liked', async () => {
      const { authorId, reactorId, reviewId } = await seedReactionGraph();
      await storeOldDescription(reviewId);

      const res = await sendAs(
        reactorId,
        'patch',
        `/api/v2/reviews/toggle-reaction/${reviewId}`,
        { reactionType: 'like' }
      );

      expect(res.status).toBe(200);
      expect((await Review.findById(reviewId))!.likes).toBe(1);

      // The author's like notification is written in the background
      await vi.waitFor(async () => {
        const notified = await User.findById(authorId);
        expect(notified!.notifications).toHaveLength(1);
      });
    });

    // save() validates the whole document, so a maxlength in the schema would
    // refuse this
    it('passes save() when something else changes', async () => {
      const { reviewId } = await seedUserWithReview();
      await storeOldDescription(reviewId);

      const review = (await Review.findById(reviewId))!;
      review.likes = 3;
      await review.save();

      expect((await Review.findById(reviewId))!.likes).toBe(3);
    });
  });
});

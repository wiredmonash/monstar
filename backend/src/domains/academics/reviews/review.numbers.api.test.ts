import mongoose from 'mongoose';
import request from 'supertest';

import { Review } from '@domains/academics/reviews';
import {
  accessTokenCookie,
  getCsrf,
  seedUserWithReview,
} from '@shared/testing/helpers';

const sendAs = async (
  userId: string,
  method: 'post' | 'put',
  url: string,
  body: object
) => {
  const { token, cookies } = await getCsrf(global.app);
  return request(global.app)
    [method](url)
    .set('Cookie', [...cookies, accessTokenCookie(userId)].join('; '))
    .set('x-csrf-token', token)
    .send(body);
};

const create = (userId: string, body: object) =>
  sendAs(userId, 'post', '/api/v2/reviews/fit2095/create', {
    title: 'Solid unit',
    semester: 'First semester',
    year: 2025,
    overallRating: 4,
    relevancyRating: 4,
    facultyRating: 4,
    contentRating: 4,
    description: 'Worth taking',
    ...body,
  });

const update = (userId: string, reviewId: string, body: object) =>
  sendAs(userId, 'put', `/api/v2/reviews/update/${reviewId}`, body);

describe('the year and ratings of a review', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-06-15') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const impossible: [string, unknown][] = [
    ['year', -5],
    ['year', 2025.5],
    ['year', 1999],
    ['year', 2028],
    ['year', { _id: -5 }],
    ['relevancyRating', 3.7],
    ['facultyRating', 0.1],
    ['contentRating', 4.25],
    ['overallRating', 4.999],
    ['overallRating', 0.0001],
  ];

  it.each(impossible)(
    'refuses %s %j in a new review (400)',
    async (field, value) => {
      const { userId } = await seedUserWithReview();

      const res = await create(userId, { [field]: value });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain(`The review ${field} must be`);
      expect(await Review.countDocuments({ author: userId })).toBe(1);
    }
  );

  it.each(impossible)(
    'refuses %s %j in an edit (400)',
    async (field, value) => {
      const { userId, reviewId } = await seedUserWithReview();
      const before = await Review.findById(reviewId).lean();

      const res = await update(userId, reviewId, { [field]: value });

      expect(res.status).toBe(400);
      expect(await Review.findById(reviewId).lean()).toEqual(before);
    }
  );

  // Half stars, no stars for "not rated", and the average of the stars given
  it.each([
    { contentRating: 3.5, facultyRating: 4, relevancyRating: 3.5 },
    { contentRating: 0.5, facultyRating: 0, relevancyRating: 5 },
    { contentRating: 0, facultyRating: 0, relevancyRating: 0 },
  ])('accepts the ratings %j', async (ratings) => {
    const { userId } = await seedUserWithReview();

    const res = await create(userId, { ...ratings, overallRating: 3.7 });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ ...ratings, overallRating: 3.7 });
  });

  it.each([2016, 2026, 2027, '2026'])('accepts the year %j', async (year) => {
    const { userId } = await seedUserWithReview();

    const res = await create(userId, { year });

    expect(res.status).toBe(201);
    expect(res.body.year).toBe(Number(year));
  });

  // The edit form sends every field, changed or not
  it('keeps an old review with impossible numbers editable', async () => {
    const { userId, reviewId } = await seedUserWithReview();
    const old = { year: 1998.5, contentRating: 3.7, overallRating: 3.6666 };
    await Review.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(reviewId) },
      { $set: old }
    );

    const res = await update(userId, reviewId, { ...old, title: 'Edited' });
    expect(res.status).toBe(200);
    expect(res.body.review).toMatchObject({ ...old, title: 'Edited' });

    // Another impossible number is not the old one
    const other = await update(userId, reviewId, { year: 1998 });
    expect(other.status).toBe(400);
  });

  it('tells a stranger only that the review is not theirs', async () => {
    const { reviewId } = await seedUserWithReview();
    const { userId: stranger } = await seedUserWithReview();

    const res = await update(stranger, reviewId, { year: -5 });

    expect(res.status).toBe(401);
  });
});

import mongoose from 'mongoose';
import request from 'supertest';

import { Unit } from '@domains/academics/units';
import { accessTokenCookie, getCsrf } from '@shared/testing/helpers';

type Grade = 'HD' | 'D' | 'C' | 'P' | 'N' | null;

/** Gives one unit exactly these reviews, each by its own author. */
const seedGrades = async (...grades: Grade[]) => {
  const unit = (await Unit.findOne({ unitCode: 'acb2420' }))!;
  const authors = grades.map((_, i) => ({
    _id: new mongoose.Types.ObjectId(),
    username: `student${i}`,
    email: `student${i}@example.com`,
    admin: false,
    reviews: [],
    likedReviews: [],
    dislikedReviews: [],
    notifications: [],
  }));
  await mongoose.connection.collection('users').insertMany(authors);
  const reviews = grades.map((grade, i) => ({
    _id: new mongoose.Types.ObjectId(),
    title: `Review ${i}`,
    semester: 'First semester',
    year: 2025,
    grade,
    overallRating: 4,
    relevancyRating: 4,
    facultyRating: 4,
    contentRating: 4,
    description: 'Made up',
    likes: 9000,
    dislikes: 0,
    unit: unit._id,
    author: authors[i]._id,
  }));
  await mongoose.connection.collection('reviews').insertMany(reviews);
  await mongoose.connection
    .collection('units')
    .updateOne(
      { _id: unit._id },
      { $set: { reviews: reviews.map((review) => review._id) } }
    );
  return {
    authorId: String(authors[0]._id),
    otherId: String(authors[1]?._id),
    reviewId: String(reviews[0]._id),
  };
};

const getUnit = async (query = 'populateReviews=true') =>
  (await request(global.app).get(`/api/v2/units/acb2420?${query}`)).body;

const storedGrade = async (id: string) =>
  (await mongoose.connection
    .collection('reviews')
    .findOne({ _id: new mongoose.Types.ObjectId(id) }))!.grade;

const sendAs = async (
  userId: string,
  method: 'patch' | 'post' | 'put',
  url: string,
  body: object,
  isAdmin = false
) => {
  const { token, cookies } = await getCsrf(global.app);
  return request(global.app)
    [method](url)
    .set('Cookie', [...cookies, accessTokenCookie(userId, isAdmin)].join('; '))
    .set('x-csrf-token', token)
    .send(body);
};

describe('the grades of a unit', () => {
  it('sends how many reviews have each grade', async () => {
    await seedGrades('HD', 'HD', 'D', 'P', 'N', null);

    expect((await getUnit()).gradeCounts).toEqual({
      HD: 2,
      D: 1,
      C: 0,
      P: 1,
      N: 1,
    });
  });

  it('sends nothing with fewer than five, however many reviews have none', async () => {
    await seedGrades('HD', 'HD', 'D', 'P', null, null, null);

    expect(await getUnit()).not.toHaveProperty('gradeCounts');
  });

  it('sends nothing while all are the same, which would tell each one', async () => {
    await seedGrades('HD', 'HD', 'HD', 'HD', 'HD', null);

    expect(await getUnit()).not.toHaveProperty('gradeCounts');
  });

  it('sends nothing to a page that does not show reviews', async () => {
    await seedGrades('HD', 'HD', 'D', 'P', 'N');
    expect(await getUnit('populateReviews=false')).not.toHaveProperty(
      'gradeCounts'
    );
  });
});

describe('the grade of one review', () => {
  const lists: [string, string][] = [
    ['the unit', '/units/acb2420?populateReviews=true'],
    [
      'the unit with authors',
      '/units/acb2420?populateReviews=true&populateReviewsAuthor=true',
    ],
    ['the popular units', '/units/popular'],
    ['the popular reviews', '/reviews/popular'],
    ['the reviews of a unit', '/reviews/acb2420'],
  ];

  it.each(lists)('is not in %s', async (_, url) => {
    await seedGrades('HD', 'N');
    const res = await request(global.app).get(`/api/v2${url}`);

    expect(res.status).toBe(200);
    expect(res.text).not.toContain('"grade"');
  });

  it('is not in the reviews by a user, even for that user', async () => {
    const { authorId } = await seedGrades('N');
    const res = await request(global.app)
      .get(`/api/v2/reviews/user/${authorId}`)
      .set('Cookie', accessTokenCookie(authorId));

    expect(res.body).toHaveLength(1);
    expect(res.text).not.toContain('"grade"');
  });

  it.each(['/units', '/reviews'])(
    'is not in %s, which admins read',
    async (url) => {
      const { authorId } = await seedGrades('N');
      const res = await request(global.app)
        .get(`/api/v2${url}`)
        .set('Cookie', accessTokenCookie(authorId, true));

      expect(res.status).toBe(200);
      expect(res.text).not.toContain('"grade"');
    }
  );

  it('is not something an admin can search by', async () => {
    const { authorId } = await seedGrades('N', 'HD');
    const all = () =>
      request(global.app)
        .get('/api/v2/reviews')
        .set('Cookie', accessTokenCookie(authorId, true));

    const filtered = await all().send({ grade: 'N' });
    expect(filtered.body).toHaveLength((await all()).body.length);
  });

  it('is not in the answer to a vote or in the notification of it', async () => {
    const { authorId, otherId, reviewId } = await seedGrades('N', 'P');
    const vote = await sendAs(
      otherId,
      'patch',
      `/api/v2/reviews/toggle-reaction/${reviewId}`,
      { reactionType: 'like' }
    );
    expect(vote.status).toBe(200);
    expect(vote.text).not.toContain('"grade"');

    await vi.waitFor(async () => {
      const res = await request(global.app)
        .get(`/api/v2/notifications/user/${authorId}`)
        .set('Cookie', accessTokenCookie(authorId));
      expect(res.body).toHaveLength(1);
      expect(res.text).not.toContain('"grade"');
    });
  });

  it('is not in the answer to an edit, which an admin can make too', async () => {
    const { otherId, reviewId } = await seedGrades('N', 'P');
    await mongoose.connection
      .collection('users')
      .updateOne(
        { _id: new mongoose.Types.ObjectId(otherId) },
        { $set: { admin: true } }
      );
    const res = await sendAs(
      otherId,
      'put',
      `/api/v2/reviews/update/${reviewId}`,
      { title: 'Edited' },
      true
    );

    expect(res.body.review.title).toBe('Edited');
    expect(res.text).not.toContain('"grade"');
  });
});

describe('GET /api/v2/reviews/me', () => {
  it('sends your own reviews with their grades, for no cache to keep', async () => {
    const { authorId } = await seedGrades('N', 'HD');
    const res = await request(global.app)
      .get('/api/v2/reviews/me')
      .set('Cookie', accessTokenCookie(authorId));

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      expect.objectContaining({
        title: 'Review 0',
        grade: 'N',
        unit: expect.objectContaining({ unitCode: 'acb2420' }),
      }),
    ]);
    expect(res.headers['cache-control']).toBe('private, no-store');
  });

  it('answers 401 without a session', async () => {
    const res = await request(global.app).get('/api/v2/reviews/me');
    expect(res.status).toBe(401);
  });
});

describe('storing a grade', () => {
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

  it.each([
    ['HD', 'HD'],
    [null, null],
    [undefined, null],
  ])('stores %s as %s', async (grade, stored) => {
    const { authorId } = await seedGrades('P');
    const url = '/api/v2/reviews/fit2095/create';
    const res = await sendAs(authorId, 'post', url, { ...review, grade });

    expect(res.status).toBe(201);
    expect(await storedGrade(res.body._id)).toBe(stored);
  });

  it.each(['', 'A+'])('refuses "%s"', async (grade) => {
    const { authorId, reviewId } = await seedGrades('P');
    const create = '/api/v2/reviews/fit2095/create';
    const update = `/api/v2/reviews/update/${reviewId}`;

    const created = await sendAs(authorId, 'post', create, {
      ...review,
      grade,
    });
    expect(created.status).toBe(400);
    expect((await sendAs(authorId, 'put', update, { grade })).status).toBe(400);
    expect(await storedGrade(reviewId)).toBe('P');
  });

  it('keeps it through an edit that does not name it, and can clear it', async () => {
    const { authorId, reviewId } = await seedGrades('P');
    const update = (body: object) =>
      sendAs(authorId, 'put', `/api/v2/reviews/update/${reviewId}`, body);

    await update({ title: 'Edited' });
    expect(await storedGrade(reviewId)).toBe('P');
    await update({ grade: 'D' });
    expect(await storedGrade(reviewId)).toBe('D');
    await update({ grade: null });
    expect(await storedGrade(reviewId)).toBeNull();
  });
});

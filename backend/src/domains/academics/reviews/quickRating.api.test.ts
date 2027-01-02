import { Types } from 'mongoose';
import request from 'supertest';

import { Review } from '@domains/academics/reviews';
import { Unit } from '@domains/academics/units';
import { User, UserRepository } from '@domains/identity/users';
import {
  addUser,
  expectPublicUserFields,
  getCsrf,
  signedIn,
} from '@shared/testing/helpers';

const UNIT = 'fit1049';

const addStudent = async (email = 'abcd1234@student.monash.edu') => {
  const id = await addUser();
  await User.updateOne({ _id: id }, { email });
  return id;
};

const rate = async (id: string, stars: unknown, unit = UNIT) =>
  (await signedIn(id)).put(`/api/v2/reviews/${unit}/quick-rating`).send({
    stars,
  });

const review = async (id: string) =>
  (await signedIn(id)).post(`/api/v2/reviews/${UNIT}/create`).send({
    title: 'Good unit',
    semester: 'First semester',
    year: 2024,
    overallRating: 3,
    relevancyRating: 3,
    facultyRating: 3,
    contentRating: 3,
    description: 'Worth taking',
  });

const starsOn = async (unit = UNIT) =>
  (await request(global.app).get(`/api/v2/units/${unit}`)).body.quickRatings;

describe('PUT /api/v2/reviews/:unit/quick-rating', () => {
  it('counts each student once, whatever they change their stars to', async () => {
    const [sam, kim] = [await addStudent(), await addStudent()];

    expect((await rate(sam, 5)).body).toEqual({ quickRatings: [5] });
    expect((await rate(kim, 2.5)).body).toEqual({ quickRatings: [2.5, 5] });
    expect((await rate(sam, 3)).body).toEqual({ quickRatings: [2.5, 3] });
    expect(await starsOn()).toEqual([2.5, 3]);

    const session = await signedIn(sam);
    const { body } = await session.get('/api/v2/users/validate');
    expect(body.data.quickRatings).toEqual({ [UNIT]: 3 });
  });

  it('counts a student once when many taps arrive together', async () => {
    const sam = await addStudent();

    await Promise.all([1, 2, 3, 4, 5, 1, 2, 3, 4, 5].map((n) => rate(sam, n)));

    expect(await starsOn()).toHaveLength(1);
  });

  it('forgets the stars with 0, and the unit is unrated again', async () => {
    const sam = await addStudent();
    await rate(sam, 4);

    expect((await rate(sam, 0)).body).toEqual({ quickRatings: [] });

    expect(await starsOn()).toBeUndefined();
    expect((await User.findById(sam))!.quickRatings!.size).toBe(0);
  });

  it.each([5.5, -1, 3.3, 'many', null, undefined, { $gt: 0 }, [4, 5]])(
    'answers 400 to %j and keeps the old stars',
    async (stars) => {
      const sam = await addStudent();
      await rate(sam, 4);

      expect((await rate(sam, stars)).status).toBe(400);

      expect(await starsOn()).toEqual([4]);
    }
  );

  it('takes a unit code with four letters, in capitals too', async () => {
    const unit = await Unit.findOne({ unitCode: UNIT }).lean();
    const { _id, ...fields } = unit!;
    await Unit.collection.insertOne({ ...fields, unitCode: 'dpsy5101' });

    expect((await rate(await addStudent(), 4, 'DPSY5101')).status).toBe(200);

    expect(await starsOn('dpsy5101')).toEqual([4]);
  });

  it('refuses visitors, staff, unknown units and units already reviewed', async () => {
    const { token, cookies } = await getCsrf(global.app);
    const visitor = await request(global.app)
      .put(`/api/v2/reviews/${UNIT}/quick-rating`)
      .set('Cookie', cookies.join('; '))
      .set('x-csrf-token', token)
      .send({ stars: 5 });
    expect(visitor.status).toBe(401);

    const staff = await addStudent('sam.lee@monash.edu');
    expect((await rate(staff, 5)).status).toBe(403);

    const sam = await addStudent();
    expect((await rate(sam, 5, 'abc0000')).status).toBe(404);

    await review(sam);
    expect((await rate(sam, 5)).status).toBe(409);
    expect(await starsOn()).toBeUndefined();
  });

  it('gives way to a full review, and stays away when that is deleted', async () => {
    const [sam, kim] = [await addStudent(), await addStudent()];
    await rate(sam, 5);
    await rate(kim, 1);

    const { body } = await review(sam);
    expect(await starsOn()).toEqual([1]);

    await (await signedIn(sam)).delete(`/api/v2/reviews/delete/${body._id}`);
    expect(await starsOn()).toEqual([1]);
    expect(await Review.findById(body._id)).toBeNull();
  });

  it('goes with the account, and comes back when that is restored', async () => {
    const [sam, kim] = [await addStudent(), await addStudent()];
    await rate(sam, 5);
    await rate(sam, 4, 'fit2095');
    await rate(kim, 2);

    await (await signedIn(sam)).delete(`/api/v2/users/delete/${sam}`);
    expect(await starsOn()).toEqual([2]);
    expect(await starsOn('fit2095')).toBeUndefined();
    await rate(kim, 3);
    expect(await starsOn()).toEqual([3]);

    await UserRepository.restoreById(new Types.ObjectId(sam));
    expect(await starsOn()).toEqual([3, 5]);
    expect(await starsOn('fit2095')).toEqual([4]);
  });

  it('never shows others who rated what', async () => {
    const sam = await addStudent();
    await rate(sam, 5);
    const { username } = (await User.findById(sam))!;

    const profile = await request(global.app).get(`/api/v2/users/${username}`);

    expect(profile.status).toBe(200);
    expectPublicUserFields(profile.body);
  });
});

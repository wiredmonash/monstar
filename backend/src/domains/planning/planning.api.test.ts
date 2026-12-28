import { randomUUID } from 'crypto';

import mongoose from 'mongoose';

import { UserRepository } from '@domains/identity/users';
import { addUser, signedIn } from '@shared/testing/helpers';

const id = randomUUID();
const plans = {
  active: id,
  plans: [{ id, name: 'My plan', text: 'v=1&y=2027-3&d=FIT1045.1047!' }],
};

const records = () => mongoose.connection.collection('planning');

const url = (userId: string) => `/api/v2/users/${userId}/planning`;
const get = async (userId: string, as = userId, admin = false) =>
  (await signedIn(as, admin)).get(url(userId));
const put = async (userId: string, body: object, as = userId, admin = false) =>
  (await signedIn(as, admin)).put(url(userId)).send(body);

describe('saved plans', () => {
  it('gives back what it saved, apart from the grades', async () => {
    const userId = await addUser();
    const saved = await put(userId, { version: 0, data: plans });
    expect(saved.body).toEqual({ version: 1 });
    expect((await get(userId)).body).toEqual({ version: 1, data: plans });
    const student = await signedIn(userId);
    const marks = await student.get(`/api/v2/users/${userId}/grades`);
    expect(marks.body).toEqual({ version: 0, data: null });
  });

  it('refuses other students and admins (403)', async () => {
    const owner = await addUser();
    await put(owner, { version: 0, data: plans });
    for (const admin of [false, true]) {
      const as = await addUser({ admin });
      expect((await get(owner, as, admin)).status).toBe(403);
      const body = { version: 1, data: plans };
      expect((await put(owner, body, as, admin)).status).toBe(403);
    }
  });

  it('refuses a late save to a deleted account and restores its plans untouched', async () => {
    const userId = await addUser();
    await put(userId, { version: 0, data: plans });
    const student = await signedIn(userId);
    const gone = await student.delete(`/api/v2/users/delete/${userId}`);
    expect(gone.status).toBe(200);

    expect((await get(userId)).status).toBe(404);
    for (const version of [0, 1]) {
      const late = { version, data: { active: null, plans: [] } };
      expect((await put(userId, late)).status).toBe(404);
    }

    await UserRepository.restoreById(new mongoose.Types.ObjectId(userId));
    expect((await get(userId)).body).toEqual({ version: 1, data: plans });
  });

  it('refuses an old version and answers with the newer save (409)', async () => {
    const userId = await addUser();
    await put(userId, { version: 0, data: plans });
    const newer = { ...plans, active: randomUUID() };
    const saved = await put(userId, { version: 1, data: newer });
    expect(saved.status).toBe(200);
    for (const version of [0, 1, 3]) {
      const res = await put(userId, { version, data: plans });
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ version: 2, data: newer });
    }
  });

  it('lets one of two devices win when both save at once', async () => {
    const userId = await addUser();
    const answers = await Promise.all(
      [randomUUID(), randomUUID(), null].map((active) =>
        put(userId, { version: 0, data: { ...plans, active } })
      )
    );
    expect(answers.map((res) => res.status).sort()).toEqual([200, 409, 409]);
  });

  it('keeps nothing for an account that is gone (404)', async () => {
    const gone = new mongoose.Types.ObjectId().toString();
    expect((await get(gone)).status).toBe(404);
    const res = await put(gone, { version: 0, data: plans });
    expect(res.status).toBe(404);
    expect(await records().countDocuments()).toBe(0);
  });

  it('drops fields it does not know', async () => {
    const userId = await addUser();
    const data = { ...plans, admin: true };
    data.plans = [{ ...plans.plans[0], extra: {} } as never];
    await put(userId, { version: 0, data });
    expect((await get(userId)).body.data).toEqual(plans);
  });

  const onePlan = (change: object) => ({
    ...plans,
    plans: [{ ...plans.plans[0], ...change }],
  });

  it.each([
    ['no data', null],
    ['no plans', { active: id }],
    ['a list', []],
    ['grades', { version: 1, units: [] }],
    [
      'the same id twice',
      { ...plans, plans: [...plans.plans, ...plans.plans] },
    ],
    ['a plan that is nothing', { ...plans, plans: [null] }],
    ['an id that is a number', onePlan({ id: 1 })],
    ['an open plan that is no id', { ...plans, active: '1' }],
    [
      '31 plans',
      {
        ...plans,
        plans: Array.from({ length: 31 }, () => ({
          ...plans.plans[0],
          id: randomUUID(),
        })),
      },
    ],
    ['a plan with no name', onePlan({ name: '' })],
    ['a plan that is too long', onePlan({ text: 'a'.repeat(4001) })],
    ['a plan with odd characters', onePlan({ text: 'v=1\n' })],
  ])('refuses %s (400)', async (_, data) => {
    const userId = await addUser();
    const res = await put(userId, { version: 0, data });
    expect(res.status).toBe(400);
    expect((await get(userId)).body.version).toBe(0);

    await put(userId, { version: 0, data: plans });
    const update = await put(userId, { version: 1, data });
    expect(update.status).toBe(400);
    expect((await get(userId)).body).toEqual({ version: 1, data: plans });
  });
});

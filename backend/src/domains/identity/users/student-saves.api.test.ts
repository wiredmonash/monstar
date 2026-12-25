import mongoose from 'mongoose';
import request from 'supertest';

import { accessTokenCookie, getCsrf } from '@shared/testing/helpers';

const task = {
  id: 1,
  name: 'Exam',
  weight: 60,
  mark: null,
  outOf: 100,
  hurdle: 45,
  guess: 71,
};
const unit = {
  id: 1,
  code: 'FIT2004',
  name: 'Algorithms and data structures',
  level: 2,
  creditPoints: 6,
  tasks: [task],
  mark: null,
  outcome: null,
  guess: null,
};
const grades = {
  version: 1,
  units: [unit],
  targetWam: 75,
  laterUnits: 4,
  malaysia: false,
};
const plans = {
  active: 1,
  plans: [{ id: 1, name: 'My plan', text: 'v=1&y=2027-3&d=FIT1045.1047!' }],
};

const users = () => mongoose.connection.collection('users');

const addUser = async (extra: object = {}) => {
  const _id = new mongoose.Types.ObjectId();
  const name = `student${_id}`;
  await users().insertOne({
    _id,
    username: name,
    email: `${name}@example.com`,
    admin: false,
    ...extra,
  });
  return _id.toString();
};

const url = (userId: string, kind = 'grades') =>
  `/api/v2/users/${userId}/saves/${kind}`;

/** Saves `body` for `userId`, signed in as `as` (null for signed out). */
const put = async (
  userId: string,
  body: object,
  { kind = 'grades', as = userId as string | null, admin = false } = {}
) => {
  const { token, cookies } = await getCsrf(global.app);
  if (as) cookies.push(accessTokenCookie(as, admin));
  return request(global.app)
    .put(url(userId, kind))
    .set('Cookie', cookies.join('; '))
    .set('x-csrf-token', token)
    .send(body);
};

const get = (userId: string, kind = 'grades', as = userId, admin = false) =>
  request(global.app)
    .get(url(userId, kind))
    .set('Cookie', accessTokenCookie(as, admin));

describe('student saves', () => {
  it('starts empty at version 0', async () => {
    const res = await get(await addUser());
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ version: 0, data: null });
  });

  it.each([
    ['grades', grades],
    ['plans', plans],
  ])('gives back the %s it saved, uncached', async (kind, data) => {
    const userId = await addUser();
    const saved = await put(userId, { version: 0, data }, { kind });
    expect(saved.status).toBe(200);
    expect(saved.body).toEqual({ version: 1 });

    const res = await get(userId, kind);
    expect(res.body).toEqual({ version: 1, data });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(saved.headers['cache-control']).toBe('no-store');
  });

  it('keeps the two kinds apart', async () => {
    const userId = await addUser();
    await put(userId, { version: 0, data: grades });
    expect((await get(userId, 'plans')).body).toEqual({
      version: 0,
      data: null,
    });
  });

  it('refuses an old version and answers with the newer save (409)', async () => {
    const userId = await addUser();
    await put(userId, { version: 0, data: grades });
    const newer = { ...grades, targetWam: 80 };
    expect((await put(userId, { version: 1, data: newer })).status).toBe(200);

    for (const version of [0, 1, 3]) {
      const res = await put(userId, { version, data: grades });
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ version: 2, data: newer });
    }
    expect((await get(userId)).body.data).toEqual(newer);
  });

  it('lets one of two devices win when both save at once', async () => {
    const userId = await addUser();
    const answers = await Promise.all(
      [60, 70, 80].map((targetWam) =>
        put(userId, { version: 0, data: { ...grades, targetWam } })
      )
    );
    expect(answers.map((res) => res.status).sort()).toEqual([200, 409, 409]);
    expect((await get(userId)).body.version).toBe(1);
  });

  it('never creates an account, or brings a deleted one back', async () => {
    const gone = new mongoose.Types.ObjectId().toString();
    expect((await get(gone)).status).toBe(404);
    expect((await put(gone, { version: 0, data: grades })).status).toBe(404);
    expect(
      await users().countDocuments({ _id: new mongoose.Types.ObjectId(gone) })
    ).toBe(0);
  });

  it('deletes the marks with the account', async () => {
    const userId = await addUser();
    const saved = await put(userId, { version: 0, data: grades });
    expect(saved.status).toBe(200);
    const holders = { savedGrades: { $exists: true } };
    expect(await users().countDocuments(holders)).toBe(1);
    const { token, cookies } = await getCsrf(global.app);
    const res = await request(global.app)
      .delete(`/api/v2/users/delete/${userId}`)
      .set('Cookie', [...cookies, accessTokenCookie(userId)].join('; '))
      .set('x-csrf-token', token);
    expect(res.status).toBe(200);
    expect(await users().countDocuments(holders)).toBe(0);
  });
});

describe('student saves are private', () => {
  it('refuses other students and admins (403)', async () => {
    const owner = await addUser();
    const other = await addUser();
    const admin = await addUser({ admin: true });
    await put(owner, { version: 0, data: grades });

    for (const [as, isAdmin] of [
      [other, false],
      [admin, true],
    ] as const) {
      const read = await get(owner, 'grades', as, isAdmin);
      expect(read.status).toBe(403);
      expect(read.text).not.toContain('FIT2004');

      const write = await put(
        owner,
        { version: 1, data: { ...grades, units: [] } },
        { as, admin: isAdmin }
      );
      expect(write.status).toBe(403);
      expect(write.text).not.toContain('FIT2004');
    }
    expect((await get(owner)).body).toEqual({ version: 1, data: grades });
  });

  it('refuses a signed-out visitor (401)', async () => {
    const userId = await addUser();
    expect((await request(global.app).get(url(userId))).status).toBe(401);
    const res = await put(userId, { version: 0, data: grades }, { as: null });
    expect(res.status).toBe(401);
  });

  it('refuses a save without a CSRF token (403)', async () => {
    const userId = await addUser();
    const res = await request(global.app)
      .put(url(userId))
      .set('Cookie', accessTokenCookie(userId))
      .send({ version: 0, data: grades });
    expect(res.status).toBe(403);
    expect((await get(userId)).body.version).toBe(0);
  });

  it('is in no other answer about users', async () => {
    const userId = await addUser();
    await put(userId, { version: 0, data: grades });
    await put(userId, { version: 0, data: plans }, { kind: 'plans' });
    const { username } = (await users().findOne({
      _id: new mongoose.Types.ObjectId(userId),
    }))!;

    for (const [path, admin] of [
      ['validate', false],
      ['me', false],
      [username, false],
      ['', true],
    ] as const) {
      const res = await request(global.app)
        .get(`/api/v2/users/${path}`)
        .set('Cookie', accessTokenCookie(userId, admin));
      expect(res.status).toBe(200);
      expect(res.text).toContain(userId);
      expect(res.text).not.toMatch(/saved(Grades|Plans)|FIT2004|My plan/);
    }
  });
});

describe('student saves are checked', () => {
  const units = (count: number) =>
    Array.from({ length: count }, (_, id) => ({ ...unit, id }));
  const tasks = (count: number, name = '') =>
    Array.from({ length: count }, (_, id) => ({ ...task, id, name }));
  const onePlan = (change: object) => ({
    ...plans,
    plans: [{ ...plans.plans[0], ...change }],
  });

  it('drops fields it does not know', async () => {
    const userId = await addUser();
    const data = {
      ...grades,
      admin: true,
      units: [{ ...unit, $where: 'x', tasks: [{ ...task, extra: {} }] }],
    };
    expect((await put(userId, { version: 0, data })).status).toBe(200);
    expect((await get(userId)).body.data).toEqual(grades);
  });

  it.each([
    ['no data', 'grades', null],
    ['a list', 'grades', []],
    ['an unknown version', 'grades', { ...grades, version: 2 }],
    ['101 units', 'grades', { ...grades, units: units(101) }],
    ['the same unit id twice', 'grades', { ...grades, units: [unit, unit] }],
    [
      '51 assessments',
      'grades',
      { ...grades, units: [{ ...unit, tasks: tasks(51) }] },
    ],
    [
      'a long name',
      'grades',
      { ...grades, units: [{ ...unit, name: 'a'.repeat(201) }] },
    ],
    [
      'a mark over 100',
      'grades',
      { ...grades, units: [{ ...unit, mark: 101 }] },
    ],
    [
      'a mark that is text',
      'grades',
      { ...grades, units: [{ ...unit, mark: '80' }] },
    ],
    [
      'an unknown outcome',
      'grades',
      { ...grades, units: [{ ...unit, outcome: 'XX' }] },
    ],
    ['grades as plans', 'plans', grades],
    [
      '31 plans',
      'plans',
      {
        ...plans,
        plans: Array.from({ length: 31 }, (_, id) => ({
          ...plans.plans[0],
          id,
        })),
      },
    ],
    ['a plan with no name', 'plans', onePlan({ name: '' })],
    ['a plan that is too long', 'plans', onePlan({ text: 'a'.repeat(4001) })],
    ['a plan with odd characters', 'plans', onePlan({ text: 'v=1\n' })],
  ])('refuses %s (400)', async (_, kind, data) => {
    const userId = await addUser();
    const res = await put(userId, { version: 0, data }, { kind });
    expect(res.status).toBe(400);
    expect((await get(userId, kind)).body.version).toBe(0);
  });

  it.each([undefined, -1, 0.5, '0', { $gt: 0 }])(
    'refuses version %j (400)',
    async (version) => {
      const res = await put(await addUser(), { version, data: grades });
      expect(res.status).toBe(400);
    }
  );

  it('takes a full degree, and refuses what is far larger (413)', async () => {
    const userId = await addUser();
    const degree = units(48).map((u) => ({
      ...u,
      tasks: tasks(8, 'Assignment 1'),
    }));
    const saved = await put(userId, {
      version: 0,
      data: { ...grades, units: degree },
    });
    expect(saved.status).toBe(200);

    const huge = units(100).map((u) => ({ ...u, tasks: tasks(9) }));
    const res = await put(userId, {
      version: 1,
      data: { ...grades, units: huge },
    });
    expect(res.status).toBe(413);
    expect((await get(userId)).body.version).toBe(1);
  });

  it('knows no other kind (404)', async () => {
    const userId = await addUser();
    for (const kind of ['password', 'constructor', '__proto__'])
      expect((await get(userId, kind)).status).toBe(404);
  });
});

import { randomUUID } from 'crypto';

import mongoose from 'mongoose';
import request from 'supertest';

import { User } from '@domains/identity/users';
import {
  accessTokenCookie,
  addUser,
  getCsrf,
  signedIn,
} from '@shared/testing/helpers';

const task = {
  id: 1,
  name: 'Quizzes',
  weight: 60,
  marks: [7.5, null, 0],
  outOf: 10,
  hurdle: 45,
  guess: 71,
};
const unit = {
  id: randomUUID(),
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
const records = () => mongoose.connection.collection('grades');
const users = () => mongoose.connection.collection('users');

const url = (userId: string) => `/api/v2/users/${userId}/grades`;
const get = async (userId: string, as = userId, admin = false) =>
  (await signedIn(as, admin)).get(url(userId));
const put = async (userId: string, body: object, as = userId, admin = false) =>
  (await signedIn(as, admin)).put(url(userId)).send(body);
const deleteAccount = async (userId: string) =>
  (await signedIn(userId)).delete(`/api/v2/users/delete/${userId}`);

describe('saved grades', () => {
  it('starts empty at version 0', async () => {
    const res = await get(await addUser());
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ version: 0, data: null });
  });

  it('gives back what it saved, uncached', async () => {
    const userId = await addUser();
    const saved = await put(userId, { version: 0, data: grades });
    expect(saved.status).toBe(200);
    expect(saved.body).toEqual({ version: 1 });

    const res = await get(userId);
    expect(res.body).toEqual({ version: 1, data: grades });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(saved.headers['cache-control']).toBe('no-store');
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
    expect(await records().countDocuments()).toBe(0);
  });

  it('deletes the marks with the account', async () => {
    const userId = await addUser();
    const saved = await put(userId, { version: 0, data: grades });
    expect(saved.status).toBe(200);
    expect(await records().countDocuments()).toBe(1);
    expect((await deleteAccount(userId)).status).toBe(200);
    expect(await records().countDocuments()).toBe(0);
  });

  it('deletes marks that arrive while the account is being deleted', async () => {
    const userId = await addUser();
    const remove = User.collection.findOneAndDelete.bind(User.collection);
    vi.spyOn(User.collection, 'findOneAndDelete').mockImplementationOnce(
      (async (...args: Parameters<typeof remove>) => {
        expect((await put(userId, { version: 0, data: grades })).status).toBe(
          200
        );
        return remove(...args);
      }) as never
    );
    expect((await deleteAccount(userId)).status).toBe(200);
    expect(await records().countDocuments()).toBe(0);
  });
});

describe('saved grades are private', () => {
  it('refuses other students and admins (403)', async () => {
    const owner = await addUser();
    const other = await addUser();
    const admin = await addUser({ admin: true });
    await put(owner, { version: 0, data: grades });

    for (const [as, isAdmin] of [
      [other, false],
      [admin, true],
    ] as const) {
      const read = await get(owner, as, isAdmin);
      expect(read.status).toBe(403);
      expect(read.text).not.toContain('FIT2004');

      const write = await put(
        owner,
        { version: 1, data: { ...grades, units: [] } },
        as,
        isAdmin
      );
      expect(write.status).toBe(403);
      expect(write.text).not.toContain('FIT2004');
    }
    expect((await get(owner)).body).toEqual({ version: 1, data: grades });
  });

  it('refuses a signed-out visitor (401)', async () => {
    const userId = await addUser();
    expect((await request(global.app).get(url(userId))).status).toBe(401);
    const { token, cookies } = await getCsrf(global.app);
    const res = await request(global.app)
      .put(url(userId))
      .set('Cookie', cookies.join('; '))
      .set('x-csrf-token', token)
      .send({ version: 0, data: grades });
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
      expect(res.text).not.toMatch(/FIT2004/);
    }
  });
});

describe('saved grades are checked', () => {
  const units = (count: number) =>
    Array.from({ length: count }, () => ({ ...unit, id: randomUUID() }));
  const tasks = (count: number, name = '') =>
    Array.from({ length: count }, (_, id) => ({ ...task, id, name }));
  const withTask = (change: object) => ({
    ...grades,
    units: [{ ...unit, tasks: [{ ...task, ...change }] }],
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
    ['no data', null],
    ['no units', { ...grades, units: undefined }],
    ['a unit that is nothing', { ...grades, units: [null] }],
    ['a name that is a number', { ...grades, units: [{ ...unit, name: 5 }] }],
    ['a name that is null', { ...grades, units: [{ ...unit, name: null }] }],
    ['a setting that is text', { ...grades, malaysia: 'yes' }],
    ['a unit id that is a number', { ...grades, units: [{ ...unit, id: 1 }] }],
    ['an assessment out of 0', withTask({ outOf: 0 })],
    ['an assessment without marks', withTask({ marks: undefined })],
    ['marks that are null', withTask({ marks: null })],
    ['an empty list of marks', withTask({ marks: [] })],
    ['51 marks', withTask({ marks: Array(51).fill(1) })],
    ['a list with text in it', withTask({ marks: [1, '2'] })],
    ['a list with a list in it', withTask({ marks: [1, [2]] })],
    ['a mark below 0 in a list', withTask({ marks: [1, -1] })],
    ['a mark over 10 000 in a list', withTask({ marks: [1, 10_001] })],
    ['a list', []],
    ['an unknown version', { ...grades, version: 2 }],
    ['101 units', { ...grades, units: units(101) }],
    ['the same unit id twice', { ...grades, units: [unit, unit] }],
    ['51 assessments', { ...grades, units: [{ ...unit, tasks: tasks(51) }] }],
    ['a long name', { ...grades, units: [{ ...unit, name: 'a'.repeat(201) }] }],
    ['a mark over 100', { ...grades, units: [{ ...unit, mark: 101 }] }],
    ['a mark that is text', { ...grades, units: [{ ...unit, mark: '80' }] }],
    ['an unknown outcome', { ...grades, units: [{ ...unit, outcome: 'XX' }] }],
  ])('refuses %s (400)', async (_, data) => {
    const userId = await addUser();
    const res = await put(userId, { version: 0, data });
    expect(res.status).toBe(400);
    expect((await get(userId)).body.version).toBe(0);

    await put(userId, { version: 0, data: grades });
    const update = await put(userId, { version: 1, data });
    expect(update.status).toBe(400);
    expect((await get(userId)).body).toEqual({ version: 1, data: grades });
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

    const huge = units(100).map((u) => ({ ...u, tasks: tasks(50) }));
    const res = await put(userId, {
      version: 1,
      data: { ...grades, units: huge },
    });
    expect(res.status).toBe(413);
    expect((await get(userId)).body.version).toBe(1);
  });
});

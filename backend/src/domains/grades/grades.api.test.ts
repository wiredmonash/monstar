import mongoose from 'mongoose';
import request from 'supertest';

import { User, UserRepository, UserService } from '@domains/identity/users';
import {
  accessTokenCookie,
  addUser,
  getCsrf,
  signedIn,
} from '@shared/testing/helpers';

const grades = 'aXY.bXkgbWFya3M';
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
    const newer = 'aXY.bmV3ZXIgbWFya3M';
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
      ['a.a', 'b.b', 'c.c'].map((data) => put(userId, { version: 0, data }))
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

  it('refuses a late save to a deleted account and restores its marks untouched', async () => {
    const userId = await addUser();
    await put(userId, { version: 0, data: grades });
    expect((await deleteAccount(userId)).status).toBe(200);

    expect((await get(userId)).status).toBe(404);
    for (const version of [0, 1]) {
      const late = { version, data: 'aXY.bGF0ZSBtYXJrcw' };
      expect((await put(userId, late)).status).toBe(404);
    }

    await UserRepository.restoreById(new mongoose.Types.ObjectId(userId));
    expect((await get(userId)).body).toEqual({ version: 1, data: grades });
  });

  it('says "User not found" once the account is gone, so the page clears its marks', async () => {
    const userId = await addUser();
    const student = await signedIn(userId);
    expect((await deleteAccount(userId)).status).toBe(200);
    const answers = [
      await student.get('/api/v2/users/validate'),
      await student.get(url(userId)),
      await student.put(url(userId)).send({ version: 0, data: grades }),
    ];
    expect(answers.map(({ status, body }) => [status, body.message])).toEqual(
      answers.map(() => [404, 'User not found'])
    );
  });

  it('keeps no marks that arrive while the account is being purged', async () => {
    const userId = await addUser({ deletedAt: new Date(0) });
    const remove = User.collection.findOneAndDelete.bind(User.collection);
    vi.spyOn(User.collection, 'findOneAndDelete').mockImplementationOnce(
      async (...args: Parameters<typeof remove>) => {
        expect((await put(userId, { version: 0, data: grades })).status).toBe(
          404
        );
        return remove(...args);
      }
    );
    expect(await UserService.purgeDeletedUsers()).toEqual({
      purged: 1,
      failed: 0,
    });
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
      expect(read.text).not.toContain(grades);

      const write = await put(owner, { version: 1, data: 'a.a' }, as, isAdmin);
      expect(write.status).toBe(403);
      expect(write.text).not.toContain(grades);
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
    const username = 'student';
    const userId = await addUser({ username });
    await put(userId, { version: 0, data: grades });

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
      expect(res.text).not.toContain(grades);
    }
  });
});

describe('saved grades are checked', () => {
  const plain = { units: [{ code: 'FIT2004', mark: 80 }] };

  it.each([
    ['nothing', null],
    ['empty text', ''],
    ['marks that are not encrypted', plain],
    ['marks that are not encrypted, as text', JSON.stringify(plain)],
    ['a list', [grades]],
    ['more than 100 000 characters', `a.${'b'.repeat(99_999)}`],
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

  it('takes 100 000 characters, and refuses what is far larger (413)', async () => {
    const userId = await addUser();
    const data = `a.${'b'.repeat(99_998)}`;
    expect((await put(userId, { version: 0, data })).status).toBe(200);

    const res = await put(userId, { version: 1, data: data + data });
    expect(res.status).toBe(413);
    expect((await get(userId)).body.version).toBe(1);
  });
});

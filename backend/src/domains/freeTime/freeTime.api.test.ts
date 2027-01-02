import mongoose from 'mongoose';
import request from 'supertest';

import { User, UserRepository } from '@domains/identity/users';
import {
  accessTokenCookie,
  addUser,
  getCsrf,
  signedIn,
} from '@shared/testing/helpers';

const groups = () => mongoose.connection.collection('groups');
const timetables = () => mongoose.connection.collection('timetables');

const own = (userId: string, path = 'groups') =>
  `/api/v2/users/${userId}/${path}`;
const title = 'aXY.dGl0bGU';
const times = 'aXY.dGltZXM';
const newer = 'aXY.bmV3ZXI';

const create = async (userId: string, body: object = { title, data: times }) =>
  (await signedIn(userId)).post(own(userId)).send(body);
const list = async (userId: string) =>
  (await signedIn(userId)).get(own(userId));
const sendTimes =
  (method: 'post' | 'put') =>
  async (groupId: string, userId: string, body: object = { data: times }) =>
    (await signedIn(userId))
      [method](own(userId, `groups/${groupId}`))
      .send(body);
const join = sendTimes('post');
const replace = sendTimes('put');
const leave = async (groupId: string, userId: string) =>
  (await signedIn(userId)).delete(own(userId, `groups/${groupId}`));
const invite = (groupId: string) =>
  request(global.app).get(`/api/v2/groups/${groupId}`);
const deleteAccount = async (userId: string) =>
  (await signedIn(userId)).delete(`/api/v2/users/delete/${userId}`);

const groupOf = async (...userIds: string[]) => {
  const [first, ...others] = userIds;
  const { id } = (await create(first)).body;
  for (const userId of others)
    expect((await join(id, userId)).status).toBe(200);
  return id;
};

describe('groups', () => {
  it('shows the times of every member to every member, and no account', async () => {
    const [mia, sam] = [await addUser(), await addUser()];
    const made = await create(mia);
    expect(made.status).toBe(201);
    const { id } = made.body;
    expect(id).toMatch(/^[\w-]{22}$/);

    const joined = await join(id, sam, { data: newer });
    expect(joined.status).toBe(200);
    for (const [userId, own] of [
      [mia, 0],
      [sam, 1],
    ] as const) {
      const res = await list(userId);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body).toEqual([
        {
          id,
          title,
          members: [times, newer].map((data, i) => ({
            me: i === own,
            data,
            checkedAt: expect.any(String),
          })),
        },
      ]);
      expect(res.text).not.toContain(mia);
      expect(res.text).not.toContain(sam);
    }
    expect(joined.body).toEqual((await list(sam)).body[0]);
  });

  it('shows a visitor with the link the title only', async () => {
    const mia = await addUser();
    const id = await groupOf(mia);
    const res = await invite(id);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ title, full: false });
    expect((await invite('unknown')).status).toBe(404);
  });

  it('keeps a group to its members, and each account to its owner', async () => {
    const [mia, sam, admin] = [
      await addUser(),
      await addUser(),
      await addUser({ admin: true }),
    ];
    const id = await groupOf(mia);
    expect((await list(sam)).body).toEqual([]);
    expect((await list(admin)).body).toEqual([]);

    for (const student of [await signedIn(sam), await signedIn(admin, true)]) {
      const answers = [
        await student.get(own(mia)),
        await student.post(own(mia)).send({ title, data: times }),
        await student.post(own(mia, `groups/${id}`)).send({ data: newer }),
        await student.put(own(mia, `groups/${id}`)).send({ data: newer }),
        await student.delete(own(mia, `groups/${id}`)),
        await student.post(own(mia, 'calendar')).send({ link: '' }),
      ];
      expect(answers.map(({ status }) => status)).toEqual(
        answers.map(() => 403)
      );
    }
    expect((await list(mia)).body).toMatchObject([
      { id, members: [{ data: times }] },
    ]);
  });

  it('replaces your own times, and nobody else', async () => {
    const [mia, sam] = [await addUser(), await addUser()];
    const id = await groupOf(mia, sam);
    await groups().updateOne(
      {},
      { $set: { 'members.$[].checkedAt': new Date(0) } }
    );

    const res = await replace(id, sam, { data: newer });

    const [first, second] = res.body.members;
    expect(first).toMatchObject({ data: times, me: false });
    expect(new Date(first.checkedAt).getTime()).toBe(0);
    expect(second).toMatchObject({ data: newer, me: true });
    expect(Date.now() - Date.parse(second.checkedAt)).toBeLessThan(60_000);
  });

  it('takes ten members, also when the last place goes to two at once', async () => {
    const students = await Promise.all(
      Array.from({ length: 11 }, () => addUser())
    );
    const id = await groupOf(...students.slice(0, 9));
    const answers = await Promise.all(
      students.slice(9).map((userId) => join(id, userId))
    );
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect((await invite(id)).body).toEqual({ title, full: true });
    expect((await join(id, students[0], { data: newer })).status).toBe(200);
    expect((await list(students[0])).body[0].members).toHaveLength(10);
  });

  it('deletes your times when you leave, and the group with its last member', async () => {
    const [mia, sam] = [await addUser(), await addUser()];
    const id = await groupOf(mia, sam);
    await groupOf(mia);

    expect((await leave(id, mia)).status).toBe(204);
    expect((await replace(id, mia)).status).toBe(404);
    expect((await list(mia)).body).toHaveLength(1);
    expect((await list(sam)).body[0].members).toHaveLength(1);

    expect((await leave(id, sam)).status).toBe(204);
    expect(await groups().countDocuments()).toBe(1);
    expect((await join(id, sam)).status).toBe(404);
  });

  it('refuses a 21st group (409)', async () => {
    const mia = await addUser();
    for (let i = 0; i < 20; i++) expect((await create(mia)).status).toBe(201);
    expect((await create(mia)).status).toBe(409);
  });

  it('deletes a group that nobody opened for 180 days', async () => {
    const mia = await addUser();
    await groupOf(mia);
    const indexes = await groups().indexes();
    expect(indexes).toContainEqual(
      expect.objectContaining({
        key: { usedAt: 1 },
        expireAfterSeconds: 180 * 24 * 60 * 60,
      })
    );

    await groups().updateOne({}, { $set: { usedAt: new Date(0) } });
    await list(mia);
    const group = await groups().findOne({});
    expect(Date.now() - group!.usedAt.getTime()).toBeLessThan(60_000);
  });

  it('needs a sign-in and a CSRF token', async () => {
    const mia = await addUser();
    const id = await groupOf(mia);
    const { token, cookies } = await getCsrf(global.app);
    const visitor = request
      .agent(global.app)
      .set('Cookie', cookies.join('; '))
      .set('x-csrf-token', token);
    const answers = [
      await visitor.get(own(mia)),
      await visitor.post(own(mia)).send({ title, data: times }),
      await visitor.post(own(mia, `groups/${id}`)).send({ data: times }),
      await visitor.put(own(mia, `groups/${id}`)).send({ data: times }),
      await visitor.delete(own(mia, `groups/${id}`)),
      await visitor.post(own(mia, 'calendar')).send({ link: '' }),
    ];
    expect(answers.map(({ status }) => status)).toEqual(answers.map(() => 401));
    const forged = await request(global.app)
      .put(own(mia, `groups/${id}`))
      .set('Cookie', accessTokenCookie(mia))
      .send({ data: newer });
    expect(forged.status).toBe(403);
  });

  it.each([
    ['nothing', undefined],
    ['times that are not encrypted', { busy: {} }],
    ['plain text', 'Monday 10 to 12'],
    ['more than 50 000 characters', `a.${'b'.repeat(50_000)}`],
  ])('refuses %s (400)', async (_, data) => {
    const [mia, sam] = [await addUser(), await addUser()];
    expect((await create(mia, { title, data })).status).toBe(400);
    expect((await create(mia, { title: data, data: times })).status).toBe(400);

    const id = await groupOf(mia);
    expect((await replace(id, mia, { data })).status).toBe(400);
    expect((await join(id, sam, { data })).status).toBe(400);
    expect((await list(mia)).body[0].members).toMatchObject([{ data: times }]);
  });
});

describe('a deleted account', () => {
  it('leaves its groups at once, and keeps its timetable until it is erased', async () => {
    const [mia, sam] = [await addUser(), await addUser()];
    await groupOf(mia);
    await groupOf(mia, sam);
    await (await signedIn(mia))
      .put(own(mia, 'timetable'))
      .send({ version: 0, data: times });
    expect(await timetables().countDocuments()).toBe(1);

    expect((await deleteAccount(mia)).status).toBe(200);

    expect(await groups().countDocuments()).toBe(1);
    expect((await list(sam)).body[0].members).toHaveLength(1);
    const student = await signedIn(mia);
    expect((await student.get(own(mia, 'timetable'))).status).toBe(404);
    expect(await timetables().countDocuments()).toBe(1);

    await UserRepository.deleteById(mia);
    expect(await timetables().countDocuments()).toBe(0);
  });

  it('leaves nothing behind that arrives during or after the deletion', async () => {
    const [mia, sam] = [await addUser(), await addUser()];
    const id = await groupOf(sam);
    const update = User.collection.updateOne.bind(User.collection);
    vi.spyOn(User.collection, 'updateOne').mockImplementationOnce(
      async (...args: Parameters<typeof update>) => {
        expect((await join(id, mia)).status).toBe(200);
        return update(...args);
      }
    );
    expect((await deleteAccount(mia)).status).toBe(200);
    expect((await list(sam)).body[0].members).toHaveLength(1);

    for (const res of [await join(id, mia), await create(mia)]) {
      expect(res.status).toBe(404);
      expect(res.body.message).toBe('User not found');
    }
    expect((await list(sam)).body[0].members).toHaveLength(1);
    expect(await groups().countDocuments()).toBe(1);
  });
});

describe('the saved timetable', () => {
  const url = (userId: string) => own(userId, 'timetable');

  it('saves like the marks do, for its owner only', async () => {
    const [mia, sam] = [await addUser(), await addUser()];
    const student = await signedIn(mia);
    expect((await student.get(url(mia))).body).toEqual({
      version: 0,
      data: null,
    });
    const save = { version: 0, data: times };
    expect((await student.put(url(mia)).send(save)).body).toEqual({
      version: 1,
    });
    expect((await student.put(url(mia)).send(save)).status).toBe(409);
    expect((await student.get(url(mia))).body).toEqual({
      version: 1,
      data: times,
    });
    expect((await (await signedIn(sam)).get(url(mia))).status).toBe(403);
    expect(
      await mongoose.connection.collection('grades').countDocuments()
    ).toBe(0);
  });
});

describe('the calendar behind a link', () => {
  const link = 'https://my-timetable.monash.edu/odd/rest/calendar/ical/example';
  const load = async (body: object) => {
    const userId = await addUser();
    return (await signedIn(userId)).post(own(userId, 'calendar')).send(body);
  };
  const answerWith = (body: string | null, init?: ResponseInit) => {
    const fetchStub = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response(body, init)
    );
    vi.stubGlobal('fetch', fetchStub);
    return fetchStub;
  };

  beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([link, link.replace('https', 'webcal')])(
    'passes the calendar on (%s)',
    async (given) => {
      const calendar = 'BEGIN:VCALENDAR\r\nEND:VCALENDAR';
      const fetchStub = answerWith(calendar);

      const res = await load({ link: given });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ calendar });
      expect(fetchStub.mock.calls[0][0]).toBe(link);
      expect(fetchStub.mock.calls[0][1]?.redirect).toBe('manual');
    }
  );

  it.each([
    undefined,
    '',
    'my-timetable.monash.edu/odd',
    'http://my-timetable.monash.edu/odd',
    'https://my-timetable.monash.edu.example.com/odd',
    'https://my-timetable.monash.edu@example.com/odd',
    'https://my-timetable.monash.edu:8080/odd',
    'https://www.monash.edu/odd',
    'file:///etc/passwd',
    { href: link },
  ])('loads nothing from %j (400)', async (other) => {
    const fetchStub = answerWith('BEGIN:VCALENDAR');
    expect((await load({ link: other })).status).toBe(400);
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it.each([
    ['a page that is gone', 'Not found', { status: 404 }],
    ['a redirect', null, { status: 302, headers: { Location: '/login' } }],
    ['a web page', '<!doctype html>', {}],
    ['nothing', '', {}],
  ])('answers 422 for %s', async (_, body, init) => {
    answerWith(body, init);
    expect((await load({ link })).status).toBe(422);
  });

  it('answers 500 when Allocate+ is down, and logs no link', async () => {
    answerWith('Down', { status: 503 });
    expect((await load({ link })).status).toBe(500);
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('fetch failed');
    });
    expect((await load({ link })).status).toBe(500);
    const logged = vi.mocked(console.error).mock.calls.flat().join('\n');
    expect(logged).toContain('Allocate+ answered 503');
    expect(logged).not.toContain('ical');
  });
});

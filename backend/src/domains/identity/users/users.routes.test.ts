// Stub multer so the upload middleware injects a fake "uploaded" file instead
// of streaming to Cloudinary. This keeps the test offline while still
// exercising the real handler + service (find user, persist profileImg).
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';

import {
  TokenProvider,
  UserRepository,
  UserService,
} from '@domains/identity/users';

import {
  accessTokenCookie,
  expectPublicUserFields,
  getCsrf,
} from '@shared/testing/helpers';

vi.mock('multer', () => {
  const multer = () => ({
    single:
      () => (req: { file?: unknown }, _res: unknown, next: () => void) => {
        req.file = {
          path: 'https://res.cloudinary.com/demo/image/upload/user_avatars/fake.png',
        };
        next();
      },
  });
  return { default: multer };
});

const FAKE_AVATAR_URL =
  'https://res.cloudinary.com/demo/image/upload/user_avatars/fake.png';

// Both session cookies must carry the Secure attribute.
const expectSecureAuthCookies = (res: request.Response) => {
  const setCookies = (res.headers['set-cookie'] as unknown as string[]) || [];
  for (const name of ['access_token', 'refresh_token']) {
    expect(setCookies.find((c) => c.startsWith(`${name}=`))).toMatch(
      /; Secure/
    );
  }
};

describe('GET /api/v2/users/:username', () => {
  it('returns the user when the username exists (200)', async () => {
    const username = 'profileuser';
    await mongoose.connection.collection('users').insertOne({
      _id: new mongoose.Types.ObjectId(),
      username,
      email: 'p@example.com',
      admin: false,
    });

    const res = await request(global.app).get(`/api/v2/users/${username}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('username', username);
    expectPublicUserFields(res.body);
  });

  it('returns 404 for an unknown username', async () => {
    const res = await request(global.app).get('/api/v2/users/nobody');

    expect(res.status).toBe(404);
  });
});

describe('POST /api/v2/users/google/authenticate', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sets Secure session cookies on login (200)', async () => {
    vi.spyOn(UserService, 'googleAuthenticate').mockResolvedValue({
      accessToken: 'access',
      refreshToken: 'refresh',
      user: {},
    } as never);

    const { token, cookies } = await getCsrf(global.app);
    const res = await request(global.app)
      .post('/api/v2/users/google/authenticate')
      .set('Cookie', cookies.join('; '))
      .set('x-csrf-token', token)
      .send({ idToken: 'fake-id-token' });

    expect(res.status).toBe(200);
    expectSecureAuthCookies(res);
  });
});

describe('POST /api/v2/users/refresh', () => {
  it('rotates the tokens for a valid refresh token (200, new cookies set)', async () => {
    const plain = 'plain-refresh-token';
    await mongoose.connection.collection('users').insertOne({
      _id: new mongoose.Types.ObjectId(),
      username: 'refresher',
      email: 'r@example.com',
      admin: false,
      refreshToken: TokenProvider.hashRefreshToken(plain),
      refreshTokenExpires: new Date(Date.now() + 60 * 60 * 1000),
    });

    const { token, cookies } = await getCsrf(global.app);
    const res = await request(global.app)
      .post('/api/v2/users/refresh')
      .set('Cookie', [...cookies, `refresh_token=${plain}`].join('; '))
      .set('x-csrf-token', token);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('message', 'Token refreshed successfully');
    const setCookie = (
      (res.headers['set-cookie'] as unknown as string[]) || []
    ).join(';');
    expect(setCookie).toMatch(/access_token=/);
    expect(setCookie).toMatch(/refresh_token=/);
    expectSecureAuthCookies(res);
  });

  it('returns 401 when no refresh token cookie is present', async () => {
    const { token, cookies } = await getCsrf(global.app);
    const res = await request(global.app)
      .post('/api/v2/users/refresh')
      .set('Cookie', cookies.join('; '))
      .set('x-csrf-token', token);

    expect(res.status).toBe(401);
  });

  it('returns 403 for an invalid/expired refresh token', async () => {
    const { token, cookies } = await getCsrf(global.app);
    const res = await request(global.app)
      .post('/api/v2/users/refresh')
      .set('Cookie', [...cookies, 'refresh_token=not-a-real-token'].join('; '))
      .set('x-csrf-token', token);

    expect(res.status).toBe(403);
  });
});

describe('sessions on several devices', () => {
  const userId = new mongoose.Types.ObjectId();
  const hash = (token: string) =>
    TokenProvider.hashRefreshToken(token.split('.').pop()!);
  const [laptop, phone, tablet] = ['a', 'b', 'c'].map(
    (char) => `${userId}.${char.repeat(32)}.${char.repeat(80)}`
  );
  const inAnHour = () => new Date(Date.now() + 60 * 60 * 1000);
  const users = () => mongoose.connection.collection('users');

  const insertUser = (fields: object) =>
    users().insertOne({
      _id: userId,
      username: 'two-devices',
      email: 'two@example.com',
      admin: false,
      ...fields,
    });

  const signedInOn = (...tokens: string[]) =>
    insertUser({
      sessions: tokens.map((token) => ({
        sessionId: token.split('.')[1],
        tokenHash: hash(token),
        expires: inAnHour(),
      })),
    });

  const tokenHashes = async () =>
    (await users().findOne({ _id: userId }))!.sessions?.map(
      (session: { tokenHash: string }) => session.tokenHash
    );

  const post = async (path: string, session: string[], body = {}) => {
    const { token, cookies } = await getCsrf(global.app);
    return request(global.app)
      .post(`/api/v2/users/${path}`)
      .set('Cookie', [...cookies, ...session].join('; '))
      .set('x-csrf-token', token)
      .send(body);
  };

  const refresh = async (token: string) => {
    const res = await post('refresh', [`refresh_token=${token}`]);
    const cookie = ((res.headers['set-cookie'] as unknown as string[]) || [])
      .map((c) => c.split(';')[0])
      .find((c) => c.startsWith('refresh_token='));
    return { status: res.status, token: cookie?.split('=')[1] ?? '' };
  };

  const logout = (token: string, body = {}) =>
    post('logout', [accessTokenCookie(userId), `refresh_token=${token}`], body);

  const rotatedLongAgo = () =>
    users().updateOne(
      { _id: userId },
      { $set: { 'sessions.0.rotatedAt': new Date(Date.now() - 61_000) } }
    );

  it('refreshes one device without ending the other', async () => {
    await signedInOn(laptop, phone);

    const { status, token } = await refresh(laptop);

    expect(status).toBe(200);
    expect(await tokenHashes()).toEqual([hash(token), hash(phone)]);
    expect((await refresh(phone)).status).toBe(200);
  });

  it('gives overlapping refreshes from two tabs the same new token', async () => {
    await signedInOn(laptop);

    const tabs = await Promise.all([refresh(laptop), refresh(laptop)]);

    expect(tabs.map((tab) => tab.status)).toEqual([200, 200]);
    expect(tabs[0].token).toBe(tabs[1].token);
    expect((await refresh(tabs[0].token)).status).toBe(200);
  });

  it('ends only the session whose replaced token turns up after a minute', async () => {
    await signedInOn(laptop, phone);
    const { token } = await refresh(laptop);
    await rotatedLongAgo();

    expect((await refresh(laptop)).status).toBe(403);

    expect(await tokenHashes()).toEqual([hash(phone)]);
    expect((await refresh(token)).status).toBe(403);
  });

  it('ends a copied session even if the copy was refreshed many times', async () => {
    await signedInOn(laptop, phone);
    let copy = laptop;
    for (let i = 0; i < 3; i++) copy = (await refresh(copy)).token;

    // The owner still holds the first token
    expect((await refresh(laptop)).status).toBe(403);

    expect((await refresh(copy)).status).toBe(403);
    expect(await tokenHashes()).toEqual([hash(phone)]);
  });

  it('refuses a wrong user or session in the token, and ends nothing', async () => {
    await signedInOn(laptop);
    const [user, session, secret] = laptop.split('.');
    const stranger = new mongoose.Types.ObjectId();

    for (const token of [
      `${stranger}.${session}.${secret}`,
      `${user}.${'f'.repeat(32)}.${secret}`,
      secret,
    ])
      expect((await refresh(token)).status).toBe(403);

    expect(await tokenHashes()).toEqual([hash(laptop)]);
  });

  it('refuses an expired session', async () => {
    await signedInOn(laptop);
    await users().updateOne(
      { _id: userId },
      { $set: { 'sessions.0.expires': new Date() } }
    );

    expect((await refresh(laptop)).status).toBe(403);
  });

  it('moves a sign-in from before this change, for two tabs at once', async () => {
    await insertUser({
      refreshToken: hash('old'),
      refreshTokenExpires: inAnHour(),
    });

    const tabs = await Promise.all([refresh('old'), refresh('old')]);

    expect(tabs.map((tab) => tab.status)).toEqual([200, 200]);
    expect(await tokenHashes()).toEqual([hash(tabs[0].token)]);
    expect(await users().findOne({ _id: userId })).not.toHaveProperty(
      'refreshToken'
    );
    const next = await refresh(tabs[1].token);
    expect((await refresh(next.token)).status).toBe(200);

    // The old token now counts as a copy, like any other replaced token
    expect((await refresh('old')).status).toBe(403);
    expect(await tokenHashes()).toEqual([]);
  });

  it('logs out a sign-in from before this change', async () => {
    await insertUser({
      refreshToken: hash('old'),
      refreshTokenExpires: inAnHour(),
    });

    expect((await logout('old')).status).toBe(200);

    expect((await refresh('old')).status).toBe(403);
  });

  it('logs out one device', async () => {
    await signedInOn(laptop, phone);

    expect((await logout(laptop)).status).toBe(200);

    expect(await tokenHashes()).toEqual([hash(phone)]);
  });

  it('logs out a device whose copied token was refreshed elsewhere', async () => {
    await signedInOn(laptop, phone);
    const { token } = await refresh((await refresh(laptop)).token);

    await logout(laptop);

    expect((await refresh(token)).status).toBe(403);
    expect(await tokenHashes()).toEqual([hash(phone)]);
  });

  it('logs out every device on request', async () => {
    await signedInOn(laptop, phone);

    expect((await logout(laptop, { everywhere: true })).status).toBe(200);

    expect((await refresh(laptop)).status).toBe(403);
    expect((await refresh(phone)).status).toBe(403);
  });

  it('keeps the 10 devices used last', async () => {
    const devices = [...'0123456789'].map(
      (char) => `${userId}.${char.repeat(32)}.${char.repeat(80)}`
    );
    await signedInOn(...devices);
    const { token } = await refresh(devices[0]);

    await UserRepository.addSession(
      userId,
      tablet.split('.')[1],
      hash(tablet),
      new Date(Date.now() + TokenProvider.REFRESH_TOKEN_EXPIRY)
    );

    const hashes = await tokenHashes();
    expect(hashes).toHaveLength(10);
    expect(hashes).toContain(hash(tablet));
    expect(hashes).toContain(hash(token));
  });

  it('never sends sessions to the browser', async () => {
    await signedInOn(laptop);

    const res = await request(global.app)
      .get('/api/v2/users/validate')
      .set('Cookie', accessTokenCookie(userId));

    expect(res.status).toBe(200);
    expect(res.body.data).not.toHaveProperty('sessions');
  });
});

describe('GET /api/v2/users/me', () => {
  it('returns the authenticated user context (200)', async () => {
    const userId = new mongoose.Types.ObjectId().toString();

    const res = await request(global.app)
      .get('/api/v2/users/me')
      .set('Cookie', accessTokenCookie(userId));

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('id', userId);
  });

  it('returns 401 without authentication', async () => {
    const res = await request(global.app).get('/api/v2/users/me');

    expect(res.status).toBe(401);
  });
});

describe('GET /api/v2/users/validate', () => {
  it('returns the user for a valid session (200)', async () => {
    const userId = new mongoose.Types.ObjectId();
    await mongoose.connection.collection('users').insertOne({
      _id: userId,
      username: 'v2validuser',
      email: 'v2v@example.com',
      admin: false,
    });

    const res = await request(global.app)
      .get('/api/v2/users/validate')
      .set('Cookie', accessTokenCookie(userId.toString()));

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('message', 'Authenticated');
    expect(res.body.data).toHaveProperty('username', 'v2validuser');
  });

  it('returns no user when signed out, so the client does not refresh', async () => {
    const res = await request(global.app).get('/api/v2/users/validate');

    expect(res.status).toBe(200);
    expect(res.body.data).toBeNull();
  });

  it('returns 404 for a deleted user whose access token still works', async () => {
    const res = await request(global.app)
      .get('/api/v2/users/validate')
      .set('Cookie', accessTokenCookie(new mongoose.Types.ObjectId()));

    expect(res.status).toBe(404);
    expect(res.body).not.toHaveProperty('data');
  });

  it.each([
    ['malformed', () => 'not-a-token'],
    ['wrongly signed', () => jwt.sign({ id: 'x' }, 'another-secret')],
    [
      'expired',
      () =>
        jwt.sign({ id: 'x' }, process.env.JWT_SECRET as string, {
          expiresIn: -1,
        }),
    ],
  ])(
    'returns 401 for a token that is %s, so the client refreshes',
    async (_, token) => {
      const res = await request(global.app)
        .get('/api/v2/users/validate')
        .set('Cookie', `access_token=${token()}`);

      expect(res.status).toBe(401);
    }
  );

  it('returns 401 when only the refresh token is left', async () => {
    const res = await request(global.app)
      .get('/api/v2/users/validate')
      .set('Cookie', 'refresh_token=some-token');

    expect(res.status).toBe(401);
  });
});

describe('POST /api/v2/users/logout', () => {
  it('clears the session (200)', async () => {
    const { token, cookies } = await getCsrf(global.app);
    const userId = new mongoose.Types.ObjectId().toString();

    const res = await request(global.app)
      .post('/api/v2/users/logout')
      .set('Cookie', [...cookies, accessTokenCookie(userId)].join('; '))
      .set('x-csrf-token', token);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('message', 'Logged out successfully');
  });

  it('after a refresh, clears the cookies and only the caller token hash', async () => {
    const callerId = new mongoose.Types.ObjectId();
    const otherId = new mongoose.Types.ObjectId();
    const users = mongoose.connection.collection('users');
    const session = (plain: string) => ({
      refreshToken: TokenProvider.hashRefreshToken(plain),
      refreshTokenExpires: new Date(Date.now() + 60 * 60 * 1000),
    });
    await users.insertMany([
      {
        _id: callerId,
        username: 'leaver',
        email: 'l@example.com',
        ...session('caller-token'),
      },
      {
        _id: otherId,
        username: 'stayer',
        email: 's@example.com',
        ...session('other-token'),
      },
    ]);
    const { token, cookies } = await getCsrf(global.app);
    const post = (path: string, sessionCookies: string[]) =>
      request(global.app)
        .post(`/api/v2/users/${path}`)
        .set('Cookie', [...cookies, ...sessionCookies].join('; '))
        .set('x-csrf-token', token);

    // The access cookie has expired: 401, and nobody is signed out
    const expired = await post('logout', ['refresh_token=caller-token']);
    expect(expired.status).toBe(401);
    expect(
      await users.countDocuments({ refreshToken: { $exists: true } })
    ).toBe(2);

    const refreshed = await post('refresh', ['refresh_token=caller-token']);
    const rotated = (
      refreshed.headers['set-cookie'] as unknown as string[]
    ).map((c) => c.split(';')[0]);
    const res = await post('logout', rotated);

    expect(res.status).toBe(200);
    const cleared = res.headers['set-cookie'] as unknown as string[];
    for (const name of ['access_token', 'refresh_token']) {
      expect(cleared.find((c) => c.startsWith(`${name}=;`))).toMatch(
        /Expires=Thu, 01 Jan 1970/
      );
    }
    const caller = await users.findOne({ _id: callerId });
    expect(caller).not.toHaveProperty('refreshToken');
    expect(caller!.sessions).toEqual([]);
    const other = await users.findOne({ _id: otherId });
    expect(other).toHaveProperty(
      'refreshToken',
      TokenProvider.hashRefreshToken('other-token')
    );
  });
});

describe('POST /api/v2/users/upload-avatar', () => {
  it('saves the uploaded avatar URL as the profile image (200)', async () => {
    const userId = new mongoose.Types.ObjectId();
    await mongoose.connection.collection('users').insertOne({
      _id: userId,
      username: 'avataruser',
      email: 'av@example.com',
      admin: false,
    });

    const { token, cookies } = await getCsrf(global.app);
    const res = await request(global.app)
      .post('/api/v2/users/upload-avatar')
      .set(
        'Cookie',
        [...cookies, accessTokenCookie(userId.toString())].join('; ')
      )
      .set('x-csrf-token', token);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveProperty('profileImg', FAKE_AVATAR_URL);
  });

  it('returns 401 without authentication', async () => {
    const { token, cookies } = await getCsrf(global.app);
    const res = await request(global.app)
      .post('/api/v2/users/upload-avatar')
      .set('Cookie', cookies.join('; '))
      .set('x-csrf-token', token);

    expect(res.status).toBe(401);
  });
});

describe('GET /api/v2/users (list all, admin only)', () => {
  it('returns all users for an admin (200)', async () => {
    const adminId = new mongoose.Types.ObjectId().toString();
    await mongoose.connection.collection('users').insertOne({
      _id: new mongoose.Types.ObjectId(),
      username: 'someone',
      email: 's@example.com',
      admin: false,
    });

    const res = await request(global.app)
      .get('/api/v2/users')
      .set('Cookie', accessTokenCookie(adminId, true));

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
  });

  it('returns 403 for a non-admin user', async () => {
    const userId = new mongoose.Types.ObjectId().toString();
    const res = await request(global.app)
      .get('/api/v2/users')
      .set('Cookie', accessTokenCookie(userId, false));

    expect(res.status).toBe(403);
  });

  it('returns 401 without authentication', async () => {
    const res = await request(global.app).get('/api/v2/users');

    expect(res.status).toBe(401);
  });
});

describe('PUT /api/v2/users/update/:userId (username, self or admin)', () => {
  it('updates the caller own username (200)', async () => {
    const userId = new mongoose.Types.ObjectId();
    await mongoose.connection.collection('users').insertOne({
      _id: userId,
      username: 'oldname',
      email: 'u@example.com',
      admin: false,
    });

    const { token, cookies } = await getCsrf(global.app);
    const res = await request(global.app)
      .put(`/api/v2/users/update/${userId}`)
      .set(
        'Cookie',
        [...cookies, accessTokenCookie(userId.toString())].join('; ')
      )
      .set('x-csrf-token', token)
      .send({ username: 'newname' });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('username', 'newname');

    const stored = await mongoose.connection
      .collection('users')
      .findOne({ _id: userId });
    expect(stored?.username).toBe('newname');
  });

  it('returns 400 when no username is provided', async () => {
    const userId = new mongoose.Types.ObjectId();
    await mongoose.connection.collection('users').insertOne({
      _id: userId,
      username: 'stayput',
      email: 'u2@example.com',
      admin: false,
    });

    const { token, cookies } = await getCsrf(global.app);
    const res = await request(global.app)
      .put(`/api/v2/users/update/${userId}`)
      .set(
        'Cookie',
        [...cookies, accessTokenCookie(userId.toString())].join('; ')
      )
      .set('x-csrf-token', token)
      .send({});

    expect(res.status).toBe(400);
  });

  it('returns 403 when a non-admin updates another user (403)', async () => {
    const callerId = new mongoose.Types.ObjectId();
    const targetId = new mongoose.Types.ObjectId();
    await mongoose.connection.collection('users').insertMany([
      {
        _id: callerId,
        username: 'caller',
        email: 'c@example.com',
        admin: false,
      },
      {
        _id: targetId,
        username: 'target',
        email: 't@example.com',
        admin: false,
      },
    ]);

    const { token, cookies } = await getCsrf(global.app);
    const res = await request(global.app)
      .put(`/api/v2/users/update/${targetId}`)
      .set(
        'Cookie',
        [...cookies, accessTokenCookie(callerId.toString())].join('; ')
      )
      .set('x-csrf-token', token)
      .send({ username: 'hijacked' });

    expect(res.status).toBe(403);
  });

  it('returns 401 without authentication', async () => {
    const { token, cookies } = await getCsrf(global.app);
    const res = await request(global.app)
      .put(`/api/v2/users/update/${new mongoose.Types.ObjectId()}`)
      .set('Cookie', cookies.join('; '))
      .set('x-csrf-token', token)
      .send({ username: 'x' });

    expect(res.status).toBe(401);
  });

  it('returns 409 when the username is already taken', async () => {
    const callerId = new mongoose.Types.ObjectId();
    const otherId = new mongoose.Types.ObjectId();
    await mongoose.connection.collection('users').insertMany([
      { _id: callerId, username: 'mine', email: 'm@example.com', admin: false },
      { _id: otherId, username: 'taken', email: 'o@example.com', admin: false },
    ]);

    const { token, cookies } = await getCsrf(global.app);
    const res = await request(global.app)
      .put(`/api/v2/users/update/${callerId}`)
      .set(
        'Cookie',
        [...cookies, accessTokenCookie(callerId.toString())].join('; ')
      )
      .set('x-csrf-token', token)
      .send({ username: 'taken' });

    expect(res.status).toBe(409);

    const stored = await mongoose.connection
      .collection('users')
      .findOne({ _id: callerId });
    expect(stored?.username).toBe('mine');
  });

  it('returns 400 when the username exceeds the length limit', async () => {
    const userId = new mongoose.Types.ObjectId();
    await mongoose.connection.collection('users').insertOne({
      _id: userId,
      username: 'shortname',
      email: 'len@example.com',
      admin: false,
    });

    const { token, cookies } = await getCsrf(global.app);
    const res = await request(global.app)
      .put(`/api/v2/users/update/${userId}`)
      .set(
        'Cookie',
        [...cookies, accessTokenCookie(userId.toString())].join('; ')
      )
      .set('x-csrf-token', token)
      .send({ username: 'a'.repeat(21) });

    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/v2/users/delete/:userId (self or admin)', () => {
  it('lets a user delete their own account (200)', async () => {
    const userId = new mongoose.Types.ObjectId();
    await mongoose.connection.collection('users').insertOne({
      _id: userId,
      username: 'goodbye',
      email: 'g@example.com',
      admin: false,
    });

    const { token, cookies } = await getCsrf(global.app);
    const res = await request(global.app)
      .delete(`/api/v2/users/delete/${userId}`)
      .set(
        'Cookie',
        [...cookies, accessTokenCookie(userId.toString())].join('; ')
      )
      .set('x-csrf-token', token);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('message', 'User successfully deleted');

    const stored = await mongoose.connection
      .collection('users')
      .findOne({ _id: userId });
    expect(stored).toBeNull();
  });

  it('returns 403 when a non-admin deletes another user (403)', async () => {
    const callerId = new mongoose.Types.ObjectId();
    const targetId = new mongoose.Types.ObjectId();
    await mongoose.connection.collection('users').insertMany([
      {
        _id: callerId,
        username: 'delcaller',
        email: 'dc@example.com',
        admin: false,
      },
      {
        _id: targetId,
        username: 'deltarget',
        email: 'dt@example.com',
        admin: false,
      },
    ]);

    const { token, cookies } = await getCsrf(global.app);
    const res = await request(global.app)
      .delete(`/api/v2/users/delete/${targetId}`)
      .set(
        'Cookie',
        [...cookies, accessTokenCookie(callerId.toString())].join('; ')
      )
      .set('x-csrf-token', token);

    expect(res.status).toBe(403);
  });

  it('returns 401 without authentication', async () => {
    const { token, cookies } = await getCsrf(global.app);
    const res = await request(global.app)
      .delete(`/api/v2/users/delete/${new mongoose.Types.ObjectId()}`)
      .set('Cookie', cookies.join('; '))
      .set('x-csrf-token', token);

    expect(res.status).toBe(401);
  });
});

// Stub multer so the upload middleware injects a fake "uploaded" file instead
// of streaming to Cloudinary. This keeps the test offline while still
// exercising the real handler + service (find user, persist profileImg).
import { generateKeyPairSync } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { OAuth2Client } from 'google-auth-library';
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
  signedIn,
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
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('sets Secure session cookies on login (200)', async () => {
    const signIn = vi.spyOn(UserService, 'googleAuthenticate');
    signIn.mockResolvedValue({
      accessToken: 'access',
      refreshToken: 'refresh',
      user: {},
    } as never);

    const { token, cookies } = await getCsrf(global.app);
    const res = await request(global.app)
      .post('/api/v2/users/google/authenticate')
      .set('Cookie', cookies.join('; '))
      .set('x-csrf-token', token)
      .send({ idToken: 'fake-id-token', secret: 'fake-secret' });

    expect(res.status).toBe(200);
    expect(signIn).toHaveBeenCalledWith('fake-id-token', 'fake-secret');
    expectSecureAuthCookies(res);
  });

  const google = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const stranger = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const student = {
    sub: '109876543210987654321',
    email: 'jdoe1234@student.monash.edu',
    name: 'Jane Doe',
    picture: 'https://example.com/jane.jpg',
  };

  const signIn = async ({
    aud = 'test-client-id',
    expiresIn = 60,
    key = google.privateKey,
  } = {}) => {
    const idToken = jwt.sign(
      { ...student, aud, iss: 'accounts.google.com' },
      key,
      { algorithm: 'RS256', keyid: 'google', expiresIn }
    );
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { token, cookies } = await getCsrf(global.app);
    const { status } = await request(global.app)
      .post('/api/v2/users/google/authenticate')
      .set('Cookie', cookies.join('; '))
      .set('x-csrf-token', token)
      .send({ idToken });
    return { status, idToken, logged: log.mock.calls.flat().join('\n') };
  };

  it.each([
    [200, 'in order', {}],
    [401, 'expired', { expiresIn: -3600 }],
    [401, 'made for another site', { aud: 'another-site' }],
    [401, 'signed by someone else', { key: stranger.privateKey }],
  ])(
    'returns %d for a Google token that is %s, and logs nothing from it',
    async (expected, _, changes) => {
      vi.spyOn(
        OAuth2Client.prototype,
        'getFederatedSignonCertsAsync'
      ).mockResolvedValue({ certs: { google: google.publicKey } } as never);

      const { status, idToken, logged } = await signIn(changes);

      expect(status).toBe(expected);
      for (const part of [...Object.values(student), ...idToken.split('.')])
        expect(logged).not.toContain(part);
    }
  );

  it.each([
    ['no answer', ''],
    ['an error', 'HTTP/1.1 403 Forbidden\r\n\r\n'],
  ])('returns 500 and logs why when Google gives %s', async (_, reply) => {
    const proxy = createServer()
      .on('connect', (_req, socket) => socket.end(reply))
      .listen();
    const { port } = proxy.address() as AddressInfo;
    vi.stubEnv('HTTPS_PROXY', `http://localhost:${port}`);

    const { status, logged } = await signIn();
    proxy.close();

    expect(status).toBe(500);
    expect(logged).toContain('Failed to retrieve verification certificates');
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
    TokenProvider.hashRefreshToken(token.slice(token.lastIndexOf('.') + 1));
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
    (await users().findOne({ _id: userId }))?.sessions?.map(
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
    const cookie = [res.headers['set-cookie'] ?? []]
      .flat()
      .find((text) => text.startsWith('refresh_token='));
    return { status: res.status, token: cookie?.split(/[=;]/)[1] ?? '' };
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

  it('ends every session with the account', async () => {
    await signedInOn(laptop, phone);
    await (await signedIn(userId)).delete(`/api/v2/users/delete/${userId}`);

    expect(await tokenHashes()).toBeUndefined();
    expect((await refresh(laptop)).status).toBe(403);
    expect((await refresh(phone)).status).toBe(403);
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

  it.each([
    ['expired', { expiresIn: -1 }, 'test-secret'],
    ['signed with an old secret', { expiresIn: 60 }, 'old-secret'],
  ])('returns 401 for a token that is %s', async (_, options, secret) => {
    const token = jwt.sign({ id: 'someone' }, secret, options);

    const res = await request(global.app)
      .get('/api/v2/users/me')
      .set('Cookie', `access_token=${token}`);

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
    expect(caller?.sessions).toEqual([]);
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

  it.each([
    {},
    { username: '' },
    { username: 5 },
    { username: ['anika'] },
    { username: { name: 'anika' } },
  ])('returns 400 when the username is no text: %j', async (body) => {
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
      .send(body);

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

  describe('with characters that show nothing', () => {
    const rename = async (username: string) => {
      const userId = new mongoose.Types.ObjectId();
      await mongoose.connection.collection('users').insertOne({
        _id: userId,
        username: 'oldname',
        email: 'invisible@example.com',
        admin: false,
      });
      const { token, cookies } = await getCsrf(global.app);
      return request(global.app)
        .put(`/api/v2/users/update/${userId}`)
        .set('Cookie', [...cookies, accessTokenCookie(userId)].join('; '))
        .set('x-csrf-token', token)
        .send({ username });
    };

    it.each([
      ['zero width spaces', '\u200b\u200b\u200b'],
      ['joiners alone', '\u200d\u200d\u200d'],
      ['a zero width space between Latin letters', 'ani\u200bka'],
      ['a joiner between Latin letters', 'ani\u200dka'],
      ['a selector after a digit', 'anika1\ufe0f'],
      ['a text direction override', 'anika\u202e'],
      ['a control character', 'ani\u0000ka'],
      ['Hangul fillers', '\u3164\u3164\u3164'],
      ['Braille blanks', '\u2800\u2800\u2800'],
      ['blank musical notes', '\u{1d159}\u{1d159}'],
    ])('refuses %s (400)', async (_name, username) => {
      const res = await rename(username);

      expect(res.status).toBe(400);
      expect(res.body.message).toBe(
        'Username cannot contain invisible characters'
      );
    });

    it.each([
      ['spaces and signs', "Mary-Jane O'Neil_2"],
      ['accents', 'Zoë Núñez'],
      ['accents as separate marks', 'Zoe\u0308 Nu\u0301n'],
      ['Chinese', '王小明'],
      ['Japanese with a variant form', '葛\u{e0100}城さん'],
      ['Korean', '김민준'],
      ['Arabic', 'محمد'],
      ['Persian with a non-joiner', 'علی\u200cرضا'],
      ['Persian with a vowel mark', 'علی\u0650\u200cرضا'],
      ['Persian with a number', '۱۲\u200cام'],
      ['Arabic with a direction mark', 'محمد\u200f 12'],
      ['Khmer with a zero width space', 'សុខ\u200bសុភា'],
      ['Mongolian with a vowel separator', 'ᠠᠬ\u180eᠠ'],
      ['Hindi with a joiner', 'क्\u200dषमा'],
      ['a heart', 'ana \u2764\ufe0f'],
      ['a family', '👨\u200d👩\u200d👧'],
      ['a profession with a skin tone', 'dev 👩🏽\u200d💻'],
      ['a burning heart', 'ana \u2764\ufe0f\u200d🔥'],
      ['a rainbow flag', 'ana 🏳\ufe0f\u200d🌈'],
      ['a country flag', 'ana 🇦🇺'],
      ['a keycap', 'ana 1\ufe0f\u20e3'],
      [
        'the flag of Scotland',
        'ana 🏴\u{e0067}\u{e0062}\u{e0073}\u{e0063}\u{e0074}\u{e007f}',
      ],
    ])('accepts %s (200)', async (_name, username) => {
      const res = await rename(username);

      expect(res.status).toBe(200);
      expect(res.body.username).toBe(username);
    });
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
    expect(stored?.deletedAt).toBeInstanceOf(Date);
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

describe('GET /api/v2/users/purge-deleted (Vercel cron)', () => {
  beforeEach(() => {
    process.env.CRON_SECRET = 'cron-secret';
  });
  afterEach(() => {
    delete process.env.CRON_SECRET;
  });

  it('purges with the cron secret (200)', async () => {
    const res = await request(global.app)
      .get('/api/v2/users/purge-deleted')
      .set('Authorization', 'Bearer cron-secret');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ purged: 0, failed: 0 });
  });

  it('returns 403 with a wrong secret', async () => {
    const res = await request(global.app)
      .get('/api/v2/users/purge-deleted')
      .set('Authorization', 'Bearer nope');

    expect(res.status).toBe(403);
  });

  it('returns 403 when CRON_SECRET is unset', async () => {
    delete process.env.CRON_SECRET;
    const res = await request(global.app)
      .get('/api/v2/users/purge-deleted')
      .set('Authorization', 'Bearer ');

    expect(res.status).toBe(403);
  });
});

import request from 'supertest';

import { getCsrf } from '@shared/testing/helpers';

const REFRESH = '/api/v2/users/refresh';

describe('CSRF cookie', () => {
  // A first visit sends several reads at once, all without the cookie
  it.each(['/api/v2/units/popular', '/api/v2/users/validate'])(
    'GET %s leaves it alone',
    async (path) => {
      const res = await request(global.app).get(path);

      expect(res.headers).not.toHaveProperty('set-cookie');
    }
  );

  it('comes with the token, and the pair lets a write through', async () => {
    const { token, cookies } = await getCsrf(global.app);
    expect(cookies).toEqual([expect.stringMatching(/^_csrf=/)]);

    const res = await request(global.app)
      .post(REFRESH)
      .set('Cookie', cookies.join('; '))
      .set('x-csrf-token', token);

    // Past the CSRF check, stopped by the missing refresh token
    expect(res.status).toBe(401);
  });

  it('keeps its secret when the token is fetched again', async () => {
    const { cookies } = await getCsrf(global.app);

    const res = await request(global.app)
      .get('/api/v1/csrf-token')
      .set('Cookie', cookies.join('; '));

    expect(res.headers).not.toHaveProperty('set-cookie');
  });

  it.each(['post', 'put', 'patch', 'delete'] as const)(
    'a %s without a token is refused',
    async (method) => {
      const res = await request(global.app)[method](REFRESH);

      expect(res.status).toBe(403);
      expect(res.body.message).toBe('invalid csrf token');
    }
  );
});

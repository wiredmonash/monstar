import { PassThrough } from 'node:stream';

import mongoose from 'mongoose';
import request from 'supertest';

import { OrgLogoRepository } from '@domains/recruitment/orgLogo';
import { accessTokenCookie, getCsrf } from '@shared/testing/helpers';

const uploader = vi.hoisted(() => ({
  upload_stream: vi.fn(),
  destroy: vi.fn(),
}));
vi.mock('cloudinary', () => ({ v2: { config: vi.fn(), uploader } }));

/**
 * Characterization test for the LIVE v2 jobs endpoint the frontend uses
 * (jobs.api.service.ts -> GET /jobs/logos). This is DB-only (OrgLogo model);
 * the Notion-backed job listing endpoints are not called by the frontend.
 */
describe('GET /api/v2/jobs/logos', () => {
  it('returns the stored organisation logos (200)', async () => {
    await OrgLogoRepository.upsert('WIRED', 'https://example.com/wired.png');

    const res = await request(global.app).get('/api/v2/jobs/logos');

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    // Organisation names are normalised to lowercase by the repository.
    expect(res.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          organisation: 'wired',
          logoUrl: 'https://example.com/wired.png',
        }),
      ])
    );
  });
});

describe('PUT /api/v2/jobs/logos', () => {
  const upload = async (...organisations: string[]) => {
    const { token, cookies } = await getCsrf(global.app);
    const admin = accessTokenCookie(new mongoose.Types.ObjectId(), true);
    let req = request(global.app)
      .put('/api/v2/jobs/logos')
      .set('Cookie', [...cookies, admin].join('; '))
      .set('x-csrf-token', token)
      .attach('logo', Buffer.from('png'), 'logo.png');
    for (const name of organisations) req = req.field('organisation', name);
    return req;
  };

  beforeEach(() => {
    uploader.destroy.mockReset().mockResolvedValue({ result: 'ok' });
    uploader.upload_stream
      .mockReset()
      .mockImplementation(
        (
          _options: unknown,
          callback: (error: unknown, result: object) => void
        ) =>
          new PassThrough().resume().on('end', () =>
            callback(undefined, {
              secure_url:
                'https://res.cloudinary.com/demo/image/upload/v1/orgs/new.png',
              public_id: 'orgs/new',
              bytes: 3,
            })
          )
      );
  });

  it('keeps the uploaded logo of a named organisation (200)', async () => {
    const res = await upload('WIRED');

    expect(res.status).toBe(200);
    expect(uploader.destroy).not.toHaveBeenCalled();
  });

  it.each([
    ['no organisation', []],
    ['a blank organisation', [' ']],
    ['two organisations', ['WIRED', 'MAC']],
  ])('deletes the uploaded logo when given %s (400)', async (_name, names) => {
    const res = await upload(...names);

    expect(res.status).toBe(400);
    expect(uploader.upload_stream).toHaveBeenCalledOnce();
    expect(uploader.destroy).toHaveBeenCalledExactlyOnceWith('orgs/new');
  });

  it('still answers 400 when that delete fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    uploader.destroy.mockRejectedValue(new Error('cloudinary down'));

    const res = await upload();
    log.mockRestore();

    expect(res.status).toBe(400);
    expect(uploader.destroy).toHaveBeenCalledOnce();
  });
});

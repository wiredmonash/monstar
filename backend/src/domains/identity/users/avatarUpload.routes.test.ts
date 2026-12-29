import http from 'node:http';
import { PassThrough } from 'node:stream';

import type {
  UploadApiErrorResponse,
  UploadApiOptions,
  UploadApiResponse,
} from 'cloudinary';
import mongoose from 'mongoose';
import request from 'supertest';

import { accessTokenCookie, getCsrf } from '@shared/testing/helpers';

type Callback = (
  error?: UploadApiErrorResponse,
  result?: Pick<UploadApiResponse, 'secure_url' | 'bytes' | 'public_id'>
) => void;

const uploader = vi.hoisted(() => ({
  upload_stream:
    vi.fn<(options: UploadApiOptions, callback: Callback) => PassThrough>(),
  destroy: vi.fn(),
}));
vi.mock('cloudinary', () => ({ v2: { config: vi.fn(), uploader } }));

const OLD_AVATAR =
  'https://res.cloudinary.com/demo/image/upload/v1/user_avatars/old.png';
const NEW_AVATAR =
  'https://res.cloudinary.com/demo/image/upload/v2/user_avatars/new.png';
const UPLOADED = {
  secure_url: NEW_AVATAR,
  bytes: 3,
  public_id: 'user_avatars/new',
};
const URL = '/api/v2/users/upload-avatar';

const respondWith = (...answer: Parameters<Callback>) => {
  const received: Buffer[] = [];
  uploader.upload_stream.mockImplementation((_options, callback) =>
    new PassThrough()
      .on('data', (chunk) => received.push(chunk))
      .on('end', () => callback(...answer))
  );
  return received;
};

const userId = new mongoose.Types.ObjectId();
let csrfCookies: string[];
let headers: Record<string, string>;

const savedAvatar = async () =>
  (await mongoose.connection.collection('users').findOne({ _id: userId }))
    ?.profileImg;

const upload = (file: Buffer, filename = 'me.png') =>
  request(global.app).post(URL).set(headers).attach('avatar', file, filename);

const expectLoggedError = (message: string) =>
  expect(console.error).toHaveBeenCalledWith(`[Error] ${message}`);

afterEach(() => vi.restoreAllMocks());

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  uploader.upload_stream.mockReset();
  uploader.destroy.mockReset();
  uploader.destroy.mockImplementation(
    async (
      _id: string,
      _options?: { invalidate: boolean },
      callback?: (error: undefined, result: { result: string }) => void
    ) => {
      callback?.(undefined, { result: 'ok' });
      return { result: 'ok' };
    }
  );

  await mongoose.connection.collection('users').insertOne({
    _id: userId,
    username: 'avataruser',
    email: 'av@example.com',
    admin: false,
    profileImg: OLD_AVATAR,
  });
  const { token, cookies } = await getCsrf(global.app);
  csrfCookies = cookies;
  headers = {
    Cookie: [...cookies, accessTokenCookie(userId)].join('; '),
    'x-csrf-token': token,
  };
});

describe('POST /api/v2/users/upload-avatar', () => {
  it('streams the file to Cloudinary, saves its URL and deletes the old picture', async () => {
    const received = respondWith(undefined, UPLOADED);

    const res = await upload(Buffer.from('png'));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      message: 'Avatar uploaded successfully',
      data: { profileImg: NEW_AVATAR },
    });
    expect(Buffer.concat(received).toString()).toBe('png');
    expect(uploader.upload_stream).toHaveBeenCalledExactlyOnceWith(
      {
        folder: 'user_avatars',
        allowed_formats: ['jpg', 'png', 'jpeg'],
        transformation: [
          {
            width: 300,
            height: 300,
            crop: 'fill',
            gravity: 'auto',
            fetch_format: 'auto',
            quality: 'auto',
          },
        ],
      },
      expect.any(Function)
    );
    expect(uploader.destroy).toHaveBeenCalledExactlyOnceWith(
      'user_avatars/old'
    );
    expect(await savedAvatar()).toBe(NEW_AVATAR);
  });

  it.each([
    ['the upload fails', 'Server error', 500],
    ['the type is not allowed', 'Image file format gif not allowed', 400],
  ])('keeps the old picture when %s', async (_case, message, http_code) => {
    respondWith({ message, http_code, name: 'Error' });

    const res = await upload(Buffer.from('GIF89a'), 'me.gif');

    expect(res.status).toBe(500);
    expectLoggedError(message);
    expect(uploader.destroy).not.toHaveBeenCalled();
    expect(await savedAvatar()).toBe(OLD_AVATAR);
  });

  it('responds when Cloudinary rejects an oversized file before reading it all', async () => {
    const message = 'File size too large. Maximum is 10485760.';
    uploader.upload_stream.mockImplementation((_options, callback) => {
      const stream = new PassThrough();
      stream.once('data', () => {
        stream.pause();
        callback({ message, http_code: 400, name: 'Error' });
      });
      return stream;
    });

    const res = await upload(Buffer.alloc(11 * 1024 * 1024));

    expect(res.status).toBe(500);
    expectLoggedError(message);
    expect(await savedAvatar()).toBe(OLD_AVATAR);
  });

  it('returns 500 when the client throws because credentials are missing', async () => {
    uploader.upload_stream.mockImplementation(() => {
      throw new Error('Must supply api_key');
    });

    const res = await upload(Buffer.from('png'));

    expect(res.status).toBe(500);
    expectLoggedError('Must supply api_key');
  });

  it('removes the uploaded file when the rest of the request is invalid', async () => {
    respondWith(undefined, UPLOADED);

    const res = await upload(Buffer.from('png')).attach(
      'extra',
      Buffer.from('png'),
      'extra.png'
    );

    expect(res.status).toBe(500);
    expect(uploader.destroy).toHaveBeenCalledExactlyOnceWith(
      'user_avatars/new',
      { invalidate: true },
      expect.any(Function)
    );
    expect(await savedAvatar()).toBe(OLD_AVATAR);
  });

  it('abandons the upload when the client disconnects midway', async () => {
    const stream = new PassThrough();
    const finished = vi.fn();
    stream.on('finish', finished);
    uploader.upload_stream.mockReturnValue(stream);

    const server = http.createServer(global.app).listen(0);
    try {
      const address = server.address();
      assert(address && typeof address === 'object');
      const req = http.request({
        port: address.port,
        path: URL,
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'multipart/form-data; boundary=x',
        },
      });
      req.on('error', () => {});
      req.write(
        '--x\r\nContent-Disposition: form-data; name="avatar"; filename="me.png"\r\n\r\npartial file'
      );
      await vi.waitFor(() => expect(stream.readableLength).toBeGreaterThan(0));
      req.destroy();

      await vi.waitFor(() => expect(stream.destroyed).toBe(true));
    } finally {
      server.close();
    }

    expect(finished).not.toHaveBeenCalled();
    expect(uploader.destroy).not.toHaveBeenCalled();
    expect(await savedAvatar()).toBe(OLD_AVATAR);
  });

  it('reports a broken file stream without waiting for Cloudinary', async () => {
    const { storage } = await import('@infrastructure/storage/cloudinary');
    const handleFile = storage._handleFile;
    const callback = vi.fn();
    vi.spyOn(storage, '_handleFile').mockImplementation((req, file) => {
      handleFile(req, file, callback);
      file.stream.destroy(new Error('Request aborted'));
    });
    uploader.upload_stream.mockReturnValue(new PassThrough());

    await upload(Buffer.from('png'));

    expect(callback).toHaveBeenCalledOnce();
    expect(callback.mock.calls[0][0]).toHaveProperty(
      'message',
      'Request aborted'
    );
  });
});

describe('PUT /api/v2/jobs/logos', () => {
  it('uploads the logo with the logo folder, formats and size', async () => {
    respondWith(undefined, UPLOADED);
    await mongoose.connection
      .collection('users')
      .updateOne({ _id: userId }, { $set: { admin: true } });

    const res = await request(global.app)
      .put('/api/v2/jobs/logos')
      .set({
        ...headers,
        Cookie: [...csrfCookies, accessTokenCookie(userId, true)].join('; '),
      })
      .field('organisation', 'Acme')
      .attach('logo', Buffer.from('svg'), 'logo.svg');

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveProperty('logoUrl', NEW_AVATAR);
    expect(uploader.upload_stream.mock.calls[0][0]).toEqual({
      folder: 'orgs',
      allowed_formats: ['jpg', 'png', 'jpeg', 'svg', 'webp'],
      transformation: [
        {
          width: 200,
          height: 200,
          crop: 'fill',
          gravity: 'auto',
          fetch_format: 'auto',
          quality: 'auto',
        },
      ],
    });
  });
});

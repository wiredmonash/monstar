import mongoose from 'mongoose';
import request from 'supertest';

import { UserRepository } from '@domains/identity/users';

import { accessTokenCookie, getCsrf } from './helpers';

export const users = () => mongoose.connection.collection('users');

export const addUser = async (extra: object = {}) => {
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

export const url = (userId: string, kind = 'grades') =>
  `/api/v2/users/${userId}/${kind}`;

export const put = async (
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

export const get = (
  userId: string,
  kind = 'grades',
  as = userId,
  admin = false
) =>
  request(global.app)
    .get(url(userId, kind))
    .set('Cookie', accessTokenCookie(as, admin));

export const deleteAccount = async (userId: string) => {
  const { token, cookies } = await getCsrf(global.app);
  return request(global.app)
    .delete(`/api/v2/users/delete/${userId}`)
    .set('Cookie', [...cookies, accessTokenCookie(userId)].join('; '))
    .set('x-csrf-token', token);
};

export const restoreAccount = (userId: string) =>
  UserRepository.restoreById(new mongoose.Types.ObjectId(userId));

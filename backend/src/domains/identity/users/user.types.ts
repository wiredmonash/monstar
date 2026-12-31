import type { DocOf } from '@shared/types';

import UserModel from './user.model';

export type IUser = DocOf<typeof UserModel>;

export interface SessionKey {
  userId?: string;
  sessionId: string;
}

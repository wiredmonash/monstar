import { randomBytes } from 'node:crypto';

import mongoose, { Schema, type ClientSession } from 'mongoose';

import { encrypted } from '@domains/saves/save.model';
import type { Id } from '@shared/types';

export const MOST_MEMBERS = 10;

const groupSchema = new Schema(
  {
    _id: {
      type: String,
      default: () => randomBytes(16).toString('base64url'),
    },
    title: encrypted(2_000),
    members: [
      {
        _id: { type: Schema.Types.ObjectId, required: true },
        data: encrypted(50_000),
        checkedAt: { type: Date, default: Date.now },
      },
    ],
    usedAt: { type: Date, default: Date.now, expires: '180d' },
  },
  { versionKey: false }
);

groupSchema.index({ 'members._id': 1 });

const Group = mongoose.model('Group', groupSchema);
export default Group;

export async function leaveGroups(
  userId: Id,
  only: { _id?: string } = {},
  session?: ClientSession
) {
  const joined = { ...only, 'members._id': userId };
  await Group.deleteMany({ ...joined, members: { $size: 1 } }, { session });
  await Group.updateMany(
    joined,
    { $pull: { members: { _id: userId } } },
    { session }
  );
}

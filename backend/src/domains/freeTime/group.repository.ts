import type { Id } from '@shared/types';

import Group, { leaveGroups, MOST_MEMBERS } from './group.model';

const A_DAY = 24 * 60 * 60 * 1000;

class GroupRepository {
  static async findFor(userId: Id) {
    const joined = { 'members._id': userId };
    await Group.updateMany(
      { ...joined, usedAt: { $lt: new Date(Date.now() - A_DAY) } },
      { usedAt: new Date() }
    );
    return await Group.find(joined).lean();
  }

  static async countFor(userId: Id) {
    return await Group.countDocuments({ 'members._id': userId });
  }

  static async find(groupId: string) {
    return await Group.findById(groupId).lean();
  }

  static async create(userId: Id, title: unknown, data: unknown) {
    return await Group.create({ title, members: [{ _id: userId, data }] });
  }

  static async saveMember(groupId: string, userId: Id, data: unknown) {
    const [member] = new Group({ members: [{ _id: userId, data }] }).members;
    await member.validate();
    const saved = await Group.findOneAndUpdate(
      { _id: groupId, 'members._id': userId },
      { 'members.$': member },
      { new: true }
    ).lean();
    if (saved) return saved;
    return await Group.findOneAndUpdate(
      {
        _id: groupId,
        'members._id': { $ne: userId },
        [`members.${MOST_MEMBERS - 1}`]: { $exists: false },
      },
      { $push: { members: member } },
      { new: true }
    ).lean();
  }

  static async leave(groupId: string, userId: Id) {
    await leaveGroups(userId, { _id: groupId });
  }

  static async leaveAll(userId: Id) {
    await leaveGroups(userId);
  }
}

export default GroupRepository;

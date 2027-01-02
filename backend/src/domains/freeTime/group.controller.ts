import { UserRepository } from '@domains/identity/users';
import { Error404NotFound, Error409Conflict } from '@shared/errors/errors';
import asyncHandler from '@shared/utilities/asyncHandler';
import ownId from '@shared/utilities/ownId';

import { fetchCalendar } from './calendar.gateway';
import { MOST_MEMBERS } from './group.model';
import GroupRepository from './group.repository';
import type { IGroup } from './group.types';

const MOST_GROUPS = 20;

const seenBy = (userId: string, { _id, title, members }: IGroup) => ({
  id: _id,
  title,
  members: members.map((member) => ({
    me: String(member._id) === userId,
    data: member.data,
    checkedAt: member.checkedAt,
  })),
});

const removeIfDeleted = async (userId: string) => {
  if (await UserRepository.exists(userId)) return;
  await GroupRepository.leaveAll(userId);
  throw new Error404NotFound('User not found');
};

class GroupController {
  static list = asyncHandler(async (req, res) => {
    const userId = ownId(req);
    const groups = await GroupRepository.findFor(userId);
    return res
      .status(200)
      .set('Cache-Control', 'no-store')
      .json(groups.map((group) => seenBy(userId, group)));
  });

  static create = asyncHandler(async (req, res) => {
    const userId = ownId(req);
    if ((await GroupRepository.countFor(userId)) >= MOST_GROUPS)
      throw new Error409Conflict(`You are in ${MOST_GROUPS} groups already`);
    const { title, data } = req.body;
    const group = await GroupRepository.create(userId, title, data);
    await removeIfDeleted(userId);
    return res.status(201).json(seenBy(userId, group));
  });

  static join = asyncHandler(async (req, res) => {
    const userId = ownId(req);
    const { groupId } = req.params;
    const { data } = req.body;
    const group =
      (await GroupRepository.replaceMember(groupId, userId, data)) ??
      (await GroupRepository.addMember(groupId, userId, data));
    if (!group) {
      if (await GroupRepository.find(groupId))
        throw new Error409Conflict('This group is full');
      throw new Error404NotFound('Group not found');
    }
    await removeIfDeleted(userId);
    return res.status(200).json(seenBy(userId, group));
  });

  static replace = asyncHandler(async (req, res) => {
    const userId = ownId(req);
    const { groupId } = req.params;
    const { data } = req.body;
    const group = await GroupRepository.replaceMember(groupId, userId, data);
    if (!group) throw new Error404NotFound('You are not in this group');
    return res.status(200).json(seenBy(userId, group));
  });

  static leave = asyncHandler(async (req, res) => {
    await GroupRepository.leave(req.params.groupId, ownId(req));
    return res.status(204).end();
  });

  static invite = asyncHandler(async (req, res) => {
    const group = await GroupRepository.find(req.params.groupId);
    if (!group) throw new Error404NotFound('Group not found');
    return res.status(200).json({
      title: group.title,
      full: group.members.length >= MOST_MEMBERS,
    });
  });

  static calendar = asyncHandler(async (req, res) => {
    ownId(req);
    const calendar = await fetchCalendar(req.body.link);
    return res.status(200).json({ calendar });
  });
}

export default GroupController;

import express from 'express';

import { userMiddleware } from '@domains/identity/users';
import { SaveController } from '@domains/saves';

import GroupController from './group.controller';
import Timetable from './timetable.model';

const router = express.Router();
const timetable = new SaveController(Timetable);

router.get(
  '/:userId/timetable',
  userMiddleware,
  // #swagger.tags = ['Free time']
  // #swagger.summary = 'Get the timetable the signed-in student saved'
  timetable.get
);

router.put(
  '/:userId/timetable',
  userMiddleware,
  // #swagger.tags = ['Free time']
  // #swagger.summary = 'Replace the timetable the signed-in student saved'
  // #swagger.parameters['body'] = { in: 'body', schema: { version: 0, data: 'encrypted' } }
  // #swagger.responses[200] = { description: 'The new version' }
  // #swagger.responses[409] = { description: 'The newer save of another device' }
  timetable.put
);

router.post(
  '/:userId/calendar',
  userMiddleware,
  // #swagger.tags = ['Free time']
  // #swagger.summary = 'Load the calendar behind the link of the signed-in student'
  GroupController.calendar
);

router.get(
  '/:userId/groups',
  userMiddleware,
  // #swagger.tags = ['Free time']
  // #swagger.summary = 'Get the groups of the signed-in student'
  GroupController.list
);

router.post(
  '/:userId/groups',
  userMiddleware,
  // #swagger.tags = ['Free time']
  // #swagger.summary = 'Make a group with the signed-in student in it'
  GroupController.create
);

router.post(
  '/:userId/groups/:groupId',
  userMiddleware,
  // #swagger.tags = ['Free time']
  // #swagger.summary = 'Join a group'
  GroupController.join
);

router.put(
  '/:userId/groups/:groupId',
  userMiddleware,
  // #swagger.tags = ['Free time']
  // #swagger.summary = 'Replace your own times in a group you are in'
  GroupController.replace
);

router.delete(
  '/:userId/groups/:groupId',
  userMiddleware,
  // #swagger.tags = ['Free time']
  // #swagger.summary = 'Leave a group and delete your times in it'
  GroupController.leave
);

export default router;

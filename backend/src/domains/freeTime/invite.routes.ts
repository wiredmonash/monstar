import express from 'express';

import GroupController from './group.controller';

const router = express.Router();

router.get(
  '/:groupId',
  // #swagger.tags = ['Free time']
  // #swagger.summary = 'Get what an invite shows before the sign-in'
  GroupController.invite
);

export default router;

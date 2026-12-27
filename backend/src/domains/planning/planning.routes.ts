import express from 'express';

import { userMiddleware } from '@domains/identity/users';

import PlanningController from './planning.controller';

const router = express.Router();

router.get(
  '/:userId/planning',
  userMiddleware,
  // #swagger.tags = ['Planning']
  // #swagger.summary = 'Get the course plans the signed-in student saved'
  PlanningController.get
);

router.put(
  '/:userId/planning',
  userMiddleware,
  // #swagger.tags = ['Planning']
  // #swagger.summary = 'Replace the course plans the signed-in student saved'
  PlanningController.put
);

export default router;

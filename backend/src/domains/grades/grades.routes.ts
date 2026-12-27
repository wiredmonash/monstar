import express from 'express';

import { userMiddleware } from '@domains/identity/users';

import GradesController from './grades.controller';

const router = express.Router();

router.get(
  '/:userId/grades',
  userMiddleware,
  // #swagger.tags = ['Grades']
  // #swagger.summary = 'Get the marks the signed-in student saved'
  GradesController.get
);

router.put(
  '/:userId/grades',
  userMiddleware,
  // #swagger.tags = ['Grades']
  // #swagger.summary = 'Replace the marks the signed-in student saved'
  GradesController.put
);

export default router;

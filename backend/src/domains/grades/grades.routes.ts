import express from 'express';

import { userMiddleware } from '@domains/identity/users';
import { SaveController } from '@domains/saves';

import Grades from './grades.model';

const router = express.Router();
const grades = new SaveController(Grades);

router.get(
  '/:userId/grades',
  userMiddleware,
  // #swagger.tags = ['Grades']
  // #swagger.summary = 'Get the marks the signed-in student saved'
  grades.get
);

router.put(
  '/:userId/grades',
  userMiddleware,
  // #swagger.tags = ['Grades']
  // #swagger.summary = 'Replace the marks the signed-in student saved'
  // #swagger.parameters['body'] = { in: 'body', schema: { version: 0, data: 'encrypted' } }
  // #swagger.responses[200] = { description: 'The new version' }
  // #swagger.responses[409] = { description: 'The newer save of another device' }
  grades.put
);

export default router;

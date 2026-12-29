import express from 'express';

import { getPlannerCatalogue } from './plannerCatalogue.controller';

const router = express.Router();

router.get(
  '/units',
  // #swagger.tags = ['Planning']
  // #swagger.summary = 'Get every unit with the rules the course planner checks'
  getPlannerCatalogue
);

export default router;

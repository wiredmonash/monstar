import express from 'express';

import {
  getPlannerCatalogue,
  getWrittenRules,
} from './plannerCatalogue.controller';

const router = express.Router();

router.get(
  '/units',
  // #swagger.tags = ['Planning']
  // #swagger.summary = 'Get every unit with the rules the course planner checks'
  getPlannerCatalogue
);

router.get(
  '/units/:unitCode/written-rules',
  // #swagger.tags = ['Planning']
  // #swagger.summary = 'Get the rules of a unit that are only text'
  getWrittenRules
);

export default router;

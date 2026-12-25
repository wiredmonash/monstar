import express from 'express';

import UnitController from './unit.controller';
import {
  getPlannerCatalogue,
  getWrittenRules,
} from './plannerCatalogue.controller';
import { adminMiddleware } from '@domains/identity/users';

const router = express.Router();

router.get(
  '/',
  adminMiddleware,
  // #swagger.tags = ['Units V2']
  // #swagger.summary = 'Get all units'
  UnitController.getAll
);

router.get(
  '/popular',
  // #swagger.tags = ['Units V2']
  // #swagger.summary = 'Get 10 most popular units'
  UnitController.getMostReviewed
);

router.get(
  '/filter',
  // #swagger.tags = ['Units V2']
  // #swagger.summary = 'Get paginated and filtered units'
  UnitController.getPaginated
);

router.get(
  '/index',
  // #swagger.tags = ['Units V2']
  // #swagger.summary = 'Get the handbook fields the unit list searches, for all units'
  UnitController.getIndex
);

router.get(
  '/live',
  // #swagger.tags = ['Units V2']
  // #swagger.summary = 'Get the review count, average rating and tags of units that have any'
  UnitController.getLive
);

router.get(
  '/planner',
  // #swagger.tags = ['Units V2']
  // #swagger.summary = 'Get every unit with the rules the course planner checks'
  getPlannerCatalogue
);

router.get(
  '/planner/:unitCode/written-rules',
  // #swagger.tags = ['Units V2']
  // #swagger.summary = 'Get the rules of a unit that are only text'
  getWrittenRules
);

router.get(
  '/:unitCode',
  // #swagger.tags = ['Units V2']
  // #swagger.summary = 'Get a unit by unit code'
  UnitController.getByUnitcode
);

router.put(
  '/update/:unitcode',
  adminMiddleware,
  // #swagger.tags = ['Units V2']
  // #swagger.summary = 'Update a unit'
  UnitController.updateByUnitcode
);

router.get(
  '/:unitCode/required-by',
  // #swagger.tags = ['Units V2']
  // #swagger.description = 'Get all units that have the given unit as a prerequisite'
  UnitController.getRequiredBy
);

export default router;

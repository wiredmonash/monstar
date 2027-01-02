import express from 'express';

import UnitController from './unit.controller';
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
  '/reviewed-per-faculty',
  // #swagger.tags = ['Units V2']
  // #swagger.summary = 'Count the units with reviews in each faculty'
  UnitController.getReviewedPerFaculty
);

router.get(
  '/filter',
  // #swagger.tags = ['Units V2']
  // #swagger.summary = 'Get paginated and filtered units'
  UnitController.getPaginated
);

router.get(
  '/electives',
  // #swagger.tags = ['Units V2']
  // #swagger.summary = 'Get every elective that is taught this year'
  UnitController.getElectives
);

router.get(
  '/new',
  // #swagger.tags = ['Units V2']
  // #swagger.summary = 'Get every unit that is new this year or took over from an older one'
  UnitController.getNewUnits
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

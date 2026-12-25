import type { Response } from 'express';

import asyncHandler from '@shared/utilities/asyncHandler';

import UnitService from './unit.service';
import UnitIndexService from './unitIndex.service';

import { isValidSortOption } from './unit.sortOptions';

/**
 * Lets Vercel's CDN answer for `fresh` seconds, then for `stale` more while it
 * asks for a new copy. It never stores a response that sets a cookie, and csurf
 * sets one on a first request.
 */
const cacheOnCdn = (res: Response, fresh: number, stale: number) => {
  res.removeHeader('Set-Cookie');
  res.set(
    'Cache-Control',
    `public, max-age=0, s-maxage=${fresh}, stale-while-revalidate=${stale}`
  );
};

// The unit list page asks for at most 72
const MAX_UNITS_PER_REQUEST = 100;

class UnitController {
  /**
   * List all units
   */
  static getAll = asyncHandler(async (req, res) => {
    const units = await UnitService.fetchAll();
    return res.status(200).json(units);
  });

  /**
   * List units filtered
   */
  static getPaginated = asyncHandler(async (req, res) => {
    const { sort = 'Alphabetic' } = req.query;
    if (!isValidSortOption(sort as string)) {
      return res.status(400).json({
        error: `Invalid sort options: ${sort}. Must be one of: Alphabetic, Most Reviews, Highest Overall, or Lowest Overall`,
      });
    }

    const limit = Number(req.query.limit ?? 10);
    const offset = Number(req.query.offset ?? 0);
    if (!Number.isSafeInteger(limit) || limit < 1) {
      return res
        .status(400)
        .json({ error: 'limit must be a whole number above 0' });
    }
    if (!Number.isSafeInteger(offset) || offset < 0) {
      return res
        .status(400)
        .json({ error: 'offset must be a whole number, 0 or above' });
    }

    const { units, total } = await UnitService.fetchPaginated({
      ...req.query,
      limit: Math.min(limit, MAX_UNITS_PER_REQUEST),
      offset,
    });
    if (!units.length) {
      return res.status(404).json({ error: 'No units match the given query' });
    }

    return res.status(200).json({ units, total });
  });

  /**
   * List most reviewed units (cached)
   */
  static getMostReviewed = asyncHandler(async (req, res) => {
    const mostReviewedUnits = await UnitService.fetchMostReviewed(10);
    return res.status(200).json(mostReviewedUnits);
  });

  /**
   * The handbook fields of every unit, for searching in the browser
   */
  static getIndex = asyncHandler(async (req, res) => {
    const index = await UnitIndexService.fetchIndex();
    cacheOnCdn(res, 3600, 86400);
    return res.status(200).json(index);
  });

  /**
   * Review counts, averages and tags to lay over the index
   *
   * At most five minutes old. The unit list relies on that to know when its
   * reader's own review must be in it (unit-index.service.ts in the frontend).
   */
  static getLive = asyncHandler(async (req, res) => {
    const live = await UnitIndexService.fetchLive();
    cacheOnCdn(res, 60, 240);
    return res.status(200).json(live);
  });

  /**
   * Get a unit by unitcode
   */
  static getByUnitcode = asyncHandler(async (req, res) => {
    const unit = await UnitService.fetchByCode(
      req.params.unitCode,
      req.query.populateReviews === 'true',
      req.query.populateReviewsAuthor === 'true'
    );
    return res.status(200).json(unit);
  });

  /**
   * Update unit by unitcode
   */
  static updateByUnitcode = asyncHandler(async (req, res) => {
    const updatedUnit = await UnitService.modifyByUnitcode(
      req.params.unitcode,
      req.body
    );
    return res.status(204).json({
      msg: `Sucessfully updated ${req.params.unitcode}`,
      unit: updatedUnit,
    });
  });

  /**
   * Get all units that have the given unit as a prerequisite
   */
  static getRequiredBy = asyncHandler(async (req, res) => {
    const units = await UnitService.fetchUnitsRequiredBy(req.params.unitCode);
    return res.status(200).json(units);
  });
}

export default UnitController;

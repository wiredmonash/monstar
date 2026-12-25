import type { Response } from 'express';

import { Error404NotFound } from '@shared/errors/errors';
import asyncHandler from '@shared/utilities/asyncHandler';

import { fetchPlannerCatalogue, fetchWrittenRules } from './plannerCatalogue';

// Same units for everyone, their rules change every few months and ratings may
// be a day old, so Vercel's CDN can answer. It never stores a response that
// sets a cookie, and csurf sets one on a first request.
const cacheOnCdn = (res: Response) => {
  res.removeHeader('Set-Cookie');
  res.set(
    'Cache-Control',
    'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800'
  );
};

/**
 * Send the course planner every unit and its rules
 */
export const getPlannerCatalogue = asyncHandler(async (_req, res) => {
  const catalogue = await fetchPlannerCatalogue();
  cacheOnCdn(res);
  return res.status(200).json(catalogue);
});

/**
 * Send the rules of one unit that are only text
 */
export const getWrittenRules = asyncHandler(async (req, res) => {
  const rules = await fetchWrittenRules(req.params.unitCode);
  if (!rules) throw new Error404NotFound('Unit not found');
  cacheOnCdn(res);
  return res.status(200).json(rules);
});

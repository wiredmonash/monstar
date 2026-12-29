import type { Response } from 'express';

import { Error404NotFound } from '@shared/errors/errors';
import asyncHandler from '@shared/utilities/asyncHandler';

import {
  fetchPlannerCatalogue,
  fetchWrittenRules,
} from './plannerCatalogue.service';

const cacheOnCdn = (res: Response) => {
  res.removeHeader('Set-Cookie');
  res.set(
    'Cache-Control',
    'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800'
  );
};

export const getPlannerCatalogue = asyncHandler(async (_req, res) => {
  const catalogue = await fetchPlannerCatalogue();
  cacheOnCdn(res);
  return res.status(200).json(catalogue);
});

export const getWrittenRules = asyncHandler(async (req, res) => {
  const rules = await fetchWrittenRules(req.params.unitCode);
  if (!rules) throw new Error404NotFound('Unit not found');
  cacheOnCdn(res);
  return res.status(200).json(rules);
});

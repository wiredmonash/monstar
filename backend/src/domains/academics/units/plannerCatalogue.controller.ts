import asyncHandler from '@shared/utilities/asyncHandler';

import { fetchPlannerCatalogue } from './plannerCatalogue';

/**
 * Send the course planner every unit and its rules
 */
export const getPlannerCatalogue = asyncHandler(async (_req, res) => {
  const catalogue = await fetchPlannerCatalogue();
  // Same units for everyone, their rules change every few months and ratings may
  // be a day old, so Vercel's CDN can answer. It never stores a response that sets a cookie, and csurf sets
  // one on a first request.
  res.removeHeader('Set-Cookie');
  res.set(
    'Cache-Control',
    'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800'
  );
  return res.status(200).json(catalogue);
});

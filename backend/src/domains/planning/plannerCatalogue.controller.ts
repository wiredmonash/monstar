import asyncHandler from '@shared/utilities/asyncHandler';

import { fetchPlannerCatalogue } from './plannerCatalogue.service';

export const getPlannerCatalogue = asyncHandler(async (_req, res) => {
  const catalogue = await fetchPlannerCatalogue();
  res.removeHeader('Set-Cookie');
  res.set(
    'Cache-Control',
    'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800'
  );
  return res.status(200).json(catalogue);
});

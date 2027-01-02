import { dbConnect } from '@infrastructure/database/mongodb';
import asyncHandler from '@shared/utilities/asyncHandler';

import { updateFromBetterHandbook } from './betterHandbook.service';

const ONE_DAY_IN_THE_CDN =
  'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400';

export const getBetterHandbookReviews = asyncHandler(async (_req, res) => {
  await dbConnect();
  const reviews = await updateFromBetterHandbook();
  return res.set('Cache-Control', ONE_DAY_IN_THE_CDN).json(reviews);
});

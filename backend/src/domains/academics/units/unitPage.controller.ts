import type { RequestHandler } from 'express';

import { dbConnect } from '@infrastructure/database/mongodb';

import UnitRepository from './unit.repository';
import type { UnitPages } from './unitPage.types';

const FIVE_MINUTES_IN_THE_CDN = 's-maxage=300';
const RENEWED_IN_THE_BACKGROUND = `${FIVE_MINUTES_IN_THE_CDN}, stale-while-revalidate=86400`;

export const getUnitPage: RequestHandler = async (req, res, next) => {
  const pages: UnitPages | undefined = req.app.get('unitPages');
  if (!pages) return next();

  try {
    await dbConnect();
    const unit = await UnitRepository.findOneByUnitcode(
      req.params.unitcode,
      true
    );
    res
      .status(unit ? 200 : 404)
      .set('Cache-Control', FIVE_MINUTES_IN_THE_CDN)
      .send(unit ? pages.renderUnitPage(unit) : pages.indexHtml);
  } catch (error) {
    console.error('Could not fill in the unit page:', error);
    res.status(503).set('Cache-Control', 'no-store').send(pages.indexHtml);
  }
};

export const getElectivesPage: RequestHandler = async (req, res, next) => {
  const pages: UnitPages | undefined = req.app.get('unitPages');
  if (!pages) return next();

  try {
    await dbConnect();
    const units = await UnitRepository.findElectives();
    res
      .set('Cache-Control', RENEWED_IN_THE_BACKGROUND)
      .send(pages.renderElectivesPage(units));
  } catch (error) {
    console.error('Could not fill in the electives page:', error);
    res.status(503).set('Cache-Control', 'no-store').send(pages.indexHtml);
  }
};

import type { RequestHandler } from 'express';

import { dbConnect } from '@infrastructure/database/mongodb';

import UnitRepository from './unit.repository';
import type { UnitPages } from './unitPage.types';

const FIVE_MINUTES_IN_THE_CDN = 's-maxage=300';

export const getUnitPage: RequestHandler = async (req, res, next) => {
  const pages: UnitPages | undefined = req.app.get('unitPages');
  if (!pages) return next();

  try {
    const code = req.params.unitcode;
    let unit = null;
    if (/^[a-z]{3,4}\d{4}$/i.test(code)) {
      await dbConnect();
      unit = await UnitRepository.findForPage(code);
    }

    if (!unit) {
      res
        .status(404)
        .set('Cache-Control', FIVE_MINUTES_IN_THE_CDN)
        .send(pages.renderNotFoundPage());
      return;
    }
    res
      .set('Cache-Control', FIVE_MINUTES_IN_THE_CDN)
      .send(pages.renderUnitPage(unit));
  } catch (error) {
    console.error('Could not render the unit page:', error);
    res.status(503).set('Cache-Control', 'no-store').send(pages.indexHtml);
  }
};

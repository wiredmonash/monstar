import type { RequestHandler } from 'express';

import { dbConnect } from '@infrastructure/database/mongodb';

import UnitRepository from './unit.repository';

/** What frontend/src/unit-page/render.ts exports. */
export interface UnitPages {
  indexHtml: string;
  renderUnitPage(unit: object): string;
  renderNotFoundPage(): string;
}

// The CDN answers for five minutes and never with an older copy, so a deleted
// review is gone from the HTML by then. It also bounds how long a new unit is
// missing after a sync.
const CACHE = 's-maxage=300';

/**
 * Serve a unit page with its content in the HTML, so search engines and link
 * previews can read it without running JavaScript.
 *
 * backend/index.js provides the renderer, which the frontend build produces.
 * Without it (local development, tests) this does nothing.
 */
export const getUnitPage: RequestHandler = async (req, res, next) => {
  const pages = req.app.get('unitPages') as UnitPages | undefined;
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
        .set('Cache-Control', CACHE)
        .send(pages.renderNotFoundPage());
      return;
    }
    res.set('Cache-Control', CACHE).send(pages.renderUnitPage(unit));
  } catch (error) {
    // The plain app still loads, and a crawler knows to come back later
    console.error('Could not render the unit page:', error);
    res.status(503).set('Cache-Control', 'no-store').send(pages.indexHtml);
  }
};

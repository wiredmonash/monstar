import request from 'supertest';

import Review from '@domains/academics/reviews/review.model';

import Unit from './unit.model';
import UnitRepository from './unit.repository';
import type { UnitPages } from './unitPage.types';

const pages: UnitPages = {
  indexHtml: '<app-root></app-root>',
  renderUnitPage: (unit) => JSON.stringify(unit),
};

describe('GET /unit/:unitcode', () => {
  beforeEach(() => {
    global.app.set('unitPages', pages);
  });
  afterEach(() => {
    global.app.set('unitPages', undefined);
    vi.restoreAllMocks();
  });

  it('answers with the unit and its reviews, for the CDN to keep', async () => {
    const review = await Review.findOne().orFail();
    const unit = await Unit.findById(review.unit).orFail();
    const res = await request(global.app).get(
      `/unit/${unit.unitCode.toUpperCase()}`
    );

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.headers['cache-control']).toBe('s-maxage=300');
    expect(res.headers['set-cookie']).toBeUndefined();
    const sent = JSON.parse(res.text);
    expect(sent.name).toBe(unit.name);
    expect(sent.reviews[0].description).toEqual(expect.any(String));
  });

  it.each(['zzz9999', 'not-a-code', '%3Cscript%3E'])(
    'answers 404 with the plain app for %s',
    async (code) => {
      const res = await request(global.app).get(`/unit/${code}`);

      expect(res.status).toBe(404);
      expect(res.text).toBe(pages.indexHtml);
      expect(res.headers['cache-control']).toBe('s-maxage=300');
    }
  );

  it('answers 503 with the plain app, uncached, when the unit cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(UnitRepository, 'findOneByUnitcode').mockRejectedValue(
      new Error('down')
    );
    const res = await request(global.app).get('/unit/fit1045');

    expect(res.status).toBe(503);
    expect(res.text).toBe(pages.indexHtml);
    expect(res.headers['cache-control']).toBe('no-store');
  });
});

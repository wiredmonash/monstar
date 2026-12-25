import request from 'supertest';

import Review from '@domains/academics/reviews/review.model';
import User from '@domains/identity/users/user.model';

import Unit from './unit.model';
import UnitRepository from './unit.repository';
import type { UnitPages } from './unitPage.controller';

// Stands in for the renderer the frontend build produces
const pages: UnitPages = {
  indexHtml: '<app-root></app-root>',
  renderUnitPage: (unit) => JSON.stringify(unit),
  renderNotFoundPage: () => 'not found page',
};

describe('GET /unit/:unitcode', () => {
  beforeEach(() => {
    global.app.set('unitPages', pages);
  });
  afterEach(() => {
    global.app.set('unitPages', undefined);
    vi.restoreAllMocks();
  });

  const reviewedUnit = async () => {
    const review = await Review.findOne();
    return (await Unit.findById(review!.unit))!;
  };

  it('answers with the unit and its reviews, for the CDN to keep', async () => {
    const unit = await reviewedUnit();
    const res = await request(global.app).get(
      `/unit/${unit.unitCode.toUpperCase()}`
    );

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.headers['cache-control']).toBe('s-maxage=300');
    // The CDN keeps nothing that sets a cookie
    expect(res.headers['set-cookie']).toBeUndefined();
    const sent = JSON.parse(res.text);
    expect(sent.name).toBe(unit.name);
    expect(sent.reviews.length).toBeGreaterThan(0);
    expect(sent.reviews[0].description).toEqual(expect.any(String));
  });

  it('sends nothing that identifies a reviewer', async () => {
    const unit = await reviewedUnit();
    const res = await request(global.app).get(`/unit/${unit.unitCode}`);

    for (const user of await User.find()) {
      expect(res.text).not.toContain(user.email);
      expect(res.text).not.toContain(user.username);
      expect(res.text).not.toContain(user.id);
    }
  });

  it('leaves out reviews whose author is gone, like the page does', async () => {
    const unit = await reviewedUnit();
    await User.deleteMany();
    const res = await request(global.app).get(`/unit/${unit.unitCode}`);

    expect(JSON.parse(res.text).reviews).toEqual([]);
  });

  it.each(['zzz9999', 'not-a-code', '%3Cscript%3E'])(
    'answers 404 for %s',
    async (code) => {
      const res = await request(global.app).get(`/unit/${code}`);

      expect(res.status).toBe(404);
      expect(res.text).toBe('not found page');
      expect(res.headers['cache-control']).toBe('s-maxage=300');
    }
  );

  it('falls back to the plain app, uncached, when the unit cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(UnitRepository, 'findForPage').mockRejectedValue(
      new Error('down')
    );
    const res = await request(global.app).get('/unit/fit1045');

    expect(res.status).toBe(503);
    expect(res.text).toBe(pages.indexHtml);
    expect(res.headers['cache-control']).toBe('no-store');
  });
});

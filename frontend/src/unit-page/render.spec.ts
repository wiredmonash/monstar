import { IPrerenderedUnit } from '@features/units/unit.schema';

Object.assign(globalThis, {
  BUILT_CSS: '',
  BUILT_FOOTER: '<footer>WIRED</footer>',
  BUILT_SKULL: '<svg></svg>',
  BUILT_INDEX_HTML: `<!doctype html><html><head>
    <title>MonSTAR | Browse &amp; Review</title>
    <meta name="description" content="Site description">
    <meta property="og:title" content="Site">
    <link rel="canonical" href="https://monstar.wired.org.au/">
    </head><body><app-root></app-root></body></html>`,
});

const review = (fields: Partial<IPrerenderedUnit['reviews'][number]> = {}) => ({
  _id: 'r1',
  title: 'Great',
  description: 'Loved it',
  semester: 'First semester' as const,
  grade: null,
  unit: null,
  year: 2025,
  overallRating: 4.5,
  relevancyRating: 4,
  facultyRating: 4,
  contentRating: 5,
  likes: 3,
  dislikes: 1,
  createdAt: new Date('2026-03-02T10:00:00.000Z'),
  updatedAt: new Date('2026-03-02T10:00:00.000Z'),
  ...fields,
});

const unit = (fields: Partial<IPrerenderedUnit> = {}): IPrerenderedUnit => ({
  _id: 'u1',
  unitCode: 'fit1045',
  name: 'Introduction to programming',
  description: 'Learn Python.',
  avgOverallRating: 4.25,
  avgRelevancyRating: 4,
  avgFacultyRating: 4,
  avgContentRating: 5,
  level: 1,
  creditPoints: 6,
  school: 'Faculty of Information Technology',
  academicOrg: '',
  scaBand: '2',
  requisites: {
    permission: false,
    prohibitions: [],
    corequisites: [],
    prerequisites: [],
    cpRequired: 0,
  },
  offerings: [],
  tags: [],
  reviews: [review()],
  ...fields,
});

const byteLength = (text: string) => new TextEncoder().encode(text).length;

describe('renderUnitPage', () => {
  const render = async (fields?: Partial<IPrerenderedUnit>) => {
    const { renderUnitPage } = await import('./render');
    const html = renderUnitPage(unit(fields));
    return {
      html,
      page: new DOMParser().parseFromString(html, 'text/html'),
    };
  };

  it('puts the unit, its ratings and its reviews in the HTML', async () => {
    const { page } = await render();
    const text = page.querySelector('app-root main')?.textContent ?? '';

    expect(page.querySelector('h1')?.textContent?.trim()).toBe('FIT1045');
    expect(text).toContain('Introduction to programming');
    expect(text).toContain('4.3 out of 5');
    expect(text).toContain('1 review');
    expect(text).toContain('Loved it');
  });

  it('replaces the site-wide title, tags and canonical link', async () => {
    const { page } = await render();
    const attribute = (selector: string, name: string) =>
      Array.from(page.querySelectorAll(selector), (e) => e.getAttribute(name));

    expect(page.title).toBe(
      'FIT1045 (Introduction to programming) Student Reviews at Monash University'
    );
    expect(attribute('meta[name="description"]', 'content')).toEqual([
      'Read 1 student reviews for FIT1045 (Introduction to programming) at Monash University. See ratings, difficulty level, and student experiences.',
    ]);
    expect(attribute('meta[property="og:title"]', 'content')).toEqual([
      'FIT1045 - Introduction to programming | Student Reviews',
    ]);
    expect(attribute('link[rel="canonical"]', 'href')).toEqual([
      'https://monstar.wired.org.au/unit/fit1045',
    ]);
  });

  it('keeps the site-wide title and canonical link for SeoService', async () => {
    const { page } = await render();

    expect(page.querySelector('title')?.dataset['default']).toBe(
      'MonSTAR | Browse & Review'
    );
    expect(
      page.querySelector<HTMLElement>('link[rel="canonical"]')?.dataset[
        'default'
      ]
    ).toBe('https://monstar.wired.org.au/');
  });

  it('shows markup in names, reviews and overviews as text', async () => {
    const attack = `</script></title><img src=x onerror="alert(1)">"'$&$1`;
    const { page } = await render({
      name: attack,
      aiOverview: { summary: attack, model: attack },
      reviews: [review({ title: attack, description: attack + ' FIT1008' })],
    });

    expect(page.querySelector('[onerror]')).toBeNull();
    expect(page.title).toContain(attack);
    expect(page.querySelector('.unit-name')?.textContent).toBe(attack);
    expect(page.querySelector('h5')?.textContent).toBe(attack);
    expect(page.querySelector('.review')?.textContent).toBe(
      attack + ' FIT1008'
    );
    expect(page.querySelector('.ai-overview-content')?.textContent).toBe(
      attack
    );
    const jsonLd = page.getElementById('page-jsonld')?.textContent ?? '';
    expect(JSON.parse(jsonLd).review[0].name).toBe(attack);
    const state = page.getElementById('ng-state')?.textContent ?? '';
    expect(JSON.parse(state).unit.name).toBe(attack);
  });

  it('ships the whole of a long review', async () => {
    const cutInTheEmoji = 'a'.repeat(349) + '\u{1F600}';
    const description = cutInTheEmoji + ' word'.repeat(50);
    const { page } = await render({ reviews: [review({ description })] });
    page.querySelectorAll('.js').forEach((e) => e.remove());

    expect(page.querySelector('.review')?.textContent).toBe(description);
  });

  it('starts with the most liked review', async () => {
    const { page } = await render({
      reviews: [review(), review({ title: 'Liked', likes: 9 })],
    });

    expect(
      Array.from(page.querySelectorAll('.main-details h5'), (e) =>
        e.textContent?.trim()
      )
    ).toEqual(['Liked', 'Great']);
  });

  it('leaves out reviews that would make the page too big to send', async () => {
    const huge = (likes: number) =>
      review({ likes, description: 'FIT1045 '.repeat(12_500) });
    const { html, page } = await render({
      reviews: [huge(9), huge(8), review()],
    });
    const json = (id: string) =>
      JSON.parse(page.getElementById(id)?.textContent ?? '');

    expect(byteLength(html)).toBeLessThan(2_100_000);
    expect(page.querySelectorAll('app-review-card').length).toBe(1);
    expect(page.querySelector('.review')?.textContent).toBe('Loved it');
    expect(json('page-jsonld').review.length).toBe(1);
    expect(page.querySelector('.review-count')?.textContent).toBe('3 reviews');
    expect(json('page-jsonld').aggregateRating.reviewCount).toBe(3);
    expect(page.body.textContent).toContain('And 2 more...');
    expect(json('ng-state').unit).toBeUndefined();
  });

  describe('with many big reviews', () => {
    let rendered = 0;
    const big = (description: string) =>
      Object.defineProperty(review({ description, likes: 9 }), 'year', {
        enumerable: false,
        get: () => ++rendered,
      });
    const many = (description: string) =>
      Array.from({ length: 40 }, () => big(description));

    beforeEach(() => (rendered = 0));

    ['a'.repeat(100_000), '\u5b57'.repeat(33_000)].forEach((description) => {
      it(`fits those full of "${description[0]}" by their size in bytes`, async () => {
        const { html, page } = await render({ reviews: many(description) });

        expect(byteLength(html)).toBeLessThan(2_100_000);
        expect(page.querySelectorAll('app-review-card').length).toBe(6);
        expect(rendered).toBe(6);
      });
    });

    it('renders only a few that turn out too big, and still the small ones', async () => {
      const tooBig = many('FIT1045 '.repeat(12_500));
      const tooBigOnceRendered = many('FIT1045 '.repeat(7_500));
      const small = [review({ description: 'a'.repeat(30_000) }), review()];
      const { page } = await render({
        reviews: [...tooBig, ...tooBigOnceRendered, ...small],
      });

      expect(rendered).toBe(5);
      expect(page.querySelectorAll('app-review-card').length).toBe(2);
      expect(page.body.textContent).toContain('And 80 more...');
    });
  });

  it('says so when there are no reviews', async () => {
    const { page } = await render({ reviews: [], avgOverallRating: 0 });

    expect(page.querySelector('.review-count')?.textContent).toBe('No reviews');
    expect(page.querySelector('app-review-card')).toBeNull();
    expect(page.body.textContent).toContain('No reviews for this unit...');
  });

  it('renders a 404 page that tells Angular the unit does not exist', async () => {
    const { renderNotFoundPage } = await import('./render');
    const page = new DOMParser().parseFromString(
      renderNotFoundPage(),
      'text/html'
    );

    expect(page.querySelector('main')?.textContent).toContain('404 Not Found');
    expect(page.getElementById('ng-state')?.textContent).toBe('{"unit":null}');
  });
});

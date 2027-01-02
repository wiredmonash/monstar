import { formatDate } from '@angular/common';
import { PLACES } from '@features/jobs/places';
import { PERKS } from '@features/perks/perks';
import { IElective, IUnitDeeplyPopulated } from '@features/units/unit.schema';

Object.assign(globalThis, {
  BUILT_INDEX_HTML: `<!doctype html><html><head>
    <title>MonSTAR | Browse &amp; Review</title>
    <meta name="description" content="Site description"/>
    <meta property="og:title" content="Site"/>
    <meta property="og:description" content="Site description"/>
    <meta name="twitter:description" content="Site description"/>
    </head><body><app-root></app-root></body></html>`,
});

const author = {
  _id: 'u1',
  username: 'jdoe0001',
  email: 'jdoe0001@student.monash.edu',
  isGoogleUser: true,
  googleID: null,
  admin: false,
  reviews: ['r1'],
  likedReviews: [],
  dislikedReviews: [],
  notifications: [],
};

const review = {
  _id: 'r1',
  title: 'Great',
  description: 'Loved it',
  semester: 'First semester' as const,
  unit: null,
  year: 2025,
  overallRating: 4.5,
  relevancyRating: 4,
  facultyRating: 4,
  contentRating: 5,
  likes: 3,
  dislikes: 1,
  author,
  createdAt: new Date('2026-03-02T10:00:00.000Z'),
  updatedAt: new Date('2026-03-02T10:00:00.000Z'),
};

const unit = (
  fields: Partial<IUnitDeeplyPopulated> = {}
): IUnitDeeplyPopulated => ({
  _id: 'u1',
  unitCode: 'fit1045',
  name: 'Introduction to programming',
  description: 'Learn Python.',
  avgOverallRating: 4.25,
  avgRelevancyRating: 4,
  avgFacultyRating: 3,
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
  reviews: [review],
  ...fields,
});

describe('renderUnitPage', () => {
  const render = async (fields?: Partial<IUnitDeeplyPopulated>) => {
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

    expect(text).toContain('FIT1045 Introduction to programming');
    expect(text).toContain('Reviews: 1. Overall 4.3 out of 5');
    expect(text).toContain('Loved it');
  });

  it('gives a unit without reviews no rating', async () => {
    const { page } = await render({ reviews: [], avgOverallRating: 0 });
    const text = page.querySelector('app-root main')?.textContent ?? '';
    const previews = Array.from(
      page.querySelectorAll(
        '[property="og:description"], [name="twitter:description"]'
      ),
      (tag) => tag.getAttribute('content')
    );

    expect(text).toContain('No reviews yet.');
    expect(text).not.toContain('out of 5');
    expect(previews).toEqual(['No reviews yet.', 'No reviews yet.']);
  });

  it('counts reviews on The Better Handbook, but not for Google', async () => {
    const { page } = await render({
      reviews: [],
      avgOverallRating: 0,
      betterHandbookRatings: [4],
    });
    const text = page.querySelector('app-root main')?.textContent ?? '';
    const jsonLd = page.getElementById('page-jsonld')?.textContent ?? '';

    expect(text).toContain('Reviews: 1. Overall 4.0 out of 5.');
    expect(text).not.toContain('enjoyment');
    expect(JSON.parse(jsonLd).aggregateRating).toBeUndefined();
  });

  it('replaces the site-wide title and tags, and adds a canonical link', async () => {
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

  it('shows markup in names, reviews and overviews as text', async () => {
    const attack = `</script></title><img src=x onerror="alert(1)">"'$&$1`;
    const { page } = await render({
      name: attack,
      aiOverview: { summary: attack },
      reviews: [{ ...review, title: attack, description: attack }],
    });

    expect(page.querySelector('[onerror]')).toBeNull();
    expect(page.title).toContain(attack);
    expect(page.querySelector('meta[name="description"]')?.outerHTML).toContain(
      '&quot;alert(1)&quot;'
    );
    expect(page.querySelector('h2')?.textContent).toBe(attack);
    const jsonLd = page.getElementById('page-jsonld')?.textContent ?? '';
    expect(JSON.parse(jsonLd).review[0].name).toBe(attack);
  });

  it('lists what the handbook says, with links to other units', async () => {
    const fields = {
      handbookYear: 2027,
      assessments: [
        { name: 'Labs', type: 'exercise', weight: 40, hurdle: null },
        { name: 'Final <exam>', type: 'exam', weight: 60, hurdle: 'threshold' },
      ],
      classes: [{ type: 'Workshops', hours: 24 }],
      requisites: {
        ...unit().requisites,
        prerequisites: [{ NumReq: 1, units: ['MAT1830', 'FIT9999'] }],
        cpRequired: 12,
      },
      knownPrerequisites: ['mat1830'],
      leadsTo: ['fit1008'],
    };
    const { page } = await render(fields);
    const texts = (selector: string) =>
      Array.from(page.querySelectorAll(selector), (e) => e.textContent);

    expect(texts('main li')).toEqual(['Final <exam> 60%, hurdle', 'Labs 40%']);
    expect(texts('main p').slice(1, 6)).toEqual([
      'Classes: 24 h of workshops in total',
      'Runs in: Not taught in 2027',
      'Prerequisites: One of MAT1830 FIT9999; 12 credit points',
      'Leads to: FIT1008',
      '6 credit points. From the 2027 handbook.',
    ]);
    expect(
      Array.from(page.querySelectorAll('main a'), (a) => a.getAttribute('href'))
    ).toEqual(['/unit/mat1830', '/unit/fit1008']);

    const gone = await render({ ...fields, discontinued: true });
    expect(gone.html).not.toContain('Leads to');
  });

  it('names no reviewer', async () => {
    expect((await render()).html).not.toContain('jdoe');
  });
});

describe('renderElectivesPage', () => {
  const elective: IElective = {
    unitCode: 'mon2200',
    name: 'Leading teams',
    level: 2,
    creditPoints: 6,
    school: 'Faculty of Arts',
    academicOrg: 'School of Social Sciences',
    elective: 'open',
    conditions: ['After 8 units'],
    assessments: [
      { name: 'Essay', type: 'written', weight: 60, hurdle: null },
      {
        name: 'Final exam',
        type: 'examination',
        weight: 40,
        hurdle: 'Pass it',
      },
    ],
    offerings: [{ location: 'Clayton', period: 'First semester' }],
    reviewCount: 3,
    overallRating: 4.25,
  };
  const render = async (...units: Partial<IElective>[]) => {
    const { renderElectivesPage } = await import('./render');
    return new DOMParser().parseFromString(
      renderElectivesPage(units.map((fields) => ({ ...elective, ...fields }))),
      'text/html'
    );
  };
  const textOf = (page: Document, selector: string) =>
    Array.from(
      page.querySelectorAll(`app-root main ${selector}`),
      (element) => element.textContent
    );

  it('lists an elective where it is taught, with its rating, conditions and tasks', async () => {
    const page = await render({});

    expect(textOf(page, 'h2')).toEqual(['Electives at Clayton in semester 1']);
    expect(textOf(page, 'li')).toEqual([
      'MON2200 Leading teams Rated 4.3 out of 5, reviews: 3. After 8 units. Final exam 40%, hurdle. Essay 60%',
    ]);
    expect(page.querySelector('li a')?.getAttribute('href')).toBe(
      '/unit/mon2200'
    );
  });

  it("keeps the units that are not on Monash's list apart", async () => {
    const page = await render({}, { unitCode: 'ats1000', elective: 'ask' });

    expect(textOf(page, 'h3')).toEqual([
      'With reviews',
      '1 more to ask about first',
    ]);
    expect(textOf(page, 'ul:last-of-type a')).toEqual([
      'ATS1000 Leading teams',
    ]);
  });

  it('says so when the handbook gives no marks', async () => {
    const [text] = textOf(await render({ assessments: [] }), 'li');

    expect(text).toContain('No marks in the handbook');
  });

  it('has its own title, tags and canonical link', async () => {
    const page = await render({});

    expect(page.title).toContain('Find Monash Electives');
    expect(
      page.querySelector('[property="og:title"]')?.getAttribute('content')
    ).toBe(page.title);
    expect(
      page.querySelector('link[rel="canonical"]')?.getAttribute('href')
    ).toBe('https://monstar.wired.org.au/electives');
  });

  it('shows markup in names, conditions and tasks as text', async () => {
    const attack = '<img src=x onerror="alert(1)">';
    const page = await render({
      name: attack,
      conditions: [attack],
      assessments: [
        { name: attack, type: 'written', weight: 100, hurdle: null },
      ],
    });

    expect(page.querySelector('img')).toBeNull();
    expect(textOf(page, 'li')[0]).toContain(attack);
  });
});

describe('renderJobsPages', () => {
  const render = async () => {
    const { renderJobsPages } = await import('./render');
    return renderJobsPages().map(({ path, html }) => ({
      path,
      page: new DOMParser().parseFromString(html, 'text/html'),
    }));
  };

  it('gives each address its own title, tags and canonical link', async () => {
    const pages = await render();

    expect(pages.map(({ path, page }) => [path, page.title])).toEqual([
      ['/jobs', 'Monash Student Jobs, Volunteering and Teams | MonSTAR'],
      [
        '/jobs/paid',
        'Monash Student Jobs: Casual and Part-Time Work | MonSTAR',
      ],
      [
        '/jobs/volunteering',
        'Monash Volunteering Opportunities for Students | MonSTAR',
      ],
      [
        '/jobs/student-teams',
        'Monash Student Teams and When They Recruit | MonSTAR',
      ],
    ]);
    for (const { path, page } of pages) {
      expect(
        page.querySelector('[property="og:title"]')?.getAttribute('content')
      ).toBe(page.title);
      expect(
        page.querySelector('link[rel="canonical"]')?.getAttribute('href')
      ).toBe(`https://monstar.wired.org.au${path}`);
    }
  });

  it('lists every place of its kind, with its roles and closing dates', async () => {
    for (const { path, page } of await render()) {
      const places = PLACES.filter(
        ({ kind }) => path === '/jobs' || path === `/jobs/${kind}`
      );
      const lines = Array.from(
        page.querySelectorAll('app-root main li'),
        (line) => line.textContent ?? ''
      );

      expect(lines.length).toBe(places.length);
      for (const place of places) {
        const line = lines.find((text) => text.startsWith(`${place.name} `));
        for (const { name, closes } of place.roles) {
          expect(line).toContain(
            closes
              ? `${name} (closes ${formatDate(closes, 'd MMMM y', 'en')})`
              : name
          );
        }
      }
    }
  });
});

describe('renderPerksPage', () => {
  const render = async () => {
    const { renderPerksPage } = await import('./render');
    return new DOMParser().parseFromString(renderPerksPage().html, 'text/html');
  };

  it('has its own title, tags and canonical link', async () => {
    const page = await render();

    expect(page.title).toBe(
      'Monash Student Discounts and Free Stuff | MonSTAR'
    );
    expect(
      page.querySelector('[property="og:title"]')?.getAttribute('content')
    ).toBe(page.title);
    expect(
      page.querySelector('link[rel="canonical"]')?.getAttribute('href')
    ).toBe('https://monstar.wired.org.au/perks');
  });

  it('lists every perk with its link and who gets it', async () => {
    const lines = Array.from(
      (await render()).querySelectorAll('app-root main li')
    );

    expect(lines.length).toBe(PERKS.length);
    lines.forEach((line, i) => {
      const { name, link, about, who = '' } = PERKS[i];
      expect(line.querySelector('a')?.getAttribute('href')).toBe(link);
      expect(line.textContent).toContain(name);
      expect(line.textContent).toContain(about);
      expect(line.textContent).toContain(who);
    });
  });
});

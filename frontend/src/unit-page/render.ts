import { getJobsPageMeta, KIND_PAGES } from '@features/jobs/jobs-board.seo';
import { KindPage, Place, Role } from '@features/jobs/jobs.types';
import { LAST_CHECKED, PLACES } from '@features/jobs/places';
import { LAST_CHECKED as PERKS_CHECKED, PERKS } from '@features/perks/perks';
import { META_PERKS } from '@features/perks/perks.seo';
import { Perk } from '@features/perks/perks.types';
import { META_ELECTIVES } from '@features/units/electives/electives.seo';
import { Elective, Part } from '@features/units/electives/electives.types';
import { CAMPUSES, TIMES } from '@features/units/electives/engine/choices';
import {
  electivesAt,
  partsOf,
} from '@features/units/electives/engine/find-electives';
import { overallRatingOf } from '@features/units/overall-rating.helper';
import { IElective, IUnitDeeplyPopulated } from '@features/units/unit.schema';
import { unitJsonLd } from '@features/units/unit-overview/unit-json-ld';
import { getUnitPageMeta } from '@features/units/unit-overview/unit-overview.seo';
import { Task } from '@features/units/engine/tasks.types';
import { factsOf, tasksOf } from '@features/units/engine/unit-facts';
import { FactPart } from '@features/units/engine/unit-facts.types';

declare const BUILT_INDEX_HTML: string;

export const indexHtml = BUILT_INDEX_HTML;

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
};

const escapeHtml = (text: string) =>
  text.replace(/[&<>"]/g, (char) => ENTITIES[char]);

const element = (tag: string, text = '') =>
  `<${tag}>${escapeHtml(text)}</${tag}>`;

const linkItem = (href: string, label: string, text: string) =>
  `<li><a href="${escapeHtml(href)}">${escapeHtml(label)}</a> ${escapeHtml(text)}</li>`;

export function renderUnitPage(unit: IUnitDeeplyPopulated): string {
  const meta = getUnitPageMeta(unit);
  const jsonLd = JSON.stringify(unitJsonLd(unit, meta.url)).replace(
    /</g,
    '\\u003c'
  );
  return fillIn(
    meta,
    unitText(unit),
    `<script type="application/ld+json" id="page-jsonld">${jsonLd}</script>`
  );
}

export function renderElectivesPage(units: IElective[]): string {
  return fillIn(META_ELECTIVES, electivesText(units));
}

export function renderJobsPages() {
  return [undefined, ...KIND_PAGES].map((page) => {
    const meta = getJobsPageMeta(page);
    return { path: meta.path, html: fillIn(meta, jobsText(page)) };
  });
}

export function renderPerksPage() {
  return { path: '/perks', html: fillIn(META_PERKS, perksText()) };
}

const fillIn = (
  { title, tags, url }: ReturnType<typeof getUnitPageMeta>,
  text: string[],
  jsonLd = ''
) => {
  let html = indexHtml;
  for (const [key, content] of Object.entries(tags)) {
    html = html.replace(
      new RegExp(`(<meta (?:name|property)="${key}" content=")[^"]*`),
      (_, start: string) => start + escapeHtml(content)
    );
  }
  return html
    .replace(
      /<title>.*<\/title>/,
      () =>
        element('title', title) +
        `<link rel="canonical" href="${escapeHtml(url)}">` +
        jsonLd
    )
    .replace('<app-root>', () =>
      [
        '<app-root>',
        '<style>.page-text{display:none}</style>',
        '<noscript><style>.page-text{display:block;padding:1rem;color:#fff}</style></noscript>',
        '<main class="page-text">',
        ...text,
        '</main>',
      ].join('')
    );
};

const ratingsText = (unit: IUnitDeeplyPopulated) => {
  const { count, average } = overallRatingOf(unit);
  if (!count) return 'No reviews yet.';

  const overall = `Reviews: ${count}. Overall ${average.toFixed(1)} out of 5`;
  return unit.reviews.length
    ? `${overall}, ` +
        `enjoyment ${unit.avgContentRating.toFixed(1)}, ` +
        `simplicity ${unit.avgFacultyRating.toFixed(1)}, ` +
        `usefulness ${unit.avgRelevancyRating.toFixed(1)}.`
    : `${overall}.`;
};

const lineText = (line: FactPart[]) =>
  line
    .map(({ text, is }) =>
      is === 'unit'
        ? `<a href="/unit/${text.toLowerCase()}">${text}</a>`
        : escapeHtml(text)
    )
    .join('');

const factsText = (unit: IUnitDeeplyPopulated) => {
  if (!unit.handbookYear || unit.discontinued) return [];
  const tasks = tasksOf(unit);
  return [
    ...(tasks.length
      ? [
          element('h2', 'Where your marks come from'),
          '<ul>',
          ...tasks.map((task) => element('li', taskText(task))),
          '</ul>',
        ]
      : []),
    ...factsOf(unit).map(
      ({ label, lines }) => `<p>${label}: ${lines.map(lineText).join('; ')}</p>`
    ),
    element(
      'p',
      `${unit.creditPoints} credit points. From the ${unit.handbookYear} handbook.`
    ),
  ];
};

const unitText = (unit: IUnitDeeplyPopulated) => [
  element('h1', `${unit.unitCode.toUpperCase()} ${unit.name}`),
  element('p', ratingsText(unit)),
  ...factsText(unit),
  element('p', unit.aiOverview?.summary),
  ...unit.reviews.flatMap((review) => [
    element('h2', review.title),
    element('p', `${review.overallRating} out of 5, ${review.year}`),
    element('p', review.description),
  ]),
];

const taskText = ({ name, weight, hurdle }: Task) =>
  `${name} ${weight}%${hurdle ? ', hurdle' : ''}`;

const electiveText = (elective: Elective) => {
  const { unitCode, name, reviewCount, rating, notes, tasks } = elective;
  const facts = [
    ...(reviewCount
      ? [`Rated ${rating.toFixed(1)} out of 5, reviews: ${reviewCount}`]
      : []),
    ...notes,
    ...(tasks.length ? tasks.map(taskText) : ['No marks in the handbook']),
  ];
  return linkItem(
    `/unit/${unitCode}`,
    `${unitCode.toUpperCase()} ${name}`,
    facts.join('. ')
  );
};

const partText = ({ title = 'With reviews', note, electives }: Part) => [
  element('h3', title),
  element('p', note),
  '<ul>',
  ...electives.map(electiveText),
  '</ul>',
];

const electivesText = (units: IElective[]) => [
  element('h1', 'Monash electives'),
  element('p', META_ELECTIVES.tags.description),
  ...CAMPUSES.flatMap((campus) =>
    TIMES.flatMap(({ value, label }) => {
      const parts = partsOf(electivesAt(units, campus, value), 'rating');
      return parts.length
        ? [
            element('h2', `Electives at ${campus} in ${label}`),
            ...parts.flatMap(partText),
          ]
        : [];
    })
  ),
];

const dateText = (date: string) =>
  new Date(date).toLocaleDateString('en-AU', {
    dateStyle: 'long',
    timeZone: 'UTC',
  });

const roleText = ({ name, closes, seenOpen }: Role) => {
  if (closes) return `${name} (closes ${dateText(closes)})`;
  return seenOpen ? `${name} (seen open on ${dateText(seenOpen)})` : name;
};

const placeText = (place: Place) => {
  const facts = [
    place.hours,
    place.campus,
    place.onlyFor,
    `Usually takes people: ${place.opens}`,
    `Roles: ${place.roles.map(roleText).join(', ')}`,
  ];
  return linkItem(
    place.link,
    place.name,
    `${place.about} ${facts.filter(Boolean).join('. ')}`
  );
};

const placesText = ({ kind }: KindPage) => [
  '<ul>',
  ...PLACES.filter((place) => place.kind === kind).map(placeText),
  '</ul>',
];

const jobsText = (page?: KindPage) => {
  const { heading, tags } = getJobsPageMeta(page);
  return [
    element('h1', heading),
    element('p', tags.description),
    ...(page
      ? placesText(page)
      : KIND_PAGES.flatMap((kindPage) => [
          element('h2', kindPage.title),
          ...placesText(kindPage),
        ])),
    element('p', `Last checked on ${dateText(LAST_CHECKED)}.`),
  ];
};

const perkText = ({ link, name, kind, price, about, who, where }: Perk) =>
  linkItem(
    link,
    name,
    [`${price ?? kind}.`, about, who ?? where].filter(Boolean).join(' ')
  );

const perksText = () => [
  element('h1', META_PERKS.heading),
  element('p', META_PERKS.tags.description),
  '<ul>',
  ...PERKS.map(perkText),
  '</ul>',
  element('p', `Last checked on ${dateText(PERKS_CHECKED)}.`),
];

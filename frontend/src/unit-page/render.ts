import { META_ELECTIVES } from '@features/units/electives/electives.seo';
import {
  Elective,
  Part,
  Task,
} from '@features/units/electives/electives.types';
import { CAMPUSES, TIMES } from '@features/units/electives/engine/choices';
import {
  electivesAt,
  partsOf,
} from '@features/units/electives/engine/find-electives';
import { overallRatingOf } from '@features/units/overall-rating.helper';
import { IElective, IUnitDeeplyPopulated } from '@features/units/unit.schema';
import { unitJsonLd } from '@features/units/unit-overview/unit-json-ld';
import { getUnitPageMeta } from '@features/units/unit-overview/unit-overview.seo';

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

const unitText = (unit: IUnitDeeplyPopulated) => [
  element('h1', `${unit.unitCode.toUpperCase()} ${unit.name}`),
  element('p', ratingsText(unit)),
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
  const link = escapeHtml(`/unit/${unitCode}`);
  const label = escapeHtml(`${unitCode.toUpperCase()} ${name}`);
  return `<li><a href="${link}">${label}</a> ${escapeHtml(facts.join('. '))}</li>`;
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

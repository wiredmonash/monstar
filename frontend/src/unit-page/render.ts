import { IUnitDeeplyPopulated } from '@features/units/unit.schema';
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
  const { title, tags, url } = getUnitPageMeta(unit);
  const jsonLd = JSON.stringify(unitJsonLd(unit, url)).replace(/</g, '\\u003c');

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
        `<script type="application/ld+json" id="page-jsonld">${jsonLd}</script>`
    )
    .replace('<app-root>', () => `<app-root>${unitText(unit)}`);
}

const unitText = (unit: IUnitDeeplyPopulated) =>
  [
    '<style>.unit-text{display:none}</style>',
    '<noscript><style>.unit-text{display:block;padding:1rem;color:#fff}</style></noscript>',
    '<main class="unit-text">',
    element('h1', `${unit.unitCode.toUpperCase()} ${unit.name}`),
    element(
      'p',
      unit.reviews.length
        ? `Reviews: ${unit.reviews.length}. ` +
            `Overall ${unit.avgOverallRating.toFixed(1)} out of 5, ` +
            `enjoyment ${unit.avgContentRating.toFixed(1)}, ` +
            `simplicity ${unit.avgFacultyRating.toFixed(1)}, ` +
            `usefulness ${unit.avgRelevancyRating.toFixed(1)}.`
        : 'No reviews yet.'
    ),
    element('p', unit.aiOverview?.summary),
    ...unit.reviews.flatMap((review) => [
      element('h2', review.title),
      element('p', `${review.overallRating} out of 5, ${review.year}`),
      element('p', review.description),
    ]),
    '</main>',
  ].join('');

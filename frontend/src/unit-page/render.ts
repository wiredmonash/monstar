/**
 * The unit page as plain HTML, for search engines, link previews and the first
 * paint. The backend fills it in per request (backend/index.js), and Angular
 * replaces it once it starts. The markup and classes follow the components, and
 * unit-page.scss reuses their stylesheets, so the switch does not move anything.
 */
import { byMostLikes } from '@features/reviews/review-order.helper';
import { highlightUnitCodes } from '@features/reviews/highlight-unit-codes.helper';
import { IReviewAuthorPopulated } from '@features/reviews/review.schema';
import { IUnitDeeplyPopulated } from '@features/units/unit.schema';
import { unitJsonLd } from '@features/units/unit-overview/unit-json-ld';
import { getUnitPageMeta } from '@features/units/unit-overview/unit-overview.seo';
import { PAGE_LINKS, RAIL_LINKS } from '@layout/navbar/navbar-links';
import { DEFAULT_PROFILE_IMG } from '@shared/constants';
import { component, markup, Markup, scriptJson } from './markup';

// Filled in by build.mjs
declare const BUILT_INDEX_HTML: string;
declare const BUILT_CSS: string;
declare const BUILT_FOOTER: string;
declare const BUILT_SKULL: string;

/** The page index.html ships with, for when a unit cannot be read. */
export const indexHtml = BUILT_INDEX_HTML;

export function renderUnitPage(unit: IUnitDeeplyPopulated): string {
  const { reviews, cards } = reviewsThatFit(unit);
  return page(
    withMeta(indexHtml, unit, reviews),
    unitContent(unit, cards),
    // From a part of the reviews Angular would show the wrong numbers, so then
    // it waits for the API, as it does on every other page
    cards.length === unit.reviews.length ? unit : undefined
  );
}

export function renderNotFoundPage(): string {
  const content = markup`
    <app-not-found>${component(
      '_x',
      markup`
        <div class="card-container">
          ${new Markup(BUILT_SKULL)}
          <p-card>
            <div class="p-card p-component" style="width:25rem;max-width:calc(100vw - 2rem);overflow:hidden">
              <div class="p-card-body">
                <div class="p-card-title">404 Not Found</div>
                <div class="p-card-content">
                  <p class="m-0">Where did you end up?</p>
                  <p-button class="home-button">
                    <a class="p-button p-component" style="text-decoration:none" href="/"><span class="p-button-label">Go Home</span></a>
                  </p-button>
                </div>
              </div>
            </div>
          </p-card>
        </div>`
    )}</app-not-found>`;
  return page(indexHtml, content, null, footer);
}

/* ---------------------------------- Page ---------------------------------- */

/**
 * Puts the content inside app-root, which Angular empties when it starts, and
 * the unit next to it, which Angular's TransferState reads.
 */
function page(
  html: string,
  content: Markup,
  unit: IUnitDeeplyPopulated | null | undefined,
  footer?: Markup
): string {
  const root = markup`
    <app-root>
      <style>${new Markup(BUILT_CSS)}</style>
      <noscript><style>.rest{display:inline!important}.js{display:none!important}</style></noscript>
      ${component(
        '_r',
        markup`
          <div class="wrapper">
            <header>${navbar}</header>
            <main class="content">${content}</main>
            ${footer}
          </div>`
      )}
    </app-root>
    <script type="application/json" id="ng-state">${scriptJson({ unit })}</script>`;
  return html.replace('<app-root></app-root>', () => root.html);
}

/**
 * Swaps the site-wide title, meta tags and canonical link for the unit's, near
 * the top of the head because link previews read only the first few kilobytes.
 */
function withMeta(
  html: string,
  unit: IUnitDeeplyPopulated,
  reviews: IReviewAuthorPopulated[]
): string {
  const { title, tags, url } = getUnitPageMeta(unit);

  let head = html;
  for (const key of Object.keys(tags)) {
    head = head.replace(
      new RegExp(`<meta\\s+(?:name|property)="${key}"[^>]*>`),
      ''
    );
  }
  const canonical = /<link rel="canonical" href="([^"]*)"[^>]*>/;
  const defaultCanonical = canonical.exec(html)?.[1];
  head = head.replace(canonical, '');

  // Leaving the page puts the defaults back (see SeoService)
  return head.replace(
    /<title>([^<]*)<\/title>/,
    (_, defaultTitle: string) =>
      markup`
        <title data-default="${new Markup(defaultTitle)}">${title}</title>
        ${Object.entries(tags).map(([key, content]) =>
          key.startsWith('og:')
            ? markup`<meta property="${key}" content="${content}">`
            : markup`<meta name="${key}" content="${content}">`
        )}
        <link rel="canonical" href="${url}" data-default="${defaultCanonical}">
        <script type="application/ld+json" id="page-jsonld">${scriptJson(
          unitJsonLd(unit, url, reviews)
        )}</script>`.html
  );
}

const footer = markup`
  <footer>
    <app-footer>${component('_f', new Markup(BUILT_FOOTER))}</app-footer>
  </footer>`;

const railItem = 'rail-item text-700';

const navbar = markup`<app-navbar>${component(
  '_n',
  markup`
    <nav class="navbar" aria-label="Main">
      <div class="start">
        <span class="hamburger-menu js"><i class="pi pi-bars"></i></span>
        <div class="page-links">
          ${PAGE_LINKS.map(
            ({ label, route, pages }) => markup`
              <a href="${route}" ${
                pages.includes('unit') && markup`aria-current="true"`
              }>${label}</a>`
          )}
        </div>
      </div>
      <a class="name prevent-select" href="/" aria-label="MonSTAR, home">Mon<span>STAR</span></a>
      <div class="end"></div>
    </nav>
    <aside class="sidebar-rail">
      <span class="${railItem} rail-toggle">
        <span class="rail-icon"><i class="pi pi-bars"></i></span>
      </span>
      <hr class="mx-2 border-top-1 border-none surface-border">
      <span class="${railItem}"></span>
      <hr class="mx-2 border-top-1 border-none surface-border">
      <nav class="rail-links" aria-label="Pages">
        ${RAIL_LINKS.map(
          (link) => markup`
            <a class="${railItem}" href="${link.route}">
              <span class="rail-icon"><i class="${link.icon}"></i></span>
              <span class="rail-label font-medium">${link.label}</span>
            </a>`
        )}
      </nav>
    </aside>`
)}</app-navbar>`;

/* ---------------------------------- Unit ---------------------------------- */

const unitContent = (unit: IUnitDeeplyPopulated, cards: Markup[]) =>
  markup`<app-unit-overview>${component(
    '_o',
    markup`
    <div class="unit-overview-container">
      <div class="left-column">
        ${scrollPanel(
          'left-column-scroll',
          markup`
            <app-unit-review-header>${component('_h', unitHeader(unit))}</app-unit-review-header>
            <br><br>
            <app-ai-overview>${component('_a', aiOverview(unit))}</app-ai-overview>
            <br><br>`
        )}
      </div>
      <div class="right-column">
        ${scrollPanel(
          'reviews-scroll',
          markup`
            <div class="reviews-container">
              ${cards}
            </div>
            ${endOfReviews(unit.reviews.length, cards.length)}
            <div class="spacer" style="height:3rem"></div>`
        )}
      </div>
    </div>`
  )}</app-unit-overview>`;

const scrollPanel = (styleClass: string, content: Markup) => markup`
  <p-scrollpanel>
    <div class="p-scrollpanel p-component ${styleClass}" style="width:100%;height:100%">
      <div class="p-scrollpanel-wrapper">
        <div class="p-scrollpanel-content">${content}</div>
      </div>
      <div class="p-scrollpanel-bar p-scrollpanel-bar-x p-scrollpanel-hidden"></div>
      <div class="p-scrollpanel-bar p-scrollpanel-bar-y p-scrollpanel-hidden"></div>
    </div>
  </p-scrollpanel>`;

// Rounds halves up, like Angular's number pipe
const oneDecimal = (value: number) =>
  (Math.round((value + Number.EPSILON) * 10) / 10).toFixed(1);

const reviewCount = (count: number) =>
  count === 0 ? 'No reviews' : count === 1 ? '1 review' : `${count} reviews`;

const stars = (rating: number) =>
  [1, 2, 3, 4, 5].map((star) => {
    const icon =
      rating >= star ? 'star-fill' : rating > star - 1 ? 'star-half' : 'star';
    return markup`<i class="bi bi-${icon}"></i>`;
  });

const unitHeader = (unit: IUnitDeeplyPopulated) => markup`
  <div class="unit-review-header">
    <div class="header-content prevent-select">
      <div class="unit-info">
        <div class="unit-code-wrapper">
          <h1 class="unit-code">
            ${unit.unitCode.toUpperCase()}
            <i class="pi pi-external-link"></i>
          </h1>
        </div>
        <p class="unit-name">${unit.name}</p>
        ${unit.discontinued && markup`<p class="unit-status">No longer in the handbook.</p>`}
      </div>
      <div class="overall-rating prevent-select">
        <h2>${oneDecimal(unit.avgOverallRating)} <span>out of 5</span></h2>
        <div class="stars">${stars(unit.avgOverallRating)}</div>
        <p class="review-count">${reviewCount(unit.reviews.length)}</p>
      </div>
    </div>
    <div class="detailed-ratings">
      ${ratingKnob('Enjoyment', unit.avgContentRating)}
      ${ratingKnob('Simplicity', unit.avgFacultyRating)}
      ${ratingKnob('Usefulness', unit.avgRelevancyRating)}
    </div>
    <div class="actions">
      <div>${button('Review', 'pencil', true)}</div>
      ${button('Sort', 'sliders-h')}
      <div class="map">${button('Map', 'map-marker')}</div>
    </div>
  </div>`;

// The arc p-knob draws at its default radius
const KNOB_ARC = 'M 30 84.64 A 40 40 0 1 1 70 84.64';

const ratingKnob = (label: string, rating: number) => markup`
  <div class="rating-section prevent-select">
    <p>${label} <i class="pi pi-info-circle"></i></p>
    <p-knob>
      <div class="p-knob p-component">
        <svg viewBox="0 0 100 100" role="img" aria-label="${rating.toFixed(1)} out of 5" style="width:80px;height:80px">
          <path d="${KNOB_ARC}" stroke-width="16" stroke="rgba(255,255,255,0.2)" class="p-knob-range"></path>
          <path d="${KNOB_ARC}" pathLength="5" stroke-dasharray="${rating} 5" stroke-width="16" stroke="#e288e2" class="p-knob-value"></path>
          <text x="50" y="57" text-anchor="middle" fill="var(--text-color-secondary, Black)" class="p-knob-text">${rating.toFixed(1)}</text>
        </svg>
      </div>
    </p-knob>
  </div>`;

// Nothing for these to do until Angular starts, so they stay out of tab order
const button = (label: string, icon: string, primary = false) => markup`
  <p-button class="p-element${primary && ' p-disabled'}">
    <button type="button" tabindex="-1" class="p-button p-component p-button-rounded" ${
      primary &&
      markup`disabled style="background-color:var(--primary-color);border:none"`
    }>
      <span class="p-button-icon p-button-icon-left pi pi-${icon}"></span>
      <span class="p-button-label">${label}</span>
    </button>
  </p-button>`;

function aiOverview({ aiOverview }: IUnitDeeplyPopulated): Markup {
  if (!aiOverview?.summary?.trim()) return markup``;
  const { summary, model, generatedAt } = aiOverview;

  const date =
    generatedAt &&
    new Date(generatedAt).toLocaleDateString('en-AU', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'Australia/Melbourne',
    });
  const modelIcon = model?.toLowerCase().includes('gemini')
    ? 'google'
    : 'sparkles';

  return markup`
    <div class="ai-overview-highlight">
      <p-card class="ai-overview-card">
        <div class="p-card p-component">
          <div class="p-card-header">
            <div class="ai-overview-header">
              <i class="pi pi-sparkles ai-overview-icon"></i>
              <div class="ai-overview-title">
                <h3>AI Overview</h3>
                <span class="ai-overview-date"><span class="generated">Generated </span>${date}</span>
              </div>
              ${
                model &&
                markup`
                  <div class="ai-model-badge">
                    <i class="pi pi-${modelIcon}"></i>
                    <span>${model.replaceAll('-', ' ')}</span>
                  </div>`
              }
            </div>
          </div>
          <div class="p-card-body">
            <div class="p-card-content">
              <div class="ai-overview-content"><p>${summary}</p></div>
            </div>
          </div>
        </div>
      </p-card>
    </div>`;
}

const endOfReviews = (count: number, shown: number) =>
  markup`
    <h3 class="text-center prevent-select" style="color:var(--text-color);margin-top:5rem${
      count === 0 && ';margin-bottom:1rem'
    }">
      ${
        count > shown
          ? `And ${count - shown} more...`
          : count
            ? "That's all the reviews..."
            : 'No reviews for this unit...'
      }
    </h3>
    <h4 class="text-center prevent-select" style="color:var(--text-color);margin-bottom:5rem">
      Have you done this unit? You should write a review!
    </h4>`;

/* --------------------------------- Reviews -------------------------------- */

// Vercel answers 500 instead of a function response over 4.5 MB. A review can be
// 100 KB, and a unit code in it grows 34 times when it becomes a link.
// https://vercel.com/docs/functions/limitations#response-body-size
const MAX_REVIEW_BYTES = 2_000_000;

// Rendering a card only to find it too big is slow. After a few of those, a page
// renders only reviews that fit however much they grow.
const MAX_REJECTED_CARDS = 5;
const MAX_GROWTH = 35;
const EMPTY_CARD_BYTES = 3_500; // A little over what it is

const byteLength = (text: string) => new TextEncoder().encode(text).length;

/**
 * The reviews to put in the page and their cards, most liked first. Skips those
 * there is no room for.
 */
function reviewsThatFit(unit: IUnitDeeplyPopulated) {
  const reviews: IReviewAuthorPopulated[] = [];
  const cards: Markup[] = [];
  let room = MAX_REVIEW_BYTES;
  let rejected = 0;
  for (const review of [...unit.reviews].sort(byMostLikes)) {
    // The text is in the structured data, Angular's state and the card, where it
    // only gets longer
    const json = 2 * byteLength(scriptJson(review).html);
    const text = byteLength(review.title + review.description);
    const cardEstimate =
      rejected < MAX_REJECTED_CARDS
        ? text
        : text * MAX_GROWTH + EMPTY_CARD_BYTES;
    if (json + cardEstimate > room) continue;

    const card = reviewCard(review);
    const size = json + byteLength(card.html);
    if (size > room) {
      rejected++;
      continue;
    }
    room -= size;
    reviews.push(review);
    cards.push(card);
  }
  return { reviews, cards };
}

// The review card shows this much of a review until "Show More" is pressed
const PREVIEW_LENGTH = 350;

const circles = (rating: number) => markup`
  <app-rating-circles>${[1, 2, 3, 4, 5].map((circle) => {
    const fill =
      rating >= circle ? 'full' : rating > circle - 1 ? 'half' : 'empty';
    return markup`<i class="circle ${fill}-circle" _s></i>`;
  })}</app-rating-circles>`;

function reviewText(text: string): Markup {
  // Not in the middle of an emoji
  const end = /[\uD800-\uDBFF]/.test(text.charAt(PREVIEW_LENGTH - 1))
    ? PREVIEW_LENGTH - 1
    : PREVIEW_LENGTH;
  const rest = text.slice(end);
  return markup`
    <p class="review">${new Markup(highlightUnitCodes(text.slice(0, end)))}${
      rest &&
      markup`<span class="js">...</span><span class="rest">${new Markup(
        highlightUnitCodes(rest)
      )}</span>`
    }</p>
    ${
      rest &&
      markup`
        <button type="button" tabindex="-1" class="btn btn-link p-0 mb-3 js">
          <i class="bi bi-chevron-down"></i> Show More
        </button>`
    }`;
}

/** A review without its author: names stay out of the HTML that crawlers keep. */
const reviewCard = (review: IReviewAuthorPopulated) =>
  markup`<app-review-card>${component(
    '_c',
    markup`
    <div class="container review-card-container mt-5">
      <div class="review-card position-relative">
        <div class="row">
          <div class="col-md-4 review-column header-container">
            <div class="main-details">
              <h5>${review.title || 'No Title'}</h5>
              <p class="d-flex align-items-center user-section">
                <img src="${DEFAULT_PROFILE_IMG}" alt="" class="mr-2 profile-picture" loading="lazy" crossorigin="anonymous" referrerpolicy="no-referrer">
                <span>&ZeroWidthSpace;</span>
                <p-badge class="ms-2">
                  <b class="p-badge p-component" style="background-color:white">${review.year}</b>
                </p-badge>
              </p>
            </div>
            <div class="overall-section only-wide">
              <h5 class="heading">Overall Rating</h5>
              <div class="d-flex justify-content-center">
                <div class="stars-overall">${stars(review.overallRating)}</div>
              </div>
            </div>
          </div>
          <div class="col-md-8 main-content-container">
            ${reviewText(review.description)}
            <div class="row categories">
              <div class="col-12 overall-category-container only-narrow">
                <div class="category overall">
                  <h6 class="category-header">Overall</h6>
                  ${circles(review.overallRating)}
                </div>
              </div>
              <div class="category content">
                <h6 class="category-header">Enjoyment</h6>
                <div>${circles(review.contentRating)}</div>
              </div>
              <div class="category faculty">
                <h6 class="category-header">Simplicity</h6>
                ${circles(review.facultyRating)}
              </div>
              <div class="category relevancy">
                <h6 class="category-header">Usefulness</h6>
                ${circles(review.relevancyRating)}
              </div>
              <div class="col-md-3 col-lg-3 d-flex flex-column justify-content-end actions">
                <div class="action-buttons-container">
                  <div class="thumb-buttons" style="color:gray">
                    <span class="me-2">${review.likes}</span>
                    <i class="thumbs pi pi-thumbs-up-fill"></i>
                    <span class="me-2 ml-3">${review.dislikes}</span>
                    <i class="thumbs pi pi-thumbs-down-fill"></i>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>`
  )}</app-review-card>`;

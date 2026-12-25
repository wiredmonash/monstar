// Runs after `ng build`. Bundles render.ts, with the built index.html and the
// page's styles inside it, into the one file the backend needs.
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { compile } from 'sass';

// The components on the page and their marks in render.ts, in the order Angular
// adds their styles
const COMPONENTS = {
  _r: ['app-root', 'app.component'],
  _n: ['app-navbar', 'layout/navbar/navbar.component'],
  _f: ['app-footer', 'layout/footer/footer.component'],
  _x: ['app-not-found', 'features/info/not-found/not-found.component'],
  _o: [
    'app-unit-overview',
    'features/units/unit-overview/unit-overview.component',
  ],
  _h: [
    'app-unit-review-header',
    'features/units/unit-overview/unit-review-header/unit-review-header.component',
  ],
  _a: [
    'app-ai-overview',
    'features/units/unit-overview/ai-overview/ai-overview.component',
  ],
  _c: ['app-review-card', 'features/reviews/review-card/review-card.component'],
  _s: [
    'app-rating-circles',
    'features/reviews/rating-circles/rating-circles.component',
  ],
};

const compileSass = (path) =>
  compile(path, {
    loadPaths: ['src/app/styles'],
    style: 'compressed',
    logger: { warn() {} }, // ng build already reports these stylesheets
  }).css;

/** Adds the component's mark to each part of a selector, up to ::ng-deep. */
function scopeSelector(selector, mark, host) {
  const [own, ...deep] = selector.split('::ng-deep');
  const scoped = own.replace(
    /([^\s>+~:()]*)((?:::?[\w-]+(?:\([^()]*\))?)*)/g,
    (part, name, pseudo) => {
      if (!part) return '';
      // :is() gives the element the weight of the attribute Angular uses
      if (pseudo.startsWith(':host'))
        return `:is(${host},._)${pseudo.slice(':host'.length)}`;
      return `${name}[${mark}]${pseudo}`;
    }
  );
  return [scoped, ...deep].join('');
}

/** Does what Angular does to a component's styles, with a shorter attribute. */
function scope(css, mark, host) {
  const blocks = [];
  return css.replace(/([^{};]*)\{|\}/g, (match, prelude) => {
    if (match === '}') {
      blocks.pop();
      return match;
    }
    blocks.push(prelude);
    if (prelude.startsWith('@') || blocks.some((b) => /^@.*keyframes/.test(b)))
      return match;
    const selectors = prelude.split(/,(?![^()]*\))/);
    return selectors.map((s) => scopeSelector(s, mark, host)).join() + '{';
  });
}

const css =
  Object.entries(COMPONENTS)
    .map(([mark, [host, path]]) =>
      scope(compileSass(`src/app/${path}.scss`), mark, host)
    )
    .join('')
    .replace(/(["']?)Poppins\1,/g, '$&"Poppins Fallback",') +
  compileSass('src/unit-page/unit-page.scss');

/** Reads a component's template, without comments and space between tags. */
const template = (path) =>
  readFileSync(`src/app/${path}.component.html`, 'utf8')
    .replace(/<!--[^]*?-->/g, '')
    .replace(/\s+/g, ' ')
    .replace(/> </g, '><')
    .trim();

buildSync({
  entryPoints: ['src/unit-page/render.ts'],
  outfile: 'dist/unit-page.js',
  bundle: true,
  format: 'esm',
  platform: 'node',
  define: {
    BUILT_INDEX_HTML: JSON.stringify(
      readFileSync('dist/frontend/browser/index.html', 'utf8')
    ),
    BUILT_CSS: JSON.stringify(css),
    BUILT_FOOTER: JSON.stringify(
      template('layout/footer/footer').replaceAll('routerLink=', 'href=')
    ),
    BUILT_SKULL: JSON.stringify(
      /<svg.*<\/svg>/.exec(template('features/info/not-found/not-found'))[0]
    ),
  },
});

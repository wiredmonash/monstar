import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { compile } from 'sass';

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
    logger: { warn() {} },
  }).css;

function scopeSelector(selector, mark, host) {
  const [own, ...deep] = selector.split('::ng-deep');
  const scoped = own.replace(
    /([^\s>+~:()]*)((?:::?[\w-]+(?:\([^()]*\))?)*)/g,
    (part, name, pseudo) => {
      if (!part) return '';
      if (pseudo.startsWith(':host'))
        return `:is(${host},._)${pseudo.slice(':host'.length)}`;
      return `${name}[${mark}]${pseudo}`;
    }
  );
  return [scoped, ...deep].join('');
}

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

import { MarkupValue } from './markup.types';

/** Markup that is safe to put in a page as it is. */
export class Markup {
  constructor(readonly html: string) {}
}

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => ENTITIES[char]);

const isText = (value: MarkupValue) =>
  typeof value === 'string' || typeof value === 'number';

const toHtml = (value: MarkupValue): string => {
  if (value instanceof Markup) return value.html;
  if (Array.isArray(value)) return value.map(toHtml).join('');
  if (value === null || value === undefined || value === false) return '';
  return escapeHtml(String(value));
};

/**
 * Builds HTML from a template. Escapes every value that is not itself markup,
 * because unit names and reviews are untrusted text. Drops the whitespace
 * between tags, as Angular does, so both versions of a page space inline
 * elements the same.
 */
export const markup = (
  strings: TemplateStringsArray,
  ...values: MarkupValue[]
): Markup =>
  new Markup(
    strings
      .map((part, i) => {
        let html = part.replace(/\s+/g, ' ').replace(/> </g, '><');
        if (!isText(values[i - 1])) html = html.replace(/^ </, '<');
        if (!isText(values[i])) html = html.replace(/> $/, '>');
        return i < values.length ? html + toHtml(values[i]) : html;
      })
      .join('')
  );

/**
 * Marks the elements a component's template holds, the way Angular does, so
 * that build.mjs can scope the component's stylesheet to them. Elements inside
 * another component keep that one's mark, and what PrimeNG draws has none.
 */
export const component = (mark: string, { html }: Markup): Markup =>
  new Markup(
    html.replace(/<[a-z][^>]*?(?=\s*\/?>)/g, (tag) =>
      / _[a-z]$/.test(tag) || /^<(?!p-)[^>]* class="p-/.test(tag)
        ? tag
        : `${tag} ${mark}`
    )
  );

/** Writes JSON for a script tag. A `<` could close the tag, so it is escaped. */
export const scriptJson = (data: object): Markup =>
  new Markup(JSON.stringify(data).replace(/</g, '\\u003c'));

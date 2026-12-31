import { MarkupValue } from './markup.types';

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

export const component = (mark: string, { html }: Markup): Markup =>
  new Markup(
    html.replace(/<[a-z][^>]*?(?=\s*\/?>)/g, (tag) =>
      / _[a-z]$/.test(tag) || /^<(?!p-)[^>]* class="p-/.test(tag)
        ? tag
        : `${tag} ${mark}`
    )
  );

export const scriptJson = (data: object): Markup =>
  new Markup(JSON.stringify(data).replace(/</g, '\\u003c'));

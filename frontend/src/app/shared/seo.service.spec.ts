import { TestBed } from '@angular/core/testing';
import { SeoService } from './seo.service';

describe('SeoService', () => {
  const originalTitle = document.title;
  let link: HTMLLinkElement;

  const canonicals = () =>
    Array.from(document.querySelectorAll('link[rel="canonical"]'), (l) =>
      l.getAttribute('href')
    );

  const removeCanonicals = () =>
    document
      .querySelectorAll('link[rel="canonical"]')
      .forEach((l) => l.remove());

  beforeEach(() => {
    // Specs of other pages can leave theirs behind
    removeCanonicals();
    // What index.html ships with
    document.title = 'Default title';
    link = document.createElement('link');
    link.rel = 'canonical';
    link.setAttribute('href', 'https://site/');
    document.head.appendChild(link);
  });

  afterEach(() => {
    removeCanonicals();
    document.title = originalTitle;
  });

  it('puts the default title and canonical link back on leaving a page', () => {
    const seo = TestBed.inject(SeoService);

    seo.set('FIT1045 reviews', {}, 'https://site/unit/fit1045');
    expect(document.title).toBe('FIT1045 reviews');
    expect(canonicals()).toEqual(['https://site/unit/fit1045']);

    seo.clear();
    expect(document.title).toBe('Default title');
    expect(canonicals()).toEqual(['https://site/']);
  });

  it('reads the defaults of a page that arrives with its own tags', () => {
    document.title = 'FIT1045 reviews';
    const title = document.querySelector('title');
    title?.setAttribute('data-default', 'Default title');
    link.setAttribute('href', 'https://site/unit/fit1045');
    link.dataset['default'] = 'https://site/';
    const seo = TestBed.inject(SeoService);
    title?.removeAttribute('data-default');

    seo.clear();
    expect(document.title).toBe('Default title');
    expect(canonicals()).toEqual(['https://site/']);
  });
});

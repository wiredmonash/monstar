import { TestBed } from '@angular/core/testing';
import { BASE_URL } from './constants';
import { SeoService } from './seo.service';

describe('SeoService', () => {
  const originalTitle = document.title;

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
    expect(canonicals()).toEqual([BASE_URL + '/']);
  });

  it('reads the default title of a page that arrives with its own', () => {
    document.title = 'FIT1045 reviews';
    const title = document.querySelector('title');
    title?.setAttribute('data-default', 'Default title');
    const seo = TestBed.inject(SeoService);
    title?.removeAttribute('data-default');

    seo.clear();
    expect(document.title).toBe('Default title');
  });
});

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BASE_URL } from '@shared/constants';
import { AppComponent, maskPrivateUrl } from './app.component';

describe('maskPrivateUrl', () => {
  it('replaces the username in profile page URLs', () => {
    expect(
      maskPrivateUrl({
        type: 'pageview',
        url: 'https://monstar.wired.org.au/user/abcd1234?tab=reviews',
      })
    ).toEqual({
      type: 'pageview',
      url: 'https://monstar.wired.org.au/user/[username]?tab=reviews',
    });
  });

  it('keeps the invite to a group of friends to ourselves', () => {
    expect(
      maskPrivateUrl({
        type: 'pageview',
        url: 'https://monstar.wired.org.au/free-time/a1-B_2#the-key_to/it',
      })
    ).toEqual({
      type: 'pageview',
      url: 'https://monstar.wired.org.au/free-time/[group]',
    });
  });

  it('replaces the review in the address of an edit', () => {
    expect(
      maskPrivateUrl({
        type: 'pageview',
        url: 'https://monstar.wired.org.au/unit/fit1008/review/abc123',
      }).url
    ).toBe('https://monstar.wired.org.au/unit/fit1008/review/[id]');
  });

  it('leaves other pages alone', () => {
    const event = {
      type: 'pageview' as const,
      url: 'https://monstar.wired.org.au/unit/fit1008',
    };

    expect(maskPrivateUrl(event)).toEqual(event);
  });
});

describe('The canonical link when the app starts', () => {
  const start = () => {
    TestBed.overrideTemplate(AppComponent, '');
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    TestBed.createComponent(AppComponent);
    return Array.from(
      document.querySelectorAll('link[rel="canonical"]'),
      (link) => link.getAttribute('href')
    );
  };

  const removeCanonicals = () =>
    document
      .querySelectorAll('link[rel="canonical"]')
      .forEach((link) => link.remove());

  beforeEach(removeCanonicals);

  afterEach(removeCanonicals);

  it('points at the home page', () => {
    expect(start()).toEqual([BASE_URL + '/']);
  });

  it('stays the same on a page that arrives with its own', () => {
    document.head.insertAdjacentHTML(
      'beforeend',
      '<link rel="canonical" href="https://site/unit/fit1045" />'
    );
    expect(start()).toEqual(['https://site/unit/fit1045']);
  });
});

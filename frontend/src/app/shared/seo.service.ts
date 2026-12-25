import { DestroyRef, inject, Injectable } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { BASE_URL } from './constants';

const selector = (key: string) =>
  key.startsWith('og:') ? `property='${key}'` : `name='${key}'`;

const JSON_LD_ID = 'page-jsonld';

const defaultHref = (link: HTMLLinkElement | null) =>
  link?.dataset['default'] ?? link?.getAttribute('href');

@Injectable({
  providedIn: 'root',
})
export class SeoService {
  private meta = inject(Meta);
  private title = inject(Title);
  private keys: string[] = [];

  // What index.html ships with, read before any page writes its own. A page
  // that arrives with its own tags keeps the defaults in data-default.
  private defaultTitle =
    document.querySelector('title')?.dataset['default'] ??
    this.title.getTitle();
  private defaultCanonical = defaultHref(
    document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  );

  /**
   * Set the page title and its meta tags. Keys starting with `og:` are written
   * as `property` tags, the rest as `name` tags. Pass `canonical` to point the
   * canonical link at this page.
   */
  set(title: string, tags: Record<string, string>, canonical?: string) {
    this.title.setTitle(title);

    this.keys = Object.keys(tags);
    for (const [key, content] of Object.entries(tags)) {
      this.meta.updateTag(
        key.startsWith('og:')
          ? { property: key, content }
          : { name: key, content }
      );
    }

    if (canonical) this.setCanonical(canonical);
  }

  setCanonical(href: string) {
    document.querySelector('link[rel="canonical"]')?.remove();
    const link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    link.setAttribute('href', href);
    document.head.appendChild(link);
  }

  /**
   * Write the page's schema.org structured data, replacing any already set.
   */
  setJsonLd(data: object) {
    document.getElementById(JSON_LD_ID)?.remove();
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.id = JSON_LD_ID;
    script.textContent = JSON.stringify(data);
    document.head.appendChild(script);
  }

  /**
   * Remove the meta tags and structured data this service wrote, and put the
   * default title and canonical link back. Call when leaving the page.
   */
  clear() {
    this.title.setTitle(this.defaultTitle);
    if (this.defaultCanonical) this.setCanonical(this.defaultCanonical);
    document.getElementById(JSON_LD_ID)?.remove();
    for (const key of this.keys) this.meta.removeTag(selector(key));
    this.keys = [];
  }
}

/**
 * Point the canonical link at `path` until the page is left. Call it from the
 * page's constructor.
 */
export function useCanonical(path: string) {
  const seo = inject(SeoService);
  seo.setCanonical(BASE_URL + path);
  inject(DestroyRef).onDestroy(() => seo.clear());
}

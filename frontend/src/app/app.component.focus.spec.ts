import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { ClickBurstComponent } from '@layout/click-burst/click-burst.component';
import { FooterComponent } from '@layout/footer/footer.component';
import { NavbarComponent } from '@layout/navbar/navbar.component';
import { DEFAULT_TITLE } from '@shared/constants';
import { SeoService } from '@shared/seo.service';
import { AppComponent } from './app.component';

@Component({ standalone: true, template: '<input [class.drawn]="true" />' })
class PageComponent {}

describe('AppComponent focus', () => {
  it('moves to a new page once it is drawn, and stays put when only the query changes', async () => {
    TestBed.overrideComponent(AppComponent, {
      remove: {
        imports: [NavbarComponent, FooterComponent, ClickBurstComponent],
      },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'a', title: 'A', component: PageComponent },
          { path: 'b', title: 'B', component: PageComponent },
        ]),
      ],
    });
    const title = TestBed.inject(Title);
    const page = TestBed.createComponent(AppComponent);
    page.autoDetectChanges();
    const router = TestBed.inject(Router);
    const focused = () => document.activeElement?.localName;

    if (document.activeElement instanceof HTMLElement)
      document.activeElement.blur();
    await router.navigateByUrl('/a');
    expect(focused()).toBe('body');

    const input: HTMLElement = page.nativeElement.querySelector('input');
    input.focus();
    await router.navigateByUrl('/a?search=fit');
    expect(focused()).toBe('input');

    let drawn: Element | null = null;
    page.nativeElement.querySelector('main').addEventListener('focus', () => {
      drawn = page.nativeElement.querySelector('.drawn');
    });
    await router.navigateByUrl('/b');
    expect(focused()).toBe('main');
    expect(drawn).not.toBeNull();
    expect(title.getTitle()).toBe('B');

    TestBed.inject(SeoService).clear();
    expect(title.getTitle()).toBe(DEFAULT_TITLE);
  });
});

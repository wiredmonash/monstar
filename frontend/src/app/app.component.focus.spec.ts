import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { ClickBurstComponent } from '@layout/click-burst/click-burst.component';
import { FooterComponent } from '@layout/footer/footer.component';
import { NavbarComponent } from '@layout/navbar/navbar.component';
import { AppComponent } from './app.component';

@Component({ standalone: true, template: '<input />' })
class PageComponent {}

describe('AppComponent focus', () => {
  it('moves to a new page, and stays put when only the query changes', async () => {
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
    const page = TestBed.createComponent(AppComponent);
    page.autoDetectChanges();
    const router = TestBed.inject(Router);
    const focused = () => document.activeElement?.localName;

    (document.activeElement as HTMLElement).blur(); // Left by another spec
    await router.navigateByUrl('/a');
    expect(focused()).toBe('body'); // The browser's own start of the page

    const input: HTMLElement = page.nativeElement.querySelector('input');
    input.focus();
    await router.navigateByUrl('/a?search=fit');
    expect(focused()).toBe('input');

    await router.navigateByUrl('/b');
    expect(focused()).toBe('main');
    expect(TestBed.inject(Title).getTitle()).toBe('B');
  });
});

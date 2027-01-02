import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { UserService } from '@features/users/user.service';
import { NavbarComponent } from './navbar.component';

@Component({ standalone: true, template: '' })
class PageComponent {}

describe('NavbarComponent', () => {
  const setUp = () =>
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: PageComponent }]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
  const draw = () => {
    const fixture = TestBed.createComponent(NavbarComponent);
    fixture.autoDetectChanges();
    const bar: HTMLElement = fixture.nativeElement.querySelector('.navbar');
    return {
      fixture,
      bar,
      current: () => bar.querySelector('[aria-current]')?.textContent,
      isHome: () => bar.classList.contains('home'),
    };
  };

  it('marks the page you are on, and counts a unit as Units', async () => {
    setUp();
    const { fixture, current, isHome } = draw();
    const visit = async (url: string) => {
      await TestBed.inject(Router).navigateByUrl(url);
      await fixture.whenStable();
      return [current(), isHome()];
    };

    expect(await visit('/list?search=fit')).toEqual(['Units', false]);
    expect(await visit('/unit/FIT2004')).toEqual(['Units', false]);
    expect(await visit('/map/FIT2004')).toEqual(['Units', false]);
    expect(await visit('/new-units')).toEqual(['Units', false]);
    expect(await visit('/electives?campus=Clayton')).toEqual([
      'Electives',
      false,
    ]);
    expect(await visit('/grades')).toEqual(['Grades', false]);
    expect(await visit('/jobs')).toEqual(['Jobs & teams', false]);
    expect(await visit('/free-time/group')).toEqual(['Free time', false]);
    expect(await visit('/about')).toEqual([undefined, false]);
    expect(await visit('/?from=instagram')).toEqual([undefined, true]);
  });

  it('marks the page in the rail too, also one the bar has no link to', async () => {
    setUp();
    const { fixture } = draw();
    const rail: HTMLElement =
      fixture.nativeElement.querySelector('.rail-links');
    const visit = async (url: string) => {
      await TestBed.inject(Router).navigateByUrl(url);
      await fixture.whenStable();
      return rail.querySelector('[aria-current]')?.textContent?.trim();
    };

    expect(await visit('/unit/FIT2004')).toBe('Units');
    expect(await visit('/about')).toBe('Contributions');
    expect(await visit('/?from=instagram')).toBe('Home');
    expect(await visit('/user/anika')).toBeUndefined();
  });

  for (const [url, page, home] of [
    ['/unit/FIT2004', 'Units', false],
    ['', undefined, true],
    ['?from=instagram', undefined, true],
  ] as const)
    it(`is right before the first page has loaded, at "${url}"`, () => {
      setUp();
      spyOn(TestBed.inject(Location), 'path').and.returnValue(url);
      const { current, isHome } = draw();
      expect([current(), isHome()]).toEqual([page, home]);
    });

  it('offers a sign-in to guests, and the bell and profile to students', () => {
    setUp();
    TestBed.inject(UserService).clearSession();
    const { fixture, bar } = draw();
    const links = () =>
      Array.from(bar.querySelectorAll('.end a')).map((a) =>
        a.getAttribute('href')
      );
    expect(links()).toEqual(['/auth']);
    expect(bar.querySelector('.bell')).toBeNull();

    const http = TestBed.inject(HttpTestingController);
    TestBed.inject(UserService).validateSession().subscribe();
    http
      .expectOne((req) => req.url.endsWith('/users/validate'))
      .flush({ message: 'ok', data: { _id: 'u1', username: 'anika' } });
    fixture.detectChanges();
    expect(links()).toEqual(['/user/anika']);
    expect(bar.querySelector('.bell')).not.toBeNull();
  });

  it('offers nothing until it knows who is signed in', () => {
    setUp();
    TestBed.inject(UserService).checkSession();
    const { fixture, bar } = draw();
    const offers = () => bar.querySelector('.end')?.textContent;
    expect(offers()).toBe('');

    TestBed.inject(HttpTestingController)
      .expectOne((req) => req.url.endsWith('/users/validate'))
      .flush({ message: 'Not authenticated', data: null });
    fixture.detectChanges();
    expect(offers()).toBe('Sign in');
  });

  it('keeps "Clear all" in reach when clearing notifications fails', () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    TestBed.inject(UserService).validateSession().subscribe();
    http
      .expectOne((req) => req.url.endsWith('/users/validate'))
      .flush({ message: 'Authenticated', data: { _id: 'u1' } });

    const fixture = TestBed.createComponent(NavbarComponent);
    const page: HTMLElement = fixture.nativeElement;
    const find = (selector: string) => {
      const found = page.querySelector<HTMLElement>(selector);
      if (!found) throw new Error(`No ${selector}`);
      return found;
    };
    const loadOne = () => {
      http
        .expectOne((req) => req.url.endsWith('/notifications/user/u1'))
        .flush([
          {
            _id: 'n1',
            data: {
              message: 'anika liked your review on FIT2004',
              user: { username: 'anika', profileImg: 'data:,' },
            },
          },
        ]);
      fixture.detectChanges();
    };
    fixture.detectChanges();
    loadOne();
    find('.bell').click();
    fixture.detectChanges();
    find('.clear').click();
    http
      .expectOne((req) => req.method !== 'GET')
      .flush(null, { status: 500, statusText: 'Server Error' });
    loadOne();

    const toast = find('.p-toast-message-error').getBoundingClientRect();
    const clear = find('.clear').getBoundingClientRect();
    expect(toast.top).toBeGreaterThan(clear.bottom);
  });
});

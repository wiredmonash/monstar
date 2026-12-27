import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { NavigationError, Router } from '@angular/router';
import { navigationErrorHandler } from './navigation-error.handler';

describe('navigationErrorHandler', () => {
  const fail = (message: string, navigated = true) => {
    const assign = jasmine.createSpy('assign');
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { navigated } },
        { provide: DOCUMENT, useValue: { location: { assign } } },
      ],
    });
    TestBed.runInInjectionContext(() =>
      navigationErrorHandler(
        new NavigationError(1, '/unit/fit1045', new TypeError(message))
      )
    );
    return assign;
  };

  [
    'Failed to fetch dynamically imported module: https://x/chunk-A.js',
    'error loading dynamically imported module: https://x/chunk-A.js',
    'Importing a module script failed.',
  ].forEach((message) =>
    it(`loads the page from the server on "${message}"`, () => {
      expect(fail(message)).toHaveBeenCalledOnceWith('/unit/fit1045');
    })
  );

  it('does not reload a fresh page that fails, which would loop', () => {
    expect(
      fail('Failed to fetch dynamically imported module: x', false)
    ).not.toHaveBeenCalled();
  });

  it('leaves other navigation errors alone', () => {
    expect(
      fail("Cannot read properties of undefined (reading 'x')")
    ).not.toHaveBeenCalled();
  });
});

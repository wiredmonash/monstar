import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { NotFoundComponent } from '@features/info/not-found/not-found.component';
import { ReviewService } from '@features/reviews/review.service';
import { UserService } from '@features/users/user.service';
import { DEFAULT_TITLE } from '@shared/constants';
import { Observable, Subject, throwError } from 'rxjs';
import { GetUnitService } from '../get-unit.service';
import { UnitOverviewComponent } from './unit-overview.component';

describe('UnitOverviewComponent when the unit does not load', () => {
  const fail = (status: number) =>
    throwError(() => new HttpErrorResponse({ status }));

  let harness: RouterTestingHarness;

  const open = async (unit: Observable<never>) => {
    TestBed.configureTestingModule({
      imports: [NoopAnimationsModule],
      providers: [
        provideRouter([
          { path: 'unit/:unitcode', component: UnitOverviewComponent },
          { path: 'list', children: [] },
          { path: '**', component: NotFoundComponent },
        ]),
        {
          provide: GetUnitService,
          useValue: {
            getByUnitcode: () => unit,
          },
        },
        { provide: ReviewService, useValue: {} },
        { provide: UserService, useValue: {} },
      ],
    });
    harness = await RouterTestingHarness.create('/unit/xxx9999');
    await harness.fixture.whenStable();
    harness.detectChanges();
    return harness.fixture.nativeElement as HTMLElement;
  };

  it('shows the 404 page for an unknown code and keeps the address', async () => {
    const page = await open(fail(404));

    expect(page.textContent).toContain('404 Not Found');
    expect(TestBed.inject(Location).path()).toBe('/unit/xxx9999');
  });

  it('stays on the next page when the 404 arrives after leaving', async () => {
    const unit = new Subject<never>();
    await open(unit);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/list');

    const navigate = spyOn(router, 'navigate');
    unit.error(new HttpErrorResponse({ status: 404 }));
    expect(navigate).not.toHaveBeenCalled();
  });

  it('keeps the title a page arrived with, but not that of the page before', async () => {
    document.title = 'XXX9999 reviews';
    await open(new Subject<never>());
    expect(document.title).toBe('XXX9999 reviews');

    const router = TestBed.inject(Router);
    await router.navigateByUrl('/list');
    document.title = 'Profile | MonSTAR';
    await harness.navigateByUrl('/unit/xxx9999');
    expect(document.title).toBe(DEFAULT_TITLE);
  });

  it('replaces the skeletons with a message for any other failure', async () => {
    const page = await open(fail(500));

    expect(page.querySelector('p-skeleton')).toBeNull();
    expect(page.textContent).toContain('This unit could not be loaded');
  });
});

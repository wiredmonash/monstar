import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { NotFoundComponent } from '@features/info/not-found/not-found.component';
import { ReviewService } from '@features/reviews/review.service';
import { UserService } from '@features/users/user.service';
import { throwError } from 'rxjs';
import { GetUnitService } from '../get-unit.service';
import { UnitOverviewComponent } from './unit-overview.component';

describe('UnitOverviewComponent when the unit does not load', () => {
  const open = async (status: number) => {
    TestBed.configureTestingModule({
      imports: [NoopAnimationsModule],
      providers: [
        provideRouter([
          { path: 'unit/:unitcode', component: UnitOverviewComponent },
          { path: '**', component: NotFoundComponent },
        ]),
        {
          provide: GetUnitService,
          useValue: {
            getByUnitcode: () =>
              throwError(() => new HttpErrorResponse({ status })),
          },
        },
        { provide: ReviewService, useValue: {} },
        { provide: UserService, useValue: {} },
      ],
    });
    const harness = await RouterTestingHarness.create('/unit/xxx9999');
    await harness.fixture.whenStable();
    harness.detectChanges();
    return harness.fixture.nativeElement as HTMLElement;
  };

  it('shows the 404 page for an unknown code and keeps the address', async () => {
    const page = await open(404);

    expect(page.textContent).toContain('404 Not Found');
    expect(TestBed.inject(Location).path()).toBe('/unit/xxx9999');
  });

  it('replaces the skeletons with a message for any other failure', async () => {
    const page = await open(500);

    expect(page.querySelector('p-skeleton')).toBeNull();
    expect(page.textContent).toContain('This unit could not be loaded');
  });
});

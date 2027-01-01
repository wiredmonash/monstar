import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { UserService } from '@features/users/user.service';
import { BehaviorSubject } from 'rxjs';
import { unitNeeds } from '../engine/grade-record';
import { RecordTask } from '../engine/grade-record.types';
import { GradeStairsComponent } from './grade-stairs.component';

describe('GradeStairsComponent', () => {
  const currentUser$ = new BehaviorSubject<object | null>(null);
  let report: IntersectionObserverCallback;

  function render() {
    const fixture = TestBed.createComponent(GradeStairsComponent);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    return { fixture, page };
  }

  beforeEach(() => {
    currentUser$.next(null);
    spyOn(window, 'IntersectionObserver').and.callFake(function (
      callback: IntersectionObserverCallback
    ) {
      report = callback;
      return { observe: () => {}, disconnect: () => {} };
    } as never);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: UserService, useValue: { currentUser$ } },
      ],
    });
  });

  it('shows what the calculator works out for its example', () => {
    const task = (
      weight: number,
      outOf: number,
      mark: number | null
    ): RecordTask => ({
      id: weight,
      name: '',
      weight,
      outOf,
      marks: [mark],
      hurdle: null,
      guess: null,
    });
    const needs = unitNeeds([
      task(30, 100, 78),
      task(20, 20, 17),
      task(50, 100, null),
    ])!.rows.map(({ grade, need }) => {
      const mark =
        need.status === 'needed' ? `${need.average.ceil(1)}` : need.status;
      return [`${mark}% for ${grade === 'HD' ? 'an' : 'a'} ${grade}`, mark];
    });

    const steps = Array.from(render().page.querySelectorAll('li'), (step) => [
      step.textContent?.trim(),
      step.style.getPropertyValue('--need'),
    ]);

    expect(steps).toEqual(needs);
  });

  it('raises the steps the first time they come into view', () => {
    const { fixture, page } = render();
    const raised = (...inView: boolean[]) => {
      report(
        inView.map((isIntersecting) => ({ isIntersecting })) as never,
        null!
      );
      fixture.detectChanges();
      return !!page.querySelector('.in-view');
    };

    expect(raised(false)).toBeFalse();
    expect(raised(false, true)).toBeTrue();
    expect(raised(false)).toBeTrue();
  });

  it('leads to the calculator and mentions the sign-in only when signed out', () => {
    const { fixture, page } = render();
    expect(page.querySelector('a')?.getAttribute('href')).toBe('/grades');
    expect(page.textContent).toContain('Needs a Monash sign-in.');

    currentUser$.next({});
    fixture.detectChanges();
    expect(page.textContent).not.toContain('sign-in');
  });
});

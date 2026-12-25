import { TestBed } from '@angular/core/testing';
import { SponsorsComponent } from './sponsors.component';

describe('SponsorsComponent', () => {
  /** Whether the sponsors show after one call with these changes. */
  function shows(...inView: boolean[]) {
    let report!: IntersectionObserverCallback;
    spyOn(window, 'IntersectionObserver').and.callFake(function (
      callback: IntersectionObserverCallback
    ) {
      report = callback;
      return { observe: () => {}, disconnect: () => {} };
    } as never);
    const page = TestBed.createComponent(SponsorsComponent);
    page.detectChanges();
    report(
      inView.map((isIntersecting) => ({ isIntersecting })) as never,
      null!
    );
    page.detectChanges();
    return !!page.nativeElement.querySelector('.in-view');
  }

  it('stays hidden until it comes into view', () => {
    expect(shows(false)).toBeFalse();
  });

  it('shows if it came into view in a later change of the same call', () => {
    expect(shows(false, true)).toBeTrue();
  });

  it('shows if it has left the view again', () => {
    expect(shows(true, false)).toBeTrue();
  });
});

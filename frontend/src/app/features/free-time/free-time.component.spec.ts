import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FreeTimeComponent } from './free-time.component';
import { FreeTimeService } from './free-time.service';
import { testStore } from './test-store.helper';

describe('FreeTimeComponent', () => {
  function draw() {
    const store = testStore();
    TestBed.configureTestingModule({
      providers: [provideRouter([])],
    });
    TestBed.overrideComponent(FreeTimeComponent, {
      set: { providers: [{ provide: FreeTimeService, useValue: store }] },
    });
    const fixture = TestBed.createComponent(FreeTimeComponent);
    fixture.detectChanges();
    return { store, fixture };
  }

  it('looks for news when the student comes back to the tab or window', () => {
    const { store } = draw();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(store.wake).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('focus'));
    expect(store.wake).toHaveBeenCalledTimes(2);
  });

  it('says what went wrong, with a way to fix it', () => {
    const { store, fixture } = draw();
    const page: HTMLElement = fixture.nativeElement;
    const notice = () => {
      fixture.detectChanges();
      const notices = Array.from(page.querySelectorAll('.notices p'));
      expect(notices.length).toBeLessThan(2);
      return notices[0];
    };
    expect(notice()).toBeUndefined();

    for (const [problem, fixed, way] of [
      [
        () => store.save.status.set('unreached'),
        () => store.save.status.set('account'),
        store.save.retry,
      ],
      [
        () => store.save.status.set('waiting'),
        () => store.save.status.set('account'),
        store.save.retry,
      ],
      [
        () => store.groupsFailed.set(true),
        () => store.groupsFailed.set(false),
        store.load,
      ],
      [
        () => store.notShared.set(true),
        () => store.notShared.set(false),
        store.share,
      ],
      [
        () => store.linkProblem.set('unreached'),
        () => store.linkProblem.set(null),
        store.load,
      ],
    ] as const) {
      way.calls.reset();
      problem();
      notice().querySelector('button')?.click();
      expect(way).toHaveBeenCalledTimes(1);
      fixed();
    }

    store.linkProblem.set('dead');
    expect(notice().querySelector('a')?.getAttribute('href')).toBe(
      '/free-time/timetable'
    );
  });
});

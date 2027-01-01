import { TestBed } from '@angular/core/testing';
import { Timetable } from '../engine/free-time.types';
import { FreeTimeService } from '../free-time.service';
import { applied, testStore } from '../test-store.helper';
import { MyWeekComponent } from './my-week.component';

describe('MyWeekComponent', () => {
  function draw(timetable: Partial<Timetable>) {
    const store = testStore(timetable);
    TestBed.configureTestingModule({
      providers: [{ provide: FreeTimeService, useValue: store }],
    });
    const fixture = TestBed.createComponent(MyWeekComponent);
    fixture.autoDetectChanges();
    const page: HTMLElement = fixture.nativeElement;
    const button = (label: string) => {
      const found = page.querySelector<HTMLElement>(`[aria-label="${label}"]`);
      if (!found) throw new Error(`No ${label}`);
      return found;
    };
    const press = (label: string) => {
      button(label).click();
      fixture.detectChanges();
      return button(label).getAttribute('aria-pressed');
    };
    return { store, fixture, page, button, press };
  }

  it('adds and takes away a busy hour', () => {
    const { store, press } = draw({});
    expect(press('Busy on Monday at 8 am')).toBe('true');
    expect(press('Busy on Friday at 5 pm')).toBe('true');
    expect(store.timetable().hours).toEqual(['1-8', '5-17']);
    expect(press('Busy on Monday at 8 am')).toBe('false');
    expect(store.timetable().hours).toEqual(['5-17']);
  });

  it('skips a class and takes it back, without adding a busy hour', () => {
    const { store, press } = draw({ classes: [applied] });
    const label = 'Skip FIT2004 Applied, Tuesday 10 am to 12 pm';
    expect(press(label)).toBe('true');
    expect(store.week()[1].classes[0].skipped).toBeTrue();
    expect(press(label)).toBe('false');
    expect(store.timetable().skipped).toEqual([]);
    expect(store.timetable().hours).toEqual([]);
  });

  it('makes room for a class before 8 am or after 6 pm', () => {
    const { button } = draw({
      classes: [
        { ...applied, from: 450, to: 540 },
        { ...applied, type: 'Lecture', from: 1080, to: 1170 },
      ],
    });
    button('Busy on Tuesday at 7 am');
    button('Busy on Tuesday at 7 pm');
    const early = button('Skip FIT2004 Applied, Tuesday 7:30 to 9 am');
    const late = button('Skip FIT2004 Lecture, Tuesday 6 to 7:30 pm');
    expect(parseFloat(early.style.left)).toBeCloseTo((0.5 / 13) * 100);
    expect(parseFloat(late.style.left)).toBeCloseTo((11 / 13) * 100);
  });

  it('promises classes only while the link works', () => {
    const { store, fixture, page } = draw({ link: 'the link' });
    expect(page.textContent).toContain('once Monash adds them');
    store.linkProblem.set('old');
    fixture.detectChanges();
    expect(page.textContent).not.toContain('once Monash adds them');
  });

  it('is one tab stop per day, with arrow keys between the hours', () => {
    const { page, button } = draw({});
    expect(page.querySelectorAll('.hour[tabindex="0"]').length).toBe(5);
    const arrow = (key: string) =>
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key })
      );
    button('Busy on Monday at 8 am').focus();
    arrow('ArrowRight');
    expect(document.activeElement).toBe(button('Busy on Monday at 9 am'));
    arrow('ArrowLeft');
    arrow('ArrowLeft');
    expect(document.activeElement).toBe(button('Busy on Monday at 8 am'));
  });
});

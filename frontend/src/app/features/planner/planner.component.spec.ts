import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter, Router, RouterLink } from '@angular/router';
import { UserService } from '@features/users/user.service';
import { environment } from 'environments/environment';
import { ELECTIVE } from './engine/catalogue';
import { addUnit, emptyPlan } from './engine/edit';
import { encodePlan } from './engine/share';
import { SavedPlan } from './engine/share.types';
import { catalogueOf, place, rawUnit } from './engine/testing';
import { PlannerComponent } from './planner.component';

describe('PlannerComponent', () => {
  let fixture: ComponentFixture<PlannerComponent>;

  beforeEach(async () => {
    localStorage.clear();
    spyOn(window, 'fetch').and.returnValue(new Promise(() => undefined));
    TestBed.configureTestingModule({
      imports: [PlannerComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    TestBed.inject(UserService).validateSession().subscribe();
    http
      .expectOne(`${environment.apiV2Url}/users/validate`)
      .flush({ message: '', data: { _id: 'ann' } });
    fixture = TestBed.createComponent(PlannerComponent);
    http
      .expectOne(`${environment.apiV2Url}/users/ann/planning`)
      .flush({ version: 0, data: null });
    await fixture.whenStable();
    fixture.componentInstance.store.catalogue.set(
      catalogueOf(
        rawUnit('AAA1001', { rating: 4.4, reviews: 38 }),
        rawUnit('AAA1002', { permission: true }),
        rawUnit('AAA1003', {
          prerequisites: [{ need: 1, units: ['AAA9999'] }],
        }),
        rawUnit('AAA1004'),
        rawUnit('AAA2001', {
          prerequisites: [{ need: 1, units: ['AAA1001', 'AAA1004'] }],
        }),
        rawUnit('AAA2002', { written: true }),
        rawUnit('AAA2003', {
          prerequisites: [{ need: 1, units: ['AAA1001'], loosened: true }],
        })
      )
    );
  });

  afterEach(() => localStorage.clear());

  const page = () => fixture.nativeElement as HTMLElement;
  const textOf = (selector: string, from: Element = page()) =>
    Array.from(from.querySelectorAll(selector), (element) =>
      element.textContent!.replace(/\s+/g, ' ').trim()
    );
  const show = (plan: SavedPlan) => {
    fixture.componentInstance.store.update(() => plan);
    fixture.detectChanges();
  };
  const click = (selector: string) => {
    page().querySelector<HTMLElement>(selector)!.click();
    fixture.detectChanges();
  };

  /** What the page says about AAA1001 in 2027S1 with one more unit */
  const verdict = (code?: string, where?: string) => {
    let plan = addUnit(emptyPlan(2027), 'AAA1001', '2027S1');
    if (code) plan = addUnit(plan, code, where);
    show(plan);
    return {
      green: !!page().querySelector('.summary .ok'),
      text: textOf('.summary')[0],
    };
  };

  it('is green only when nothing is broken, unsure or unplaced', () => {
    expect(verdict().green).toBeTrue();
    expect(verdict('AAA2001', '2027S2').green).toBeTrue();
    expect(verdict('AAA2001', 'waiting').green).toBeFalse();

    const broken = verdict('AAA2001', '2027S1');
    expect(broken.green).toBeFalse();
    expect(broken.text).toContain('1 problem');

    // Needs permission, a prerequisite that has left the handbook, a rule that
    // is only text, and a rule that is stricter than the data
    for (const code of ['AAA1002', 'AAA1003', 'AAA2002', 'AAA2003']) {
      const unsure = verdict(code, '2027S2');
      expect(unsure.green).toBeFalse();
      expect(unsure.text).toContain('1 to check');
    }
  });

  it('says at the top which rules it does not check', () => {
    const { text } = verdict();
    expect(text).toContain('Fits the rules we have');
    expect(text).toContain('Not checked: course requirements');
    expect(textOf('footer')[0]).toContain('minimum WAM');
  });

  it('says where plans are saved', () => {
    fixture.detectChanges();
    expect(textOf('footer')[0]).toContain('Saved to your account');
    show(addUnit(emptyPlan(2027), 'AAA1001'));
    expect(textOf('footer')[0]).toContain('Saving');
    expect(textOf('app-save-status')[0]).toBe('');
  });

  it('asks to sign in again when the session has ended', () => {
    TestBed.inject(UserService).clearSession();
    fixture.detectChanges();
    expect(page().querySelector('.summary, .board')).toBeNull();
    expect(textOf('app-save-status :is(p, a)')).toEqual([
      'You are signed out.',
      'Sign in to see your plans',
    ]);
    const link = fixture.debugElement.query(By.css('app-save-status a'));
    expect(link.nativeElement.pathname).toBe('/auth');
    expect(link.injector.get(RouterLink).state).toEqual({
      returnTo: '/planner',
    });
  });

  it('says so when the session ended before the last edit was saved', () => {
    show(addUnit(emptyPlan(2027), 'AAA1001'));
    TestBed.inject(UserService).clearSession();
    fixture.detectChanges();
    expect(textOf('app-save-status :is(p, a)')).toEqual([
      'An account has plans in this browser that are not saved yet.',
      'Sign in to save them',
    ]);
  });

  it('opens a shared plan, also after the sign-in it had to wait for', () => {
    const plan = {
      ...addUnit(emptyPlan(2027), 'AAA1001'),
      campuses: ['City (Melbourne)', "King's College London"],
    };
    // The sign-in goes back to the address as the router writes it
    const router = TestBed.inject(Router);
    const url = router.serializeUrl(
      router.parseUrl(`/planner#${encodePlan(plan)}`)
    );
    const { pathname, search } = window.location;
    window.history.replaceState(null, '', url.slice(url.indexOf('#')));
    fixture.componentInstance.openLink();
    window.history.replaceState(null, '', pathname + search);

    const { store } = fixture.componentInstance;
    expect(store.active().name).toBe('Shared plan');
    expect(store.plan()).toEqual(plan);
  });

  it('says what the page is for until there are units', () => {
    fixture.detectChanges();
    expect(textOf('h1')).toEqual(['Course planner']);
    expect(textOf('.status')[0]).toContain("units you've passed");
    show({ ...emptyPlan(2027), waiting: ['AAA1001', 'AAA2001'] });
    expect(textOf('.status')[0]).toContain('2 units not planned yet.');
  });

  it('counts credit points against a total the student can change', () => {
    show({ ...emptyPlan(2027), done: ['AAA1001', 'AAA9999'] });
    expect(textOf('.credits')[0]).toMatch(/^12 of .* credit points$/);
    const total = page().querySelector<HTMLSelectElement>('.credits select')!;
    expect(total.value).toBe('144');
    total.value = '192';
    total.dispatchEvent(new Event('change'));
    expect(fixture.componentInstance.store.plan().total).toBe(192);
  });

  it('adds units straight to Passed, also old ones', () => {
    fixture.detectChanges();
    const { store } = fixture.componentInstance;
    fixture.componentInstance.addUnits(['AAA1001', 'AAA9999'], 'done');
    expect(store.plan().done).toEqual(['AAA1001', 'AAA9999']);
    // An old unit cannot be taken any more, only passed
    fixture.componentInstance.addUnits(['AAA1002', 'AAA8888'], 'waiting');
    const old = { code: 'AAA9999', place: 'done', index: 1 };
    expect(store.move(old, '2027S1')).toBeFalse();
    expect(store.fit('AAA9999', old, '2027S1')).toBe('error');
    expect(store.plan().waiting).toEqual(['AAA1002']);
    expect(store.plan().done).toContain('AAA8888');
  });

  it('labels the units that were added, and swaps them', () => {
    const placements = place({ '2027S1': 'AAA1001', '2027S2': 'AAA2001' });
    placements[0] = { ...placements[0], added: true } as never;
    show({ ...emptyPlan(2027), placements });
    expect(textOf('[data-code="AAA1001"]')[0]).toContain('Needed for AAA2001');
    expect(textOf('.choice h2')).toEqual([
      'AAA2001 needs one of two AAA units',
    ]);

    click('.choice button');
    expect(textOf('app-unit-panel .why')[0]).toBe(
      'Added because AAA2001 needs it'
    );
    click('app-unit-panel .swaps .pick');
    expect(
      fixture.componentInstance.store
        .plan()
        .placements.map(({ code, slot, added }) => [code, slot.key, !!added])
    ).toEqual([
      ['AAA1004', '2027S1', false],
      ['AAA2001', '2027S2', false],
    ]);
  });

  it('says when there may be a better plan than the one it found', () => {
    const found = (proven: boolean) => {
      const { auto } = fixture.componentInstance.store;
      auto.set({ status: 'found', units: 0, electives: 0, proven });
      fixture.detectChanges();
      return textOf('[aria-live] .status');
    };
    expect(found(true)).toEqual([]);
    expect(found(false)).toEqual([
      'This plan works, but there may be a better one.',
    ]);
  });

  it('fills a gap from the units that fit it', () => {
    show(emptyPlan(2027));
    expect(page().querySelectorAll('[data-place="2027S1"] .gap').length).toBe(
      4
    );
    click('[data-place="2027S1"] .gap');
    const picker = page().querySelector('app-slot-picker')!;
    expect(textOf('.code', picker)[0]).toContain('AAA1001');
    expect(textOf('.rating', picker)).toEqual(['Rated 4.4 out of 5,']);
    expect(textOf('.reviews', picker)).toEqual(['38 reviews']);
    expect(textOf('.code', picker).join()).not.toContain('AAA2001');

    click('app-slot-picker .pick');
    const { store } = fixture.componentInstance;
    expect(store.plan().placements[0].code).toBe('AAA1001');
    // It stays open for the next place
    fixture.componentInstance.pick(ELECTIVE);
    fixture.detectChanges();
    expect(page().querySelectorAll('[data-place="2027S1"] .gap').length).toBe(
      2
    );
  });

  it('names a prerequisite that has left the handbook', () => {
    show(addUnit(emptyPlan(2027), 'AAA1003', '2027S1'));
    expect(textOf('[data-code="AAA1003"]')[0]).toContain(
      'Needs AAA9999, no longer taught'
    );
    click('[data-code="AAA1003"]');
    expect(textOf('app-unit-panel')[0]).toContain('AAA9999: I passed it');
  });
});

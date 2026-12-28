import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { AutoSaveService } from '@features/auto-save/auto-save.service';
import { UserService } from '@features/users/user.service';
import { environment } from 'environments/environment';
import { MOST_PLANS, SavedPlans } from './planner-save.helper';
import { PlannerService } from './planner.service';

describe('PlannerService', () => {
  const data = signal<SavedPlans | null>(null);
  const ready = signal(true);
  let store: PlannerService;

  beforeEach(() => {
    data.set(null);
    ready.set(true);
    spyOn(window, 'fetch').and.returnValue(new Promise(() => undefined));
    const save = { data, ready, set: (plans: SavedPlans) => data.set(plans) };
    TestBed.configureTestingModule({
      providers: [
        PlannerService,
        { provide: AutoSaveService, useValue: { open: () => save } },
      ],
    });
    store = TestBed.inject(PlannerService);
    TestBed.flushEffects();
  });

  it('takes no edits until the plans are here', () => {
    ready.set(false);
    store.add('FIT1045');
    expect(data()).toBeNull();
    ready.set(true);
    store.add('FIT1045');
    expect(store.plan().waiting).toEqual(['FIT1045']);
    expect(data()!.plans[0].text).toContain('w=FIT1045');
  });

  it('undoes its own edits, but not over those of another tab or device', () => {
    store.add('FIT1045');
    store.add('FIT1047');
    TestBed.flushEffects();
    store.undo();
    expect(store.plan().waiting).toEqual(['FIT1045']);
    expect(store.canUndo()).toBeTrue();

    const text = 'v=1&y=2027-3&w=FIT1008';
    data.set({ active: 'b', plans: [{ id: 'b', name: 'Other', text }] });
    TestBed.flushEffects();
    expect(store.active().name).toBe('Other');
    expect(store.canUndo()).toBeFalse();
    store.undo();
    expect(store.plan().waiting).toEqual(['FIT1008']);
  });

  it('keeps the order in a semester after an edit', () => {
    store.add('FIT1045', '2027S1');
    store.add('FIT1047', '2027S2');
    store.add('MAT1830', '2027S1');
    const codes = () => store.plan().placements.map(({ code }) => code);
    expect(codes()).toEqual(['FIT1045', 'FIT1047', 'MAT1830']);
  });

  it('opens, copies and deletes plans, up to what the server takes', () => {
    store.add('FIT1045');
    const { id } = store.active();
    store.addPlan('My plan', store.plan());
    expect(store.active().name).toBe('My plan 2');
    store.open(id);
    expect(store.active().name).toBe('My plan');
    for (let i = 0; i < MOST_PLANS + 5; i++) store.addPlan('New plan');
    expect(store.plans().length).toBe(MOST_PLANS);
    expect(store.openShared('v=1&y=2027-3&w=FIT9999')).toBeFalse();
    while (store.plans().length > 1) store.deletePlan();
    store.deletePlan();
    expect(data()).toEqual({ active: null, plans: [] });
    expect(store.plans().length).toBe(1);
    expect(store.items()).toEqual([]);
  });

  it('never gives a new plan the id of a deleted one', () => {
    const ids = new Set<string | null>();
    for (let i = 1; i <= 3; i++) {
      // The page always shows a plan, which is saved with its first edit
      store.add('FIT1045');
      store.addPlan('New plan');
      data()!.plans.forEach(({ id }) => ids.add(id));
      expect(ids.size).toBe(2 * i);
      store.deletePlan();
      store.deletePlan();
    }
  });
});

describe('PlannerService with an account', () => {
  const [mine, theirs] = [crypto.randomUUID(), crypto.randomUUID()];
  const plan = (id: string, name: string, units = '') => ({
    id,
    name,
    text: `v=1&y=2027-4&l=24${units}`,
  });

  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('saves to it, next to what another device saved', fakeAsync(() => {
    spyOn(window, 'fetch').and.returnValue(new Promise(() => undefined));
    TestBed.configureTestingModule({
      providers: [
        PlannerService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const request = () =>
      http.expectOne(`${environment.apiV2Url}/users/ann/planning`);
    TestBed.inject(UserService).validateSession().subscribe();
    http
      .expectOne(`${environment.apiV2Url}/users/validate`)
      .flush({ message: '', data: { _id: 'ann' } });

    const store = TestBed.inject(PlannerService);
    TestBed.flushEffects();
    request().flush({
      version: 2,
      data: { active: mine, plans: [plan(mine, 'Honours')] },
    });
    tick();
    expect(store.active().name).toBe('Honours');

    store.add('FIT1045');
    tick(1000);
    const first = request();
    expect(first.request.method).toBe('PUT');
    const edited = plan(mine, 'Honours', '&w=FIT1045');
    expect(first.request.body).toEqual({
      version: 2,
      data: { active: mine, plans: [edited] },
    });
    first.flush(
      {
        version: 3,
        data: {
          active: theirs,
          plans: [plan(mine, 'Honours'), plan(theirs, 'New plan')],
        },
      },
      { status: 409, statusText: 'Conflict' }
    );
    tick(1000);
    const second = request();
    expect(second.request.body).toEqual({
      version: 3,
      data: { active: theirs, plans: [edited, plan(theirs, 'New plan')] },
    });
    second.flush({ version: 4 });
    tick();
    expect(store.save.status()).toBe('account');
    expect(store.plans().length).toBe(2);
  }));
});

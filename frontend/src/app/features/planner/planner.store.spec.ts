import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { UserService } from '@features/users/user.service';
import { environment } from 'environments/environment';
import { MOST_PLANS } from './planner.save';
import { PlannerStore } from './planner.store';

const KEY = 'monstar.planner';

describe('PlannerStore', () => {
  let http: HttpTestingController;

  /** The session check ends with this student, or nobody */
  const arrive = (userId: string | null) => {
    TestBed.inject(UserService).validateSession().subscribe();
    http
      .expectOne(`${environment.apiV2Url}/users/validate`)
      .flush({ message: '', data: userId && { _id: userId } });
  };
  const savesOf = (userId: string) =>
    http.expectOne(`${environment.apiV2Url}/users/${userId}/saves/plans`);
  const open = () => {
    const store = TestBed.inject(PlannerStore);
    TestBed.flushEffects();
    return store;
  };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    spyOn(window, 'fetch').and.returnValue(new Promise(() => undefined));
    TestBed.configureTestingModule({
      providers: [
        PlannerStore,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('takes no edits until it knows whose plans it has', () => {
    const store = open();
    store.add('FIT1045');
    expect(store.plan().waiting).toEqual([]);
    arrive(null);
    store.add('FIT1045');
    expect(store.plan().waiting).toEqual(['FIT1045']);
    expect(localStorage.getItem(KEY)).toContain('w=FIT1045');
  });

  it("saves a signed-in student's plans to the account only", fakeAsync(() => {
    arrive('ann');
    const store = open();
    savesOf('ann').flush({
      version: 2,
      data: {
        active: 3,
        plans: [{ id: 3, name: 'Honours', text: 'v=1&y=2027-4&l=24' }],
      },
    });
    tick();
    expect(store.active().name).toBe('Honours');
    store.add('FIT1045');
    tick(1000);
    const save = savesOf('ann');
    const { request } = save;
    expect(request.method).toBe('PUT');
    expect(request.body).toEqual({
      version: 2,
      data: {
        active: 3,
        plans: [
          { id: 3, name: 'Honours', text: 'v=1&y=2027-4&l=24&w=FIT1045' },
        ],
      },
    });
    save.flush({ version: 3 });
    tick();
    expect(store.save.status()).toBe('account');
    expect(localStorage.getItem(KEY)).toBeNull();
  }));

  it('undoes its own edits, but not over those of another tab', () => {
    arrive(null);
    const store = open();
    store.add('FIT1045');
    store.add('FIT1047');
    TestBed.flushEffects();
    store.undo();
    expect(store.plan().waiting).toEqual(['FIT1045']);
    expect(store.canUndo()).toBeTrue();

    localStorage.setItem(
      KEY,
      '{"active":0,"plans":[{"id":0,"name":"Tab","text":"v=1&y=2027-3&w=FIT1008"}]}'
    );
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
    TestBed.flushEffects();
    expect(store.active().name).toBe('Tab');
    expect(store.canUndo()).toBeFalse();
    store.undo();
    expect(store.plan().waiting).toEqual(['FIT1008']);
  });

  it('keeps the order in a semester after an edit', () => {
    arrive(null);
    const store = open();
    store.add('FIT1045', '2027S1');
    store.add('FIT1047', '2027S2');
    store.add('MAT1830', '2027S1');
    const codes = () => store.plan().placements.map(({ code }) => code);
    expect(codes()).toEqual(['FIT1045', 'FIT1047', 'MAT1830']);
  });

  it('opens, copies and deletes plans, up to what the server takes', () => {
    arrive(null);
    const store = open();
    store.add('FIT1045');
    store.addPlan('My plan', store.plan());
    expect(store.active().name).toBe('My plan 2');
    store.open(0);
    expect(store.active().name).toBe('My plan');
    for (let i = 0; i < MOST_PLANS + 5; i++) store.addPlan('New plan');
    expect(store.plans().length).toBe(MOST_PLANS);
    expect(store.openShared('v=1&y=2027-3&w=FIT9999')).toBeFalse();
    while (store.plans().length > 1) store.deletePlan();
    store.deletePlan();
    expect(store.plans().length).toBe(1);
    expect(store.items()).toEqual([]);
  });
});

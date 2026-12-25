import { TestBed } from '@angular/core/testing';
import { IUser } from '@features/users/user.schema';
import { ACCOUNT_KEY, UserService } from '@features/users/user.service';
import { BehaviorSubject } from 'rxjs';
import { EMPTY_RECORD } from './grade-record';
import { GradeStore } from './grade.store';

const KEY = 'gradeRecord';
const FIT2004 = {
  code: 'FIT2004',
  name: 'Algorithms',
  level: 2,
  creditPoints: 6,
};

const sessionAnswered$ = new BehaviorSubject(true);
let currentUser$ = new BehaviorSubject<IUser | null>(null);
/** What the user service does on a sign-in, or on a sign-out with null. */
function signIn(id: string | null) {
  try {
    localStorage.setItem(ACCOUNT_KEY, id ?? '');
  } catch {
    localStorage.removeItem(ACCOUNT_KEY);
  }
  currentUser$.next(id === null ? null : ({ _id: id } as IUser));
}

/** A store as a fresh page load would make it. */
function load(): GradeStore {
  TestBed.resetTestingModule();
  // The store of the page before must not hear about this one
  currentUser$ = new BehaviorSubject(currentUser$.value);
  TestBed.configureTestingModule({
    providers: [
      { provide: UserService, useValue: { currentUser$, sessionAnswered$ } },
    ],
  });
  return TestBed.inject(GradeStore);
}

describe('GradeStore', () => {
  beforeEach(() => {
    signIn(null);
    sessionAnswered$.next(true);
    localStorage.clear();
  });
  afterEach(() => localStorage.clear());

  it('survives a reload', () => {
    const store = load();
    store.addUnit(FIT2004);
    store.updateUnit({ ...store.record().units[0], mark: 83 });
    store.update({ targetWam: 80 });

    const again = load().record();
    expect(again).toEqual(store.record());
    expect(again.units[0].mark).toBe(83);
    expect(again.targetWam).toBe(80);
  });

  it('puts the newest unit first, with its own id', () => {
    const store = load();
    const first = store.addUnit(FIT2004);
    const second = store.addUnit(FIT2004);
    expect(second).not.toBe(first);
    expect(store.record().units.map((u) => u.id)).toEqual([second, first]);
  });

  it('undoes a removal and a clear, but not past the next edit', () => {
    const store = load();
    const id = store.addUnit(FIT2004);
    store.removeUnit(id);
    expect(store.record().units).toEqual([]);
    store.undo();
    expect(store.record().units.length).toBe(1);
    expect(store.canUndo()).toBeFalse();

    store.clear();
    expect(store.record()).toEqual(EMPTY_RECORD);
    store.addUnit(FIT2004);
    expect(store.canUndo()).toBeFalse();
  });

  it('starts empty on a record it cannot read, and keeps a copy of it', () => {
    localStorage.setItem(KEY, '{"version":9}');
    expect(load().record()).toEqual(EMPTY_RECORD);
    expect(localStorage.getItem('gradeRecord.unreadable')).toBe(
      '{"version":9}'
    );
  });

  it('keeps the rest of a record with a damaged number, and a copy of it', () => {
    const before = load();
    before.addUnit(FIT2004);
    before.addUnit(FIT2004);
    const saved = JSON.parse(localStorage.getItem(KEY)!);
    delete saved.units[0].creditPoints;
    const json = JSON.stringify(saved);
    localStorage.setItem(KEY, json);

    const store = load();
    expect(store.record().units.map((u) => u.creditPoints)).toEqual([null, 6]);
    expect(store.damaged()).toBeTrue();
    expect(localStorage.getItem('gradeRecord.unreadable')).toBe(json);
    // Another account's own record is fine
    localStorage.setItem(`${KEY}.a`, JSON.stringify(EMPTY_RECORD));
    signIn('a');
    expect(store.damaged()).toBeFalse();
    signIn(null);
    expect(store.damaged()).toBeTrue();
    store.updateUnit({ ...store.record().units[0], creditPoints: 12 });
    const again = load();
    expect(again.record().units.map((u) => u.creditPoints)).toEqual([12, 6]);
    expect(again.damaged()).toBeFalse();

    // What is blank stays blank after a removal, but not after a clear
    localStorage.setItem(KEY, json);
    const third = load();
    third.removeUnit(third.record().units[1].id);
    expect(third.damaged()).toBeTrue();
    third.clear();
    expect(third.damaged()).toBeFalse();
  });

  it('says so when the browser will not save', () => {
    const store = load();
    const setItem = spyOn(Storage.prototype, 'setItem').and.throwError('full');
    store.addUnit(FIT2004);
    expect(store.saved()).toBeFalse();
    expect(store.record().units.length).toBe(1);

    setItem.and.callThrough();
    store.update({ targetWam: 60 });
    expect(store.saved()).toBeTrue();
  });

  it('takes the record another tab saved', () => {
    const store = load();
    localStorage.setItem(
      KEY,
      JSON.stringify({ ...EMPTY_RECORD, targetWam: 91 })
    );
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
    expect(store.record().targetWam).toBe(91);
  });

  it('keeps the records of two accounts apart', () => {
    const store = load();
    signIn('a');
    store.addUnit(FIT2004);
    const ofA = store.record();
    store.clear();
    store.undo();

    signIn(null);
    expect(store.record()).toEqual(EMPTY_RECORD);
    signIn('b');
    expect(store.record()).toEqual(EMPTY_RECORD);
    expect(store.owned()).toBeFalse();
    expect(store.canUndo()).toBeFalse();
    store.update({ targetWam: 60 });

    signIn('a');
    expect(store.record()).toEqual(ofA);
    expect(store.owned()).toBeTrue();
    expect(load().record()).toEqual(ofA);
    signIn('b');
    expect(load().record()).toEqual({ ...EMPTY_RECORD, targetWam: 60 });
  });

  it('waits for the session check before it picks a record', () => {
    load().addUnit(FIT2004);
    const signedOut = localStorage.getItem(KEY);
    for (const id of ['a', null]) {
      sessionAnswered$.next(false);
      const store = load();
      window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
      expect(store.ready()).toBeFalse();
      expect(store.record()).toEqual(EMPTY_RECORD);

      signIn(id);
      expect(store.ready()).toBeFalse();
      sessionAnswered$.next(true);
      expect(store.ready()).toBeTrue();
      expect(store.signedIn()).toBe(id !== null);
      expect(store.record().units.length).toBe(1);
    }
    expect(localStorage.getItem(KEY)).toBe(signedOut);
  });

  it('gives a record made signed out to the first account that edits it', () => {
    const store = load();
    store.addUnit(FIT2004);
    signIn('a');
    expect(store.record().units.length).toBe(1);
    expect(store.owned()).toBeFalse();
    // Looking is not enough
    signIn('b');
    expect(store.record().units.length).toBe(1);

    store.update({ targetWam: 60 });
    expect(store.owned()).toBeTrue();
    signIn('a');
    expect(store.record()).toEqual(EMPTY_RECORD);
    signIn(null);
    expect(store.record()).toEqual(EMPTY_RECORD);
    signIn('b');
    expect(store.record().units.length).toBe(1);
  });

  it('shows an account its own record, even a cleared one, over a signed-out one', () => {
    const store = load();
    signIn('a');
    store.clear();
    signIn(null);
    store.addUnit(FIT2004);
    signIn('a');
    expect(store.record()).toEqual(EMPTY_RECORD);
    signIn(null);
    expect(store.record().units.length).toBe(1);
  });

  it('keeps the signed-out record when the browser will not save the new one', () => {
    const store = load();
    store.addUnit(FIT2004);
    signIn('a');
    const setItem = spyOn(Storage.prototype, 'setItem').and.throwError('full');
    store.update({ targetWam: 60 });
    expect(store.saved()).toBeFalse();
    expect(localStorage.getItem(KEY)).not.toBeNull();

    // The next save that works takes it over
    setItem.and.callThrough();
    store.update({ targetWam: 61 });
    expect(store.owned()).toBeTrue();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('keeps an account apart from what another tab saves for someone else', () => {
    const store = load();
    signIn('a');
    store.addUnit(FIT2004);
    const ofA = store.record();
    for (const key of [KEY, `${KEY}.b`]) {
      localStorage.setItem(key, JSON.stringify(EMPTY_RECORD));
      window.dispatchEvent(new StorageEvent('storage', { key }));
      expect(store.record()).toEqual(ofA);
    }
    // Loading again would have dropped an undo
    store.clear();
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
    expect(store.canUndo()).toBeTrue();
  });

  it('forgets a deleted account, and only that one', () => {
    const store = load();
    for (const id of ['a', 'b']) {
      signIn(id);
      store.addUnit(FIT2004);
    }
    signIn(null);
    store.addUnit(FIT2004);
    localStorage.setItem(`${KEY}.a.unreadable`, '{}');
    store.forget('a');
    expect(localStorage.getItem(`${KEY}.a`)).toBeNull();
    expect(localStorage.getItem(`${KEY}.a.unreadable`)).toBeNull();
    expect(localStorage.getItem(KEY)).not.toBeNull();
    signIn('b');
    expect(store.record().units.length).toBe(1);
  });

  it('drops the undo when the account changes', () => {
    const store = load();
    signIn('a');
    store.addUnit(FIT2004);
    store.clear();
    expect(store.canUndo()).toBeTrue();
    signIn('b');
    expect(store.canUndo()).toBeFalse();
  });

  it('follows a sign-out and a sign-in in another tab', () => {
    const store = load();
    signIn('a');
    store.addUnit(FIT2004);
    const ofA = store.record();
    const otherTab = (account: string) => {
      localStorage.setItem(ACCOUNT_KEY, account);
      window.dispatchEvent(new StorageEvent('storage', { key: ACCOUNT_KEY }));
    };
    for (const account of ['', 'b']) {
      otherTab(account);
      expect(store.record().units).toEqual([]);
      expect(store.signedIn()).toBeFalse();
      // Nothing entered here now lands in the first account
      store.update({ targetWam: 50 });
      expect(localStorage.getItem(`${KEY}.a`)).toBe(JSON.stringify(ofA));
      otherTab('a');
      expect(store.record()).toEqual(ofA);
    }
  });

  it('opens in a tab whose user has since been signed out elsewhere', () => {
    signIn('a');
    load().addUnit(FIT2004);
    for (const account of ['', 'b']) {
      localStorage.setItem(ACCOUNT_KEY, account);
      const store = load();
      expect(store.record()).toEqual(EMPTY_RECORD);
      expect(store.signedIn()).toBeFalse();
      expect(localStorage.getItem(ACCOUNT_KEY)).toBe(account);
    }
  });

  it('carries a record the browser would not save into the account', () => {
    const store = load();
    const setItem = spyOn(Storage.prototype, 'setItem').and.throwError('full');
    store.addUnit(FIT2004);
    signIn('a');
    expect(store.record().units.length).toBe(1);
    expect(store.saved()).toBeFalse();
    // But never out of it
    signIn(null);
    expect(store.record()).toEqual(EMPTY_RECORD);
    expect(store.saved()).toBeTrue();
    setItem.and.callThrough();
  });

  it('shows an account its own record over one the browser would not save', () => {
    const store = load();
    signIn('a');
    store.update({ targetWam: 91 });
    signIn(null);
    spyOn(Storage.prototype, 'setItem').and.throwError('full');
    store.addUnit(FIT2004);
    signIn('a');
    expect(store.record().targetWam).toBe(91);
    expect(store.record().units).toEqual([]);
  });

  it('takes what another tab saved for the same account, or a full clear', () => {
    const store = load();
    signIn('a');
    store.addUnit(FIT2004);
    const key = `${KEY}.a`;
    localStorage.setItem(
      key,
      JSON.stringify({ ...EMPTY_RECORD, targetWam: 91 })
    );
    window.dispatchEvent(new StorageEvent('storage', { key }));
    expect(store.record().targetWam).toBe(91);

    localStorage.clear();
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    expect(store.record()).toEqual(EMPTY_RECORD);
  });

  it('refreshes an offered record when another tab changes it', () => {
    const store = load();
    signIn('a');
    localStorage.setItem(
      KEY,
      JSON.stringify({ ...EMPTY_RECORD, targetWam: 91 })
    );
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
    expect(store.record().targetWam).toBe(91);
    expect(store.owned()).toBeFalse();
  });

  it('copies an unreadable account record under that account', () => {
    const store = load();
    store.addUnit(FIT2004);
    localStorage.setItem(`${KEY}.a`, '{"version":9}');
    signIn('a');
    // Not the signed-out record: this account has its own
    expect(store.record()).toEqual(EMPTY_RECORD);
    expect(store.owned()).toBeTrue();
    expect(localStorage.getItem(`${KEY}.a.unreadable`)).toBe('{"version":9}');
    expect(localStorage.getItem(`${KEY}.unreadable`)).toBeNull();
  });

  it('keeps the user id out of the record', () => {
    const store = load();
    signIn('64b000000000000000000001');
    store.addUnit(FIT2004);
    expect(JSON.stringify(store.record())).not.toContain('64b0000');
  });
});

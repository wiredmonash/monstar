import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { IUser } from '@features/users/user.schema';
import { ACCOUNT_KEY, UserService } from '@features/users/user.service';
import { environment } from 'environments/environment';
import { movedKey, SaveKind, unsentKey } from './save-kind';
import { StudentSaves } from './student-saves.service';

type Data = Record<string, number>;
const kind: SaveKind<Data> = {
  name: 'grades',
  browserKey: 'testMarks',
  empty: {},
  isEmpty: (data) => Object.keys(data).length === 0,
  read: (raw) => raw as Data,
  merge: (_base, mine, theirs) => ({
    data: { ...theirs, ...mine },
    clashes: [],
  }),
};

describe('StudentSaves', () => {
  let http: HttpTestingController;
  let users: UserService;
  let saves: StudentSaves;
  const url = (userId: string, name = 'grades') =>
    `${environment.apiV2Url}/users/${userId}/saves/${name}`;

  /** Ends the first session check. */
  const arriveAs = (id: string | null) => {
    users.validateSession().subscribe();
    http
      .expectOne(`${environment.apiV2Url}/users/validate`)
      .flush({ message: '', data: id && ({ _id: id } as IUser) });
  };
  const load = (userId: string, version = 0, data: Data | null = null) => {
    http.expectOne(url(userId)).flush({ version, data });
    tick();
  };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    users = TestBed.inject(UserService);
    saves = TestBed.inject(StudentSaves);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('waits until it is known who is signed in', () => {
    localStorage.setItem('testMarks', '{"FIT1":70}');
    const save = saves.open(kind);
    expect(save.status()).toBe('checking');
    expect(save.data()).toBeNull();
    arriveAs(null);
    expect(save.data()).toEqual({ FIT1: 70 });
  });

  it('gives every caller the same save', () => {
    expect(saves.open(kind)).toBe(saves.open(kind));
  });

  it("reads and saves at the student's own address", fakeAsync(() => {
    arriveAs('ann');
    const save = saves.open(kind);
    load('ann', 3, { FIT1: 70 });
    save.set({ FIT1: 75 });
    tick(1000);
    const request = http.expectOne(url('ann'));
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ version: 3, data: { FIT1: 75 } });
    request.flush({ version: 4 });
    tick();
    expect(save.status()).toBe('account');
  }));

  it('hides the marks when another tab signs out or switches account', fakeAsync(() => {
    arriveAs('ann');
    const save = saves.open(kind);
    load('ann', 1, { FIT1: 70 });
    for (const account of ['', 'bob']) {
      localStorage.setItem(ACCOUNT_KEY, account);
      window.dispatchEvent(new StorageEvent('storage', { key: ACCOUNT_KEY }));
      expect(save.data()).withContext(account).toBeNull();
    }
  }));

  it('drops the way back of an account that is gone, opened or not', () => {
    for (const name of ['grades', 'plans'] as const)
      for (const id of ['ann', 'bob'])
        sessionStorage.setItem(movedKey(name, id), '{}');
    arriveAs('bob');
    expect(Object.keys(sessionStorage).sort()).toEqual([
      movedKey('grades', 'bob'),
      movedKey('plans', 'bob'),
    ]);
    localStorage.setItem(ACCOUNT_KEY, '');
    window.dispatchEvent(new StorageEvent('storage', { key: ACCOUNT_KEY }));
    expect(sessionStorage.length).toBe(0);
  });

  describe('before sign-out', () => {
    const unsent = (name: 'grades' | 'plans') =>
      localStorage.setItem(
        unsentKey(name, 'ann'),
        JSON.stringify({ base: { version: 2, data: {} }, data: { FIT1: 70 } })
      );
    /** The answer of `flush`, once `answer` has dealt with the requests. */
    const flushed = (answer: () => void) => {
      let sent: boolean | undefined;
      saves.flush().then((value) => (sent = value));
      answer();
      tick();
      return sent;
    };

    it('has nothing to send for a saved account', fakeAsync(() => {
      arriveAs('ann');
      expect(flushed(() => undefined)).toBeTrue();
    }));

    it('sends the edits of pages that are not open', fakeAsync(() => {
      arriveAs('ann');
      unsent('plans');
      const sent = flushed(() => {
        const request = http.expectOne(url('ann', 'plans'));
        expect(request.request.body).toEqual({
          version: 2,
          data: { FIT1: 70 },
        });
        request.flush({ version: 3 });
      });
      expect(sent).toBeTrue();
      expect(localStorage.getItem(unsentKey('plans', 'ann'))).toBeNull();
    }));

    it('knows a save that had arrived after all from a newer one', fakeAsync(() => {
      arriveAs('ann');
      const answer = (data: Data) => () =>
        http
          .expectOne(url('ann', 'plans'))
          .flush({ version: 3, data }, { status: 409, statusText: 'Conflict' });
      unsent('plans');
      expect(flushed(answer({ FIT1: 1 }))).toBeFalse();
      expect(localStorage.getItem(unsentKey('plans', 'ann'))).not.toBeNull();
      expect(flushed(answer({ FIT1: 70 }))).toBeTrue();
      expect(localStorage.getItem(unsentKey('plans', 'ann'))).toBeNull();
    }));

    it('says when something could not be sent, and forgets it if told to', fakeAsync(() => {
      arriveAs('ann');
      unsent('grades');
      const sent = flushed(() =>
        http.expectOne(url('ann')).error(new ProgressEvent('error'))
      );
      expect(sent).toBeFalse();
      saves.forget('ann');
      expect(localStorage.getItem(unsentKey('grades', 'ann'))).toBeNull();
    }));
  });
});

import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { ACCOUNT_KEY, UserService } from '@features/users/user.service';
import { environment } from 'environments/environment';
import { unsentKey } from './auto-save';
import { AutoSaveService } from './auto-save.service';
import { SaveKind } from './auto-save.types';

type Data = Record<string, number>;
const kind: SaveKind<Data> = {
  name: 'grades',
  read: (raw) =>
    Object.fromEntries(
      Object.entries(raw ?? {}).map(([code, mark]) => [code, Number(mark)])
    ),
  merge: (_base, mine, theirs) => ({
    data: { ...theirs, ...mine },
    clashes: [],
  }),
};

describe('AutoSaveService', () => {
  let http: HttpTestingController;
  let users: UserService;
  let saves: AutoSaveService;
  const url = (userId: string, name = 'grades') =>
    `${environment.apiV2Url}/users/${userId}/${name}`;

  const arriveAs = (id: string | null) => {
    users.validateSession().subscribe();
    http
      .expectOne(`${environment.apiV2Url}/users/validate`)
      .flush({ message: '', data: id && { _id: id } });
  };
  const load = (userId: string, version = 0, data: Data | null = null) => {
    http.expectOne(url(userId)).flush({ version, data });
    tick();
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    users = TestBed.inject(UserService);
    saves = TestBed.inject(AutoSaveService);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('waits until it is known who is signed in', () => {
    const save = saves.open(kind);
    expect(save.status()).toBe('checking');
    arriveAs(null);
    expect(save.status()).toBe('signedOut');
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

  it('shows the marks again once the student signs back in', fakeAsync(() => {
    arriveAs('ann');
    const save = saves.open(kind);
    load('ann', 1, { FIT1: 70 });
    localStorage.setItem(ACCOUNT_KEY, '');
    window.dispatchEvent(new StorageEvent('storage', { key: ACCOUNT_KEY }));
    expect(save.status()).toBe('signedOut');

    users.googleAuthenticate('token').subscribe();
    http
      .expectOne(`${environment.apiV2Url}/users/google/authenticate`)
      .flush({ message: '', data: { _id: 'ann' } });
    load('ann', 1, { FIT1: 70 });
    expect(save.data()).toEqual({ FIT1: 70 });
    expect(localStorage.getItem(ACCOUNT_KEY)).toBe('ann');
  }));

  describe('before sign-out', () => {
    const unsent = (name: 'grades' | 'planning') =>
      localStorage.setItem(
        unsentKey(name, 'ann'),
        JSON.stringify({ base: { version: 2, data: {} }, data: { FIT1: 70 } })
      );
    const flushed = (answer: () => void) => {
      let sent: boolean | undefined;
      void saves.flush().then((value) => (sent = value));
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
      unsent('planning');
      const sent = flushed(() => {
        const request = http.expectOne(url('ann', 'planning'));
        expect(request.request.body).toEqual({
          version: 2,
          data: { FIT1: 70 },
        });
        request.flush({ version: 3 });
      });
      expect(sent).toBeTrue();
      expect(localStorage.getItem(unsentKey('planning', 'ann'))).toBeNull();
    }));

    it('knows a save that had arrived after all from a newer one', fakeAsync(() => {
      arriveAs('ann');
      const answer = (data: Data) => () =>
        http
          .expectOne(url('ann', 'planning'))
          .flush({ version: 3, data }, { status: 409, statusText: 'Conflict' });
      unsent('planning');
      expect(flushed(answer({ FIT1: 1 }))).toBeFalse();
      expect(localStorage.getItem(unsentKey('planning', 'ann'))).not.toBeNull();
      expect(flushed(answer({ FIT1: 70 }))).toBeTrue();
      expect(localStorage.getItem(unsentKey('planning', 'ann'))).toBeNull();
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

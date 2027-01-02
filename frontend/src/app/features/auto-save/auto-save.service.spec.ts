import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { StudentKeyService } from '@features/users/student-key.service';
import { ACCOUNT_KEY, UserService } from '@features/users/user.service';
import { environment } from 'environments/environment';
import { firstValueFrom, Subject } from 'rxjs';
import { AutoSave, unsentKey } from './auto-save';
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

const EDIT = '111111111111';
const lock = (userId: string, save: unknown) =>
  `${userId}'s ${JSON.stringify(save)}`;
const locked = (userId: string, data: unknown, ...edits: string[]) =>
  lock(userId, { data, edits });

describe('AutoSaveService', () => {
  let http: HttpTestingController;
  let users: UserService;
  let saves: AutoSaveService;
  let studentKey: jasmine.SpyObj<StudentKeyService>;
  const url = (userId: string) =>
    `${environment.apiV2Url}/users/${userId}/grades`;

  const arriveAs = (id: string | null) => {
    users.validateSession().subscribe();
    http
      .expectOne(`${environment.apiV2Url}/users/validate`)
      .flush({ message: '', data: id && { _id: id } });
  };
  const leave = (data: Data) =>
    localStorage.setItem(
      unsentKey('grades', 'ann'),
      JSON.stringify({
        base: { version: 2, data: {}, edits: ['phone'] },
        data,
        edits: [EDIT, 'phone'],
        unanswered: null,
      })
    );
  const leftover = () => localStorage.getItem(unsentKey('grades', 'ann'));
  const load = (userId: string, version = 0, data: Data | null = null) => {
    http
      .expectOne(url(userId))
      .flush({ version, data: data && locked(userId, data) });
    tick();
  };
  const otherTab = (account: string) => {
    localStorage.setItem(ACCOUNT_KEY, account);
    const event = { key: ACCOUNT_KEY, newValue: account };
    window.dispatchEvent(new StorageEvent('storage', event));
  };

  beforeEach(() => {
    localStorage.clear();
    spyOn(crypto, 'randomUUID').and.returnValue(`1-1-1-1-${EDIT}`);
    studentKey = jasmine.createSpyObj('StudentKeyService', {
      signedIn: Promise.resolve(),
      forget: Promise.resolve(),
      encrypt: undefined,
      decrypt: undefined,
    });
    studentKey.encrypt.and.callFake(async (userId, save) => lock(userId, save));
    studentKey.decrypt.and.callFake(async (userId, text) =>
      JSON.parse(text.replace(`${userId}'s `, ''))
    );
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: StudentKeyService, useValue: studentKey },
      ],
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

  it("reads and saves encrypted marks at the student's own address", fakeAsync(() => {
    arriveAs('ann');
    const save = saves.open(kind);
    load('ann', 3, { FIT1: 70 });
    expect(save.data()).toEqual({ FIT1: 70 });
    save.set({ FIT1: 75 });
    tick(1000);
    const request = http.expectOne(url('ann'));
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({
      version: 3,
      data: locked('ann', { FIT1: 75 }, EDIT),
    });
    request.flush({ version: 4 });
    tick();
    expect(save.status()).toBe('account');
  }));

  it('opens marks that were saved without their edits', fakeAsync(() => {
    arriveAs('ann');
    const save = saves.open(kind);
    http
      .expectOne(url('ann'))
      .flush({ version: 3, data: lock('ann', { FIT1: 70 }) });
    tick();
    expect(save.data()).toEqual({ FIT1: 70 });
  }));

  it('takes no edits, and saves nothing, when it cannot open the marks', fakeAsync(() => {
    studentKey.decrypt.and.rejectWith(new Error('No key'));
    arriveAs('ann');
    const save = saves.open(kind);
    load('ann', 3, { FIT1: 70 });
    expect(save.status()).toBe('unreached');
    save.set({ FIT1: 75 });
    expect(save.data()).toBeNull();
    saves.forget('ann');
  }));

  it('merges what another device saved in the meantime', fakeAsync(() => {
    arriveAs('ann');
    const save = saves.open(kind);
    load('ann', 1, { FIT1: 70 });
    save.set({ FIT1: 70, FIT2: 80 });
    tick(1000);
    http
      .expectOne(url('ann'))
      .flush(
        { version: 2, data: locked('ann', { FIT1: 70, FIT3: 90 }, 'phone') },
        { status: 409, statusText: 'Conflict' }
      );
    tick();
    const request = http.expectOne(url('ann'));
    expect(request.request.body).toEqual({
      version: 2,
      data: locked('ann', { FIT1: 70, FIT3: 90, FIT2: 80 }, EDIT, 'phone'),
    });
    request.flush({ version: 3 });
    tick();
  }));

  it('hides the marks when another tab signs out or switches account', fakeAsync(() => {
    arriveAs('ann');
    const save = saves.open(kind);
    load('ann', 1, { FIT1: 70 });
    for (const account of ['', 'bob']) {
      otherTab(account);
      expect(save.data()).withContext(account).toBeNull();
    }
  }));

  it('hides the marks until the server says whose they are', fakeAsync(() => {
    const answer = () =>
      http
        .expectOne(`${environment.apiV2Url}/users/validate`)
        .flush({ message: '', data: { _id: 'ann' } });
    const sleepWhileSignedOut = () => {
      localStorage.setItem(ACCOUNT_KEY, '');
      document.dispatchEvent(new Event('visibilitychange'));
    };
    users.checkSession();
    answer();
    const save = saves.open(kind);
    load('ann', 1, { FIT1: 70 });
    for (const hearOfIt of [() => otherTab(''), sleepWhileSignedOut]) {
      hearOfIt();
      expect(save.data()).toBeNull();
      answer();
      load('ann', 1, { FIT1: 70 });
      expect(save.data()).toEqual({ FIT1: 70 });
    }
  }));

  it('shows the marks again once the student signs back in', fakeAsync(() => {
    arriveAs('ann');
    const save = saves.open(kind);
    load('ann', 1, { FIT1: 70 });
    otherTab('');
    expect(save.status()).toBe('signedOut');

    users.googleAuthenticate('token').subscribe();
    http
      .expectOne(`${environment.apiV2Url}/users/google/authenticate`)
      .flush({ message: '', data: { _id: 'ann' } });
    tick();
    load('ann', 1, { FIT1: 70 });
    expect(save.data()).toEqual({ FIT1: 70 });
    expect(localStorage.getItem(ACCOUNT_KEY)).toBe('ann');
  }));

  describe('when the server could not say who is signed in', () => {
    const check = `${environment.apiV2Url}/users/validate`;
    const answer = () => http.expectOne(check);
    const fail = () =>
      answer().flush(null, { status: 500, statusText: 'Server error' });

    beforeEach(() => {
      localStorage.setItem(ACCOUNT_KEY, 'ann');
      users.validateSession().subscribe({ error: () => undefined });
      fail();
    });

    it('asks again by itself, then shows the marks', fakeAsync(() => {
      const save = saves.open(kind);
      fail();
      tick();
      expect(save.status()).toBe('unreached');
      tick(5000);
      answer().flush({ message: '', data: { _id: 'ann' } });
      tick();
      load('ann', 3, { FIT1: 70 });
      expect(save.data()).toEqual({ FIT1: 70 });
      expect(users.getId()).toBe('ann');
    }));

    it('is not put off by two checks at once', fakeAsync(() => {
      const save = saves.open(kind);
      save.retry();
      http
        .match(check)
        .forEach((each) => each.flush({ message: '', data: { _id: 'ann' } }));
      tick();
      expect(save.status()).toBe('checking');
      http
        .match(url('ann'))
        .forEach((each) => each.flush({ version: 0, data: null }));
      tick();
      expect(save.status()).toBe('account');
    }));

    it('keeps what was not saved yet, and saves it later', fakeAsync(() => {
      leave({ FIT1: 70 });
      const save = saves.open(kind);
      fail();
      tick();
      expect(save.status()).toBe('waiting');
      save.set({ ...save.data(), FIT2: 80 });
      tick(1000);
      answer().flush({ message: '', data: { _id: 'ann' } });
      tick();
      const request = http.expectOne(url('ann'));
      expect(request.request.body.data).toBe(
        locked('ann', { FIT1: 70, FIT2: 80 }, EDIT, 'phone')
      );
      request.flush({ version: 3 });
      tick();
      expect(save.status()).toBe('account');
      expect(leftover()).toBeNull();
    }));

    it('keeps showing them when the student comes back and it still fails', fakeAsync(() => {
      users.checkSession();
      fail();
      leave({ FIT1: 70 });
      const save = saves.open(kind);
      fail();
      tick();
      document.dispatchEvent(new Event('visibilitychange'));
      tick();
      const checks = http.match(check);
      expect(checks.length).toBe(2);
      checks.forEach((each) => each.error(new ProgressEvent('error')));
      tick();
      expect(save.data()).toEqual({ FIT1: 70 });
      saves.forget('ann');
    }));

    it('loads them at once when the student signs in again', fakeAsync(() => {
      const save = saves.open(kind);
      fail();
      tick();
      expect(save.status()).toBe('unreached');
      users.googleAuthenticate('token').subscribe();
      http
        .expectOne(`${environment.apiV2Url}/users/google/authenticate`)
        .flush({ message: '', data: { _id: 'ann' } });
      tick();
      load('ann', 3, { FIT1: 70 });
      expect(save.data()).toEqual({ FIT1: 70 });
    }));

    it('hides them once it hears that nobody is signed in', fakeAsync(() => {
      leave({ FIT1: 70 });
      const save = saves.open(kind);
      fail();
      tick(5000);
      answer().flush({ message: '', data: null });
      tick();
      expect(save.status()).toBe('signedOut');
      expect(save.data()).toBeNull();
      expect(leftover()).not.toBeNull();
    }));

    it('hides them when another tab signs out', fakeAsync(() => {
      leave({ FIT1: 70 });
      const save = saves.open(kind);
      fail();
      tick();
      otherTab('');
      expect(save.status()).toBe('signedOut');
      expect(save.data()).toBeNull();
      answer().flush({ message: '', data: null });
    }));
  });

  describe('when the account was deleted on another device', () => {
    const refuse = (address = url('ann'), message = 'User not found') =>
      http
        .expectOne(address)
        .flush({ message }, { status: 404, statusText: 'Not Found' });
    const openMarks = () => {
      arriveAs('ann');
      const save = saves.open(kind);
      load('ann', 1, { FIT1: 70 });
      return save;
    };
    const comeBack = () =>
      document.dispatchEvent(new Event('visibilitychange'));
    const expectNothingLeft = ({ status, data }: AutoSave<Data>) => {
      expect(status()).toBe('deleted');
      expect(data()).toBeNull();
      expect(leftover()).toBeNull();
      expect(studentKey.forget).toHaveBeenCalledOnceWith('ann');
      expect(users.getId()).toBeUndefined();
    };

    it('leaves no marks here once it cannot save them', fakeAsync(() => {
      const save = openMarks();
      save.set({ FIT1: 75 });
      tick(1000);
      refuse();
      tick();
      expectNothingLeft(save);
      expect(localStorage.getItem(ACCOUNT_KEY)).toBe('');
      comeBack();
      tick(60_000);
      expect(save.status()).toBe('deleted');
    }));

    it('leaves none once it looks for news', fakeAsync(() => {
      const save = openMarks();
      tick(31_000);
      comeBack();
      refuse();
      tick();
      expectNothingLeft(save);
    }));

    it('leaves none when it hears of it at the next visit', fakeAsync(() => {
      const validate = `${environment.apiV2Url}/users/validate`;
      localStorage.setItem(ACCOUNT_KEY, 'ann');
      leave({ FIT1: 70 });
      users.validateSession().subscribe({ error: () => undefined });
      refuse(validate);
      const save = saves.open(kind);
      refuse(validate);
      tick();
      expectNothingLeft(save);
    }));

    it('leaves none before sign-out either', fakeAsync(() => {
      arriveAs('ann');
      leave({ FIT1: 70 });
      void saves.flush();
      tick();
      refuse();
      tick();
      expect(leftover()).toBeNull();
      expect(users.getId()).toBeUndefined();
    }));

    it('does not mistake another missing page for that', fakeAsync(() => {
      const save = openMarks();
      save.set({ FIT1: 75 });
      tick(1000);
      refuse(url('ann'), 'Not found');
      tick();
      expect(save.status()).toBe('waiting');
      expect(save.data()).toEqual({ FIT1: 75 });
      expect(leftover()).not.toBeNull();
      expect(studentKey.forget).not.toHaveBeenCalled();
      saves.forget('ann');
    }));

    it('does not sign out who signed in since', fakeAsync(() => {
      arriveAs('ann');
      saves.open(kind);
      arriveAs('bob');
      refuse();
      load('bob');
      expect(users.getId()).toBe('bob');
      expect(studentKey.forget).not.toHaveBeenCalled();
    }));
  });

  describe('before sign-out', () => {
    const flushed = (answer: () => void) => {
      let sent: boolean | undefined;
      void saves.flush().then((value) => (sent = value));
      tick();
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
      leave({ FIT1: 70 });
      const sent = flushed(() => {
        const request = http.expectOne(url('ann'));
        expect(request.request.body).toEqual({
          version: 2,
          data: locked('ann', { FIT1: 70 }, EDIT, 'phone'),
        });
        request.flush({ version: 3 });
      });
      expect(sent).toBeTrue();
      expect(leftover()).toBeNull();
    }));

    it('knows a save that had arrived after all from a newer one', fakeAsync(() => {
      arriveAs('ann');
      const answer =
        (...edits: string[]) =>
        () =>
          http
            .expectOne(url('ann'))
            .flush(
              { version: 3, data: locked('ann', { FIT1: 70 }, ...edits) },
              { status: 409, statusText: 'Conflict' }
            );
      leave({ FIT1: 70 });
      expect(flushed(answer('phone'))).toBeFalse();
      expect(leftover()).not.toBeNull();
      expect(flushed(answer(EDIT, 'phone'))).toBeTrue();
      expect(leftover()).toBeNull();
    }));

    it('says when something could not be sent, and forgets it if told to', fakeAsync(() => {
      arriveAs('ann');
      leave({ FIT1: 70 });
      const sent = flushed(() =>
        http.expectOne(url('ann')).error(new ProgressEvent('error'))
      );
      expect(sent).toBeFalse();
      saves.forget('ann');
      expect(leftover()).toBeNull();
      expect(studentKey.forget).toHaveBeenCalledOnceWith('ann');
    }));

    it('has forgotten the student only once the key is gone', fakeAsync(() => {
      const keyGone = new Subject<void>();
      studentKey.forget.and.returnValue(firstValueFrom(keyGone));
      const forgotten = jasmine.createSpy();
      void saves.forget('ann').then(forgotten);
      tick();
      expect(forgotten).not.toHaveBeenCalled();
      keyGone.next();
      tick();
      expect(forgotten).toHaveBeenCalled();
    }));

    it('does not call an edit sent while another tab may have ended the session', fakeAsync(() => {
      arriveAs('ann');
      saves.open(kind);
      load('ann', 2, {});
      leave({ FIT1: 70 });
      otherTab('');
      expect(flushed(() => undefined)).toBeFalse();
      expect(leftover()).not.toBeNull();
    }));
  });
});

import { HttpErrorResponse } from '@angular/common/http';
import { mergeLists } from './merge';
import { Known, movedKey, SaveKind, unsentKey } from './save-kind';
import { SaveApi, StudentSave } from './student-save';

/** Marks by unit code, which is all these tests need of a record. */
type Marks = Record<string, number>;

const KEY = 'testMarks';
const kind: SaveKind<Marks> = {
  name: 'grades',
  browserKey: KEY,
  empty: {},
  isEmpty: (data) => Object.keys(data).length === 0,
  read: (raw) => {
    const marks = raw as Marks;
    if (Object.values(marks).some((mark) => typeof mark !== 'number'))
      throw new Error('Not marks');
    return marks;
  },
  merge: (base, mine, theirs, prefer) => {
    const list = (marks: Marks | null) => Object.entries(marks ?? {});
    const { items, clashes } = mergeLists({
      base: list(base),
      mine: list(mine),
      theirs: list(theirs),
      keyOf: ([code]) => code,
      prefer,
    });
    return { data: Object.fromEntries(items), clashes };
  },
};

/** The backend, as the save sees it. */
class Server implements SaveApi {
  readonly saves = new Map<string, Known>();
  online = true;
  /** Saves, but the answer never gets back. */
  losesAnswers = false;
  refuses = 0;
  puts = 0;

  of(userId = 'ann'): Known {
    return this.saves.get(userId) ?? { version: 0, data: null };
  }

  /** What another device of the student does. */
  saveElsewhere(data: Marks, userId = 'ann') {
    this.saves.set(userId, { version: this.of(userId).version + 1, data });
  }

  async get(userId: string) {
    if (!this.online) throw new HttpErrorResponse({ status: 0 });
    return this.of(userId);
  }

  async put(userId: string, _: string, { version, data }: Known) {
    this.puts++;
    const fail = (status: number, error?: unknown) => {
      throw new HttpErrorResponse({ status, error });
    };
    if (!this.online) fail(0);
    if (this.refuses) fail(this.refuses);
    const now = this.of(userId);
    if (now.version !== version) fail(409, now);
    this.saves.set(userId, { version: version + 1, data });
    if (this.losesAnswers) fail(504);
    return { version: version + 1, data: null };
  }
}

const answers = async () => {
  for (let i = 0; i < 50; i++) await Promise.resolve();
};

const browser = (): Marks | null =>
  JSON.parse(localStorage.getItem(KEY) ?? 'null');

/** Everything the browser holds that is not the signed-out copy. */
const leftovers = () =>
  [localStorage, sessionStorage]
    .flatMap((storage) => Object.keys(storage))
    .filter((key) => key !== KEY);

describe('StudentSave', () => {
  let server: Server;
  let save: StudentSave<Marks>;

  const wait = async (ms = 0) => {
    jasmine.clock().tick(ms);
    await answers();
    jasmine.clock().tick(0);
    await answers();
  };
  const signIn = async (userId = 'ann', on = save) => {
    on.switchTo(userId);
    await wait();
  };
  /** A tab, or the browser on another day. */
  const open = async (userId: string | null = 'ann') => {
    const tab = new StudentSave(kind, server);
    tab.switchTo(userId);
    await wait();
    return tab;
  };
  /** Does something in one tab, and tells the other what it stored. */
  const inTab = async (act: () => unknown, other: StudentSave<Marks>) => {
    const before = { ...localStorage };
    await act();
    const after = { ...localStorage };
    for (const key of Object.keys({ ...before, ...after })) {
      const [oldValue, newValue] = [before[key] ?? null, after[key] ?? null];
      if (oldValue !== newValue)
        other.followTab(
          new StorageEvent('storage', { key, oldValue, newValue })
        );
    }
    await answers();
  };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    jasmine
      .clock()
      .install()
      .mockDate(new Date(2027, 0, 1));
    server = new Server();
    save = new StudentSave(kind, server);
  });

  afterEach(() => {
    jasmine.clock().uninstall();
    localStorage.clear();
    sessionStorage.clear();
  });

  describe('signed out', () => {
    it('saves in this browser and sends nothing', async () => {
      save.switchTo(null);
      expect(save.data()).toBeNull();
      save.set({ FIT1: 70 });
      await wait(60_000);
      expect(save.status()).toBe('browser');
      expect(server.puts).toBe(0);
      expect((await open(null)).data()).toEqual({ FIT1: 70 });
    });

    it('says when the browser will not save', () => {
      save.switchTo(null);
      spyOn(Storage.prototype, 'setItem').and.throwError('full');
      save.set({ FIT1: 70 });
      expect(save.status()).toBe('blocked');
      expect(save.data()).toEqual({ FIT1: 70 });
    });

    it('keeps a copy of what it cannot read', () => {
      for (const text of ['{"FIT1":"x"}', '{oops']) {
        localStorage.setItem(KEY, text);
        const tab = new StudentSave(kind, server);
        tab.switchTo(null);
        expect(tab.damaged()).toBeTrue();
        expect(tab.data()).toBeNull();
        expect(localStorage.getItem(`${KEY}.unreadable`)).toBe(text);
      }
    });

    it('follows another tab', async () => {
      save.switchTo(null);
      const other = await open(null);
      await inTab(() => other.set({ FIT1: 70 }), save);
      expect(save.data()).toEqual({ FIT1: 70 });
    });
  });

  describe('signed in', () => {
    it('takes no edits until it knows what the account has', async () => {
      server.saveElsewhere({ FIT1: 70 });
      save.set({ FIT2: 1 });
      save.switchTo('ann');
      expect(save.status()).toBe('checking');
      save.set({ FIT2: 1 });
      await wait();
      expect(save.status()).toBe('account');
      expect(save.data()).toEqual({ FIT1: 70 });
    });

    it('saves once after a burst of edits, and leaves nothing here', async () => {
      await signIn();
      save.set({ FIT1: 7 });
      save.set({ FIT1: 70 });
      expect(save.status()).toBe('saving');
      await wait(1000);
      expect(save.status()).toBe('account');
      expect(server.puts).toBe(1);
      expect(server.of().data).toEqual({ FIT1: 70 });
      expect(leftovers()).toEqual([]);
    });

    it('keeps a failed save and tries again by itself', async () => {
      await signIn();
      server.online = false;
      save.set({ FIT1: 70 });
      await wait(1000);
      expect(save.status()).toBe('waiting');
      expect(save.data()).toEqual({ FIT1: 70 });
      server.online = true;
      await wait(5000);
      expect(save.status()).toBe('account');
      expect(server.of().data).toEqual({ FIT1: 70 });
    });

    it('sends an unsaved edit the next time, even if first offline', async () => {
      await signIn();
      server.online = false;
      save.set({ FIT1: 70 });
      await wait(1000);
      const later = await open();
      expect(later.status()).toBe('waiting');
      expect(later.data()).toEqual({ FIT1: 70 });
      server.online = true;
      later.wake();
      await wait();
      expect(later.status()).toBe('account');
      expect(server.of().data).toEqual({ FIT1: 70 });
      expect(leftovers()).toEqual([]);
    });

    it('says when it cannot load, and does not start empty', async () => {
      server.saveElsewhere({ FIT1: 70 });
      server.online = false;
      await signIn();
      expect(save.status()).toBe('unreached');
      save.set({ FIT2: 1 });
      expect(save.data()).toBeNull();
      server.online = true;
      save.retry();
      await wait();
      expect(save.data()).toEqual({ FIT1: 70 });
    });

    it('does not save over data it cannot read', async () => {
      server.saves.set('ann', { version: 4, data: { FIT1: 'new format' } });
      await signIn();
      expect(save.status()).toBe('unreached');
      save.set({ FIT1: 1 });
      await wait(60_000);
      expect(server.of().version).toBe(4);
    });

    it('stops trying when the server refuses the data', async () => {
      await signIn();
      server.refuses = 413;
      save.set({ FIT1: 70 });
      await wait(1000);
      expect(save.status()).toBe('refused');
      await wait(300_000);
      expect(server.puts).toBe(1);
      server.refuses = 0;
      save.set({ FIT1: 71 });
      await wait(1000);
      expect(save.status()).toBe('account');
    });
  });

  describe('with another device', () => {
    beforeEach(async () => {
      server.saveElsewhere({ FIT1: 70, FIT2: 60 });
      await signIn();
    });

    it('merges edits to different units', async () => {
      server.saveElsewhere({ FIT1: 70, FIT2: 65 });
      save.set({ FIT1: 75, FIT2: 60 });
      await wait(1000);
      expect(save.status()).toBe('account');
      expect(server.of().data).toEqual({ FIT1: 75, FIT2: 65 });
      expect(save.data()).toEqual({ FIT1: 75, FIT2: 65 });
    });

    for (const [side, mark] of [
      ['mine', 75],
      ['theirs', 80],
    ] as const) {
      it(`asks about the same unit, and keeps ${side}`, async () => {
        server.saveElsewhere({ FIT1: 80, FIT2: 65 });
        save.set({ FIT1: 75, FIT2: 60 });
        await wait(1000);
        expect(save.status()).toBe('clash');
        expect(save.clashes()).toEqual(['FIT1']);
        expect(server.of().data).toEqual({ FIT1: 80, FIT2: 65 });

        // A reload must ask again, not lose the question
        expect((await open()).clashes()).toEqual(['FIT1']);

        save.settle(side);
        await wait();
        expect(save.status()).toBe('account');
        expect(server.of().data).toEqual({ FIT1: mark, FIT2: 65 });
      });
    }

    it('is not confused by its own save when the answer got lost', async () => {
      server.losesAnswers = true;
      save.set({ FIT1: 75, FIT2: 60 });
      await wait(1000);
      expect(save.status()).toBe('waiting');
      server.losesAnswers = false;
      save.set({ FIT1: 77, FIT2: 60 });
      await wait(1000);
      expect(save.status()).toBe('account');
      expect(server.of().data).toEqual({ FIT1: 77, FIT2: 60 });
    });

    it('looks for news when the student comes back', async () => {
      server.saveElsewhere({ FIT1: 99 });
      save.wake();
      await wait();
      expect(save.data()).toEqual({ FIT1: 70, FIT2: 60 });
      jasmine.clock().tick(31_000);
      save.wake();
      await wait();
      expect(save.data()).toEqual({ FIT1: 99 });
    });
  });

  describe('with another tab', () => {
    let other: StudentSave<Marks>;

    beforeEach(async () => {
      await signIn();
      other = await open();
    });

    const lookAgain = async (...tabs: StudentSave<Marks>[]) => {
      jasmine.clock().tick(31_000);
      tabs.forEach((tab) => tab.wake());
      await answers();
    };

    it('shows its edits at once, and does not clash with them', async () => {
      await inTab(() => other.set({ FIT1: 70 }), save);
      expect(save.data()).toEqual({ FIT1: 70 });
      await inTab(() => save.set({ FIT1: 75 }), other);
      expect(other.data()).toEqual({ FIT1: 75 });
      await wait(10_000);
      expect([save.status(), other.status()]).toEqual(['account', 'account']);
      expect(server.of().data).toEqual({ FIT1: 75 });
      expect(leftovers()).toEqual([]);
    });

    it('merges its edit with a newer save that it does not know of', async () => {
      server.saveElsewhere({ FIT1: 70, FIT2: 60 });
      await lookAgain(save, other);
      // The phone saves, and only this tab looks again
      server.saveElsewhere({ FIT1: 70, FIT2: 65 });
      await lookAgain(save);
      await inTab(() => other.set({ FIT1: 75, FIT2: 60 }), save);
      await wait(10_000);
      expect(server.of().data).toEqual({ FIT1: 75, FIT2: 65 });
    });

    it('asks when that newer save changed the same unit', async () => {
      server.saveElsewhere({ FIT1: 80 });
      await lookAgain(save);
      await inTab(() => other.set({ FIT1: 75 }), save);
      expect(save.status()).toBe('clash');
      await wait(10_000);
      expect(server.of().data).toEqual({ FIT1: 80 });
    });

    it('does not take a later save for one of its own', async () => {
      server.saveElsewhere({ FIT1: 70 });
      await lookAgain(save, other);
      await inTab(() => other.set({ FIT1: 75 }), save);
      await inTab(async () => {
        await other.flush();
      }, save);
      await answers();
      // The phone goes back to 70, which these tabs have both shown
      server.saveElsewhere({ FIT1: 70 });
      save.set({ FIT1: 75, FIT2: 60 });
      await wait(1000);
      expect(server.of().data).toEqual({ FIT1: 70, FIT2: 60 });
    });

    it('sends its edits if it was closed too soon', async () => {
      await inTab(() => other.set({ FIT1: 70 }), save);
      other.forget('nobody');
      other.switchTo(null);
      await wait(5000);
      expect(server.of().data).toEqual({ FIT1: 70 });
      expect(save.status()).toBe('account');
    });

    it('goes on from what the other tab saved', async () => {
      await inTab(async () => {
        other.set({ FIT1: 70 });
        await answers();
      }, save);
      await inTab(() => other.flush(), save);
      expect(save.status()).toBe('account');
      save.set({ FIT1: 70, FIT2: 50 });
      await wait(1000);
      expect(save.status()).toBe('account');
      expect(server.of()).toEqual({
        version: 2,
        data: { FIT1: 70, FIT2: 50 },
      });
    });
  });

  describe('at sign-in', () => {
    const signedOutWith = (data: Marks) => {
      save.switchTo(null);
      save.set(data);
    };

    it('moves this browser to an empty account', async () => {
      signedOutWith({ FIT1: 70 });
      await signIn();
      expect(save.data()).toEqual({ FIT1: 70 });
      expect(save.moved()).toBeTrue();
      expect(server.of().data).toEqual({ FIT1: 70 });
      expect(browser()).toBeNull();
    });

    it('adds this browser to what the account has', async () => {
      server.saveElsewhere({ FIT2: 60 });
      signedOutWith({ FIT1: 70 });
      await signIn();
      expect(server.of().data).toEqual({ FIT1: 70, FIT2: 60 });
      expect(browser()).toBeNull();
    });

    it('moves nothing when there is nothing new', async () => {
      server.saveElsewhere({ FIT1: 70 });
      signedOutWith({ FIT1: 70 });
      await signIn();
      expect(save.moved()).toBeFalse();
      expect(server.puts).toBe(0);
      expect(browser()).toBeNull();
    });

    it('never changes a unit the account has without asking', async () => {
      server.saveElsewhere({ FIT1: 80, FIT2: 60 });
      signedOutWith({ FIT1: 70, FIT3: 50 });
      await signIn();
      expect(save.status()).toBe('clash');
      expect(save.clashes()).toEqual(['FIT1']);
      expect(save.data()).toEqual({ FIT1: 80, FIT2: 60 });
      expect(server.puts).toBe(0);
      expect(browser()).toEqual({ FIT1: 70, FIT3: 50 });

      save.settle('theirs');
      await wait();
      expect(server.of().data).toEqual({ FIT1: 80, FIT2: 60, FIT3: 50 });
      expect(browser()).toBeNull();
    });

    it('keeps what the browser would not save', async () => {
      save.switchTo(null);
      const full = spyOn(Storage.prototype, 'setItem').and.throwError('full');
      save.set({ FIT1: 70 });
      await signIn();
      expect(server.of().data).toEqual({ FIT1: 70 });
      full.and.callThrough();
    });

    it('keeps this browser until the account has it', async () => {
      signedOutWith({ FIT1: 70 });
      server.online = false;
      await signIn();
      expect(browser()).toEqual({ FIT1: 70 });
      server.online = true;
      save.retry();
      await wait();
      expect(server.of().data).toEqual({ FIT1: 70 });
      expect(browser()).toBeNull();
    });

    it('keeps this browser if there is no room for a second copy', async () => {
      signedOutWith({ FIT1: 70 });
      spyOn(Storage.prototype, 'setItem').and.throwError('full');
      server.refuses = 503;
      await signIn();
      expect(save.status()).toBe('waiting');
      expect(browser()).toEqual({ FIT1: 70 });
      server.refuses = 0;
      save.retry();
      await wait();
      expect(server.of().data).toEqual({ FIT1: 70 });
      expect(browser()).toBeNull();
    });

    it('moves later if the account was out of reach at first', async () => {
      await signIn();
      server.online = false;
      save.set({ FIT1: 70 });
      save.switchTo(null);
      save.set({ FIT2: 60 });
      await signIn();
      expect(save.status()).toBe('waiting');
      server.online = true;
      save.retry();
      await wait();
      expect(server.of().data).toEqual({ FIT1: 70, FIT2: 60 });
      expect(browser()).toBeNull();
    });
  });

  describe('on a shared computer', () => {
    /** Somebody left marks here, and Ann signs in. */
    const arrive = async (left: Marks, own?: Marks) => {
      if (own) server.saveElsewhere(own);
      save.switchTo(null);
      save.set(left);
      await signIn();
    };

    it('gives back what was not hers', async () => {
      await arrive({ FIT1: 40, FIT2: 60 }, { FIT2: 60, FIT3: 80 });
      expect(server.of().data).toEqual({ FIT1: 40, FIT2: 60, FIT3: 80 });
      save.undoMove();
      await wait();
      expect(save.moved()).toBeFalse();
      expect(server.of().data).toEqual({ FIT2: 60, FIT3: 80 });
      expect(browser()).toEqual({ FIT1: 40, FIT2: 60 });

      // Nor does it move the next time, and its owner finds it as it was
      expect((await open()).data()).toEqual({ FIT2: 60, FIT3: 80 });
      expect((await open(null)).data()).toEqual({ FIT1: 40, FIT2: 60 });
    });

    it('gives it back to an account that had nothing', async () => {
      await arrive({ FIT1: 40 });
      save.undoMove();
      await wait();
      expect(server.of().data).toEqual({});
      expect(browser()).toEqual({ FIT1: 40 });
    });

    it('can still undo after a reload, without her later edits', async () => {
      await arrive({ FIT1: 40, FIT2: 45 }, { FIT3: 80 });
      save.set({ FIT1: 40, FIT2: 45, FIT3: 85, FIT4: 90 });
      await wait(1000);
      const later = await open();
      expect(later.moved()).toBeTrue();
      later.undoMove();
      await wait();
      expect(server.of().data).toEqual({ FIT3: 85, FIT4: 90 });
      expect(browser()).toEqual({ FIT1: 40, FIT2: 45 });
    });

    it('can undo instead of settling a clash', async () => {
      await arrive({ FIT1: 40 }, { FIT1: 80 });
      expect(save.status()).toBe('clash');
      expect(save.moved()).toBeTrue();
      save.undoMove();
      await wait();
      expect(save.status()).toBe('account');
      expect(server.puts).toBe(0);
      expect(save.data()).toEqual({ FIT1: 80 });
      expect(browser()).toEqual({ FIT1: 40 });
      expect((await open()).status()).toBe('account');
    });

    it('offers no undo while another device clashes, but does after', async () => {
      await arrive({ FIT1: 40 });
      server.saveElsewhere({ FIT1: 45 });
      save.set({ FIT1: 50 });
      await wait(1000);
      expect(save.status()).toBe('clash');
      expect(save.moved()).toBeFalse();
      save.settle('theirs');
      await wait();
      expect(save.moved()).toBeTrue();
    });

    it('takes nothing out if the browser cannot have it back', async () => {
      await arrive({ FIT1: 40 });
      spyOn(Storage.prototype, 'setItem').and.throwError('full');
      save.undoMove();
      await wait();
      expect(save.moved()).toBeTrue();
      expect(save.data()).toEqual({ FIT1: 40 });
    });

    it('still moves to the account of the next one to sign in', async () => {
      await arrive({ FIT1: 40 });
      save.undoMove();
      await wait();
      save.switchTo(null);
      expect(save.data()).toEqual({ FIT1: 40 });
      await signIn('bob');
      expect(server.of('bob').data).toEqual({ FIT1: 40 });
    });

    it('stops offering once she keeps it', async () => {
      await arrive({ FIT1: 40 });
      save.keepMove();
      expect((await open()).moved()).toBeFalse();
      expect(leftovers()).toEqual([]);
    });

    it('shows nothing of her after she signs out', async () => {
      await signIn();
      save.set({ FIT1: 70 });
      expect(await save.flush()).toBeTrue();
      save.switchTo(null);
      expect(save.data()).toBeNull();
      expect(leftovers()).toEqual([]);
      await signIn('bob');
      expect(save.data()).toBeNull();
      expect(server.of('bob').data).toBeNull();
    });

    it('takes the way back away at sign-out, as it holds her marks', async () => {
      await arrive({ FIT1: 40 }, { FIT3: 80 });
      expect(sessionStorage.getItem(movedKey('grades', 'ann'))).not.toBeNull();
      save.switchTo(null);
      expect(leftovers()).toEqual([]);
    });

    it('keeps unsent edits for her alone, and says they are there', async () => {
      await signIn();
      server.online = false;
      save.set({ FIT1: 70 });
      expect(await save.flush()).toBeFalse();
      // Her session ended by itself, so nobody asked her
      save.switchTo(null);
      expect(save.data()).toBeNull();
      expect(save.signInToSave()).toBeTrue();

      server.online = true;
      await signIn('bob');
      expect(save.data()).toBeNull();
      save.switchTo(null);
      await signIn();
      expect(server.of().data).toEqual({ FIT1: 70 });
      expect(server.of('bob').data).toBeNull();
    });

    it('forgets unsent edits when told to', async () => {
      await signIn();
      server.online = false;
      save.set({ FIT1: 70 });
      save.switchTo(null);
      save.forget('ann');
      expect(localStorage.getItem(unsentKey('grades', 'ann'))).toBeNull();
      expect(save.signInToSave()).toBeFalse();
    });

    it('ignores an answer for the account before', async () => {
      server.saveElsewhere({ FIT1: 70 });
      save.switchTo('ann');
      save.switchTo('bob');
      await wait();
      expect(save.data()).toBeNull();
      expect(save.status()).toBe('account');
    });
  });
});

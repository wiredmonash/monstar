import { HttpErrorResponse } from '@angular/common/http';
import { AutoSave, unsentKey } from './auto-save';
import { Known, SaveApi, SaveKind } from './auto-save.types';
import { mergeLists } from './merge.helper';

type Marks = Record<string, number>;

const kind: SaveKind<Marks> = {
  name: 'grades',
  read: (raw) =>
    Object.fromEntries(
      Object.entries(raw ?? {}).map(([code, mark]) => {
        if (typeof mark !== 'number') throw new Error('Not marks');
        return [code, mark];
      })
    ),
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

class Server implements SaveApi {
  readonly saves = new Map<string, Known>();
  online = true;
  losesAnswers = false;
  refuses = 0;
  puts = 0;

  of(userId = 'ann'): Known {
    return this.saves.get(userId) ?? { version: 0, data: null };
  }

  saveElsewhere(data: Marks, userId = 'ann') {
    const { version, edits = [] } = this.of(userId);
    this.saves.set(userId, {
      version: version + 1,
      data,
      edits: [`elsewhere ${version}`, ...edits],
    });
  }

  async get(userId: string) {
    if (!this.online) throw new HttpErrorResponse({ status: 0 });
    return this.of(userId);
  }

  async put(userId: string, _: string, { version, data, edits }: Known) {
    this.puts++;
    const fail = (status: number, error?: unknown) => {
      throw new HttpErrorResponse({ status, error });
    };
    if (!this.online) fail(0);
    if (this.refuses) fail(this.refuses);
    const now = this.of(userId);
    if (now.version !== version) fail(409, now);
    this.saves.set(userId, { version: version + 1, data, edits });
    if (this.losesAnswers) fail(504);
    return { version: version + 1, data: null };
  }
}

const answers = async () => {
  for (let i = 0; i < 50; i++) await Promise.resolve();
};

const leftovers = () => Object.keys(localStorage);

describe('AutoSave', () => {
  let server: Server;
  let save: AutoSave<Marks>;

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
  const open = async () => {
    const tab = new AutoSave(kind, server);
    await signIn('ann', tab);
    return tab;
  };
  const openSlowly = () => {
    const held: (() => void)[] = [];
    const hold = async <R>(answer: Promise<R>) => {
      const release = new Promise<void>((resolve) => held.push(resolve));
      await Promise.allSettled([answer, release]);
      return answer;
    };
    const slow = new AutoSave(kind, {
      get: (userId) => hold(server.get(userId)),
      put: (userId, name, edit) => hold(server.put(userId, name, edit)),
    });
    slow.switchTo('ann');
    const nextAnswer = async () => {
      held.shift()?.();
      await wait();
    };
    return { slow, nextAnswer };
  };
  const inTab = async (act: () => unknown, other: AutoSave<Marks>) => {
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
    jasmine
      .clock()
      .install()
      .mockDate(new Date(2027, 0, 1));
    server = new Server();
    save = new AutoSave(kind, server);
  });

  afterEach(() => {
    jasmine.clock().uninstall();
    localStorage.clear();
  });

  it('shows nothing and takes no edits while signed out', async () => {
    save.switchTo(null);
    save.set({ FIT1: 70 });
    await wait(60_000);
    expect(save.status()).toBe('signedOut');
    expect(save.data()).toBeNull();
    expect(leftovers()).toEqual([]);
    expect(server.puts).toBe(0);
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

    it('still saves when the browser stores nothing', async () => {
      spyOn(Storage.prototype, 'setItem').and.throwError('full');
      await signIn();
      save.set({ FIT1: 70 });
      await wait(1000);
      expect(save.status()).toBe('account');
      expect(server.of().data).toEqual({ FIT1: 70 });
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

  describe('flushed after a finished number', () => {
    it('sends the next number right after the save on its way', async () => {
      const { slow, nextAnswer } = openSlowly();
      await nextAnswer();
      slow.set({ FIT1: 72 });
      void slow.flush();
      await answers();
      expect(server.of().data).toEqual({ FIT1: 72 });
      slow.set({ FIT1: 72.5 });
      void slow.flush();
      await answers();
      expect(server.puts).toBe(1);
      await nextAnswer();
      expect(server.of().data).toEqual({ FIT1: 72.5 });
      await nextAnswer();
      expect(slow.status()).toBe('account');
      expect(server.puts).toBe(2);
    });

    it('sends the next number right after a save that failed', async () => {
      await signIn();
      server.losesAnswers = true;
      save.set({ FIT1: 60 });
      await save.flush();
      expect(save.status()).toBe('waiting');
      server.losesAnswers = false;
      save.set({ FIT1: 75 });
      expect(await save.flush()).toBeTrue();
      expect(server.of().data).toEqual({ FIT1: 75 });
    });

    it('does not send every letter that is typed after a number', async () => {
      const { slow, nextAnswer } = openSlowly();
      await nextAnswer();
      slow.set({ FIT1: 75 });
      void slow.flush();
      for (let letters = 1; letters <= 12; letters++) {
        await answers();
        slow.set({ FIT1: 75, FIT2: letters });
        await nextAnswer();
      }
      expect(server.puts).toBe(3);
      await wait(1000);
      expect(server.puts).toBe(4);
      expect(server.of().data).toEqual({ FIT1: 75, FIT2: 12 });
    });

    it('tries again soon, however many numbers failed', async () => {
      await signIn();
      server.online = false;
      for (const mark of [61, 72, 83, 94]) {
        save.set({ FIT1: mark });
        await save.flush();
      }
      expect(save.status()).toBe('waiting');
      server.online = true;
      await wait(5000);
      await wait(1000);
      expect(save.status()).toBe('account');
      expect(server.of().data).toEqual({ FIT1: 94 });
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

    describe('when the page closed before the answer came', () => {
      beforeEach(async () => {
        server.losesAnswers = true;
        save.set({ FIT1: 75, FIT2: 60, FIT3: 50 });
        await wait(1000);
        server.losesAnswers = false;
      });

      const comeBack = async () => {
        const later = await open();
        await wait(1000);
        expect(later.status()).toBe('account');
        expect(server.of().data).toEqual(later.data());
        return later.data();
      };

      it('does not ask about a mark that changed twice', async () => {
        save.set({ FIT1: 77, FIT2: 60, FIT3: 50 });
        expect(await comeBack()).toEqual({ FIT1: 77, FIT2: 60, FIT3: 50 });
      });

      it('leaves out a unit that was added and removed', async () => {
        save.set({ FIT1: 75, FIT2: 60 });
        expect(await comeBack()).toEqual({ FIT1: 75, FIT2: 60 });
      });

      it('takes what another device made of it since', async () => {
        server.saveElsewhere({ FIT1: 80, FIT2: 60 });
        expect(await comeBack()).toEqual({ FIT1: 80, FIT2: 60 });
      });

      it('still asks when both changed it since', async () => {
        save.set({ FIT1: 77, FIT2: 60, FIT3: 50 });
        server.saveElsewhere({ FIT1: 80, FIT2: 60, FIT3: 50 });
        expect((await open()).clashes()).toEqual(['FIT1']);
      });
    });

    it('undoes a save that arrives after its edit was taken back', async () => {
      const arrivals: (() => void)[] = [];
      const slow = new AutoSave(kind, {
        get: (userId) => server.get(userId),
        put: async (...save) => {
          await new Promise<void>((resolve) => arrivals.push(resolve));
          return server.put(...save);
        },
      });
      await signIn('ann', slow);
      slow.set({ FIT1: 75, FIT2: 60 });
      await wait(1000);
      slow.set({ FIT1: 70, FIT2: 60 });
      const later = await open();
      arrivals.forEach((arrive) => arrive());
      await wait(1000);
      expect(later.status()).toBe('account');
      expect(server.of().data).toEqual({ FIT1: 70, FIT2: 60 });
    });

    it('puts its marks back when the server was restored', async () => {
      const backup = server.of();
      save.set({ FIT1: 75, FIT2: 60 });
      await wait(1000);
      server.saves.set('ann', backup);
      save.set({ FIT1: 75, FIT2: 65 });
      await wait(1000);
      expect(save.status()).toBe('account');
      expect(server.of().data).toEqual({ FIT1: 75, FIT2: 65 });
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
    let other: AutoSave<Marks>;

    beforeEach(async () => {
      await signIn();
      other = await open();
    });

    const lookAgain = async (...tabs: AutoSave<Marks>[]) => {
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
      await wait(10_000);
      expect(save.status()).toBe('clash');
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
      expect(server.of().version).toBe(2);
      expect(server.of().data).toEqual({ FIT1: 70, FIT2: 50 });
    });

    it('does not ask again what was answered while it slept', async () => {
      server.saveElsewhere({ FIT1: 80 });
      await inTab(() => other.set({ FIT1: 75 }), save);
      await other.flush();
      expect(other.status()).toBe('clash');
      other.settle('theirs');
      await other.flush();
      save.wake();
      await wait();
      expect(save.status()).toBe('account');
      expect(save.data()).toEqual({ FIT1: 80 });
    });

    it('checks with the account before it takes an edit as saved', async () => {
      save.set({ FIT1: 75 });
      await inTab(() => localStorage.clear(), save);
      await wait(1000);
      expect(save.status()).toBe('account');
      expect(server.of().data).toEqual({ FIT1: 75 });
    });

    it('keeps its newer edit here when a slow tab stores an older one', async () => {
      await inTab(() => other.set({ FIT1: 70 }), save);
      const older = { ...localStorage };
      save.set({ FIT1: 75 });
      await inTab(() => Object.assign(localStorage, older), save);
      save.switchTo(null);
      expect((await open()).data()).toEqual({ FIT1: 75 });
    });

    it('does not forget what it sent when older news comes late', async () => {
      const key = unsentKey('grades', 'ann');
      other.set({ FIT1: 70 });
      const newValue = localStorage.getItem(key);
      server.saveElsewhere({ FIT2: 60 });
      server.losesAnswers = true;
      const tab = await open();
      server.losesAnswers = false;
      tab.followTab(new StorageEvent('storage', { key, newValue }));
      server.saveElsewhere({ FIT2: 60 });
      tab.set({ ...tab.data(), FIT3: 50 });
      await tab.flush();
      expect(server.of().data).toEqual({ FIT2: 60, FIT3: 50 });
    });

    it('does not overwrite what a closed tab left here', async () => {
      server.online = false;
      await inTab(() => other.set({ FIT1: 70 }), save);
      other.set({ FIT1: 75 });
      other.switchTo(null);
      save.wake();
      await wait();
      server.online = true;
      expect((await open()).data()).toEqual({ FIT1: 75 });
    });

    it('keeps the newest edit when a late answer finds it saved', async () => {
      const { slow, nextAnswer } = openSlowly();
      await nextAnswer();
      await inTab(() => other.set({ FIT1: 70 }), slow);
      await inTab(() => other.flush(), slow);
      await inTab(() => other.set({ FIT1: 70, FIT2: 60 }), slow);
      await inTab(async () => {
        other.sendNow();
        slow.wake();
        await answers();
      }, slow);
      for (let i = 0; i < 5; i++) await nextAnswer();
      expect(server.of().data).toEqual({ FIT1: 70, FIT2: 60 });
      expect(slow.data()).toEqual({ FIT1: 70, FIT2: 60 });
      expect(slow.status()).toBe('account');
    });

    it('looks again when the other tab saves while it loads', async () => {
      const { slow, nextAnswer } = openSlowly();
      await inTab(() => other.set({ FIT1: 70 }), slow);
      await inTab(() => other.flush(), slow);
      for (let i = 0; i < 2; i++) await nextAnswer();
      expect(slow.data()).toEqual({ FIT1: 70 });
    });

    it('does not go back to a first answer older than what it saved', async () => {
      server.saveElsewhere({ FIT1: 50 });
      await lookAgain(other);
      const { slow, nextAnswer } = openSlowly();
      other.set({ FIT1: 70 });
      await other.flush();
      other.set({ FIT1: 70, FIT2: 60 });
      for (let i = 0; i < 5; i++) await nextAnswer();
      expect(slow.data()).toEqual({ FIT1: 70, FIT2: 60 });
      expect(server.of().data).toEqual({ FIT1: 70, FIT2: 60 });
    });

    it('does not ask about a refusal older than what it saved', async () => {
      const { slow, nextAnswer } = openSlowly();
      await nextAnswer();
      await inTab(() => other.set({ FIT1: 70 }), slow);
      await inTab(async () => {
        other.sendNow();
        slow.sendNow();
        await answers();
      }, slow);
      await inTab(() => other.set({ FIT1: 75 }), slow);
      await inTab(() => other.flush(), slow);
      await inTab(() => other.set({ FIT1: 80 }), slow);
      await nextAnswer();
      expect(slow.status()).toBe('saving');
      expect(slow.data()).toEqual({ FIT1: 80 });
    });
  });

  describe('on a shared computer', () => {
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

    it('keeps unsent edits for her alone', async () => {
      await signIn();
      server.online = false;
      save.set({ FIT1: 70 });
      expect(await save.flush()).toBeFalse();
      save.switchTo(null);
      expect(save.data()).toBeNull();

      server.online = true;
      await signIn('bob');
      expect(save.data()).toBeNull();
      save.switchTo(null);
      await signIn();
      expect(server.of().data).toEqual({ FIT1: 70 });
      expect(server.of('bob').data).toBeNull();
    });

    it('does not count edits as sent when her session ends first', async () => {
      await signIn();
      server.online = false;
      save.set({ FIT1: 70 });
      const sent = save.flush();
      save.switchTo(null);
      expect(await sent).toBeFalse();
    });

    it('forgets unsent edits when told to', async () => {
      await signIn();
      server.online = false;
      save.set({ FIT1: 70 });
      save.switchTo(null);
      save.forget('ann');
      expect(localStorage.getItem(unsentKey('grades', 'ann'))).toBeNull();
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

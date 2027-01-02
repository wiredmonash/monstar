import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  computed,
  effect,
  inject,
  Injectable,
  OnDestroy,
  signal,
  untracked,
} from '@angular/core';
import { AutoSaveService } from '@features/auto-save/auto-save.service';
import { same } from '@features/auto-save/merge.helper';
import { UserService } from '@features/users/user.service';
import {
  CIPHER,
  decryptWith,
  encryptWith,
  toBytes,
  toText,
} from '@shared/encryption.helper';
import { environment } from 'environments/environment';
import { firstValueFrom, Observable, timeout, TimeoutError } from 'rxjs';
import { readCalendar } from './engine/calendar';
import { dateOf } from './engine/days';
import { GroupKey, Timetable } from './engine/free-time.types';
import {
  busyTimesOf,
  EMPTY_TIMETABLE,
  LONGEST_NAME,
  ownWeek,
  readBusyTimes,
} from './engine/timetable';
import { Group, GroupTitle, Invite, LinkProblem } from './free-time.types';
import { ICalendar, IGroup, IInvite } from './group.schema';
import { TIMETABLE } from './timetable-save.helper';

const MOST_WAIT = 20_000;
const SHARE_AFTER = 1000;
const ALLOCATE_LINK = /^(https|webcal):\/\/my-timetable\.monash\.edu\//i;

const answerOf = <T>(request: Observable<T>) =>
  firstValueFrom(request.pipe(timeout(MOST_WAIT)));

const cipherOf = (key: string) =>
  crypto.subtle.importKey('raw', toBytes(key), CIPHER, false, [
    'encrypt',
    'decrypt',
  ]);

async function open<T>(
  key: string,
  encrypted: string,
  read: (raw: unknown) => T
): Promise<T | null> {
  if (!key) return null;
  try {
    return read(await decryptWith(await cipherOf(key), encrypted));
  } catch {
    return null;
  }
}

function readTitle(raw: unknown): GroupTitle {
  const { name, from } = raw as GroupTitle;
  return {
    name: String(name).slice(0, LONGEST_NAME),
    from: String(from).slice(0, LONGEST_NAME),
  };
}

const isGone = (error: unknown) =>
  error instanceof HttpErrorResponse && error.status === 404;

const others = <T extends { id: string }>(items: T[], id: string) =>
  items.filter((item) => item.id !== id);

function problemOf(error: unknown): LinkProblem {
  if (error instanceof TimeoutError) return 'unreached';
  if (!(error instanceof HttpErrorResponse)) return 'unreadable';
  if (error.status === 400) return 'wrong';
  return error.status === 422 ? 'dead' : 'unreached';
}

@Injectable()
export class FreeTimeService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly users = inject(UserService);
  readonly save = inject(AutoSaveService).open(TIMETABLE);

  readonly timetable = computed(() => this.save.data() ?? EMPTY_TIMETABLE);
  readonly isAdded = computed(() => this.timetable().name !== '');
  readonly now = signal(new Date());
  readonly today = computed(() => dateOf(this.now()));
  readonly week = computed(() => ownWeek(this.timetable(), this.today()));
  private readonly times = computed(() =>
    busyTimesOf(this.timetable(), this.today())
  );

  readonly groups = signal<Group[] | null>(null);
  readonly groupsFailed = signal(false);
  readonly notShared = signal(false);
  readonly linkProblem = signal<LinkProblem | null>(null);

  private turn = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    effect(
      () => {
        const ready = this.save.ready();
        untracked(() => (ready ? void this.load() : this.reset()));
      },
      { allowSignalWrites: true }
    );
  }

  ngOnDestroy() {
    if (this.timer) void this.share();
  }

  async load() {
    const { turn } = this;
    const { link } = this.timetable();
    this.now.set(new Date());
    const [, problem] = await Promise.all([
      this.loadGroups(),
      link === null ? null : this.readLink(link),
    ]);
    if (turn !== this.turn) return;
    this.linkProblem.set(problem);
    if (!problem) await this.share();
  }

  wake() {
    if (!this.save.ready()) return;
    const before = this.today();
    this.now.set(new Date());
    void (before === this.today() ? this.loadGroups() : this.load());
  }

  update(change: Partial<Timetable>) {
    this.save.set({ ...this.timetable(), ...change });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.share(), SHARE_AFTER);
  }

  share(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    const { turn } = this;
    return this.inTurn(async () => {
      try {
        for (const { id, key, members } of this.groups() ?? []) {
          if (turn !== this.turn) return;
          const me = members.find((member) => member.me);
          const isCurrent =
            !!me &&
            dateOf(new Date(me.checkedAt)) === this.today() &&
            same(me.times, this.times());
          if (!key || isCurrent) continue;
          try {
            const group = await this.send('PUT', id, key);
            if (turn === this.turn) await this.show(group, key);
          } catch (error) {
            if (!isGone(error)) throw error;
            if (turn === this.turn) this.hide(id);
          }
        }
        if (turn === this.turn) this.notShared.set(false);
      } catch {
        if (turn === this.turn) this.notShared.set(true);
      }
    });
  }

  async readLink(link: string): Promise<LinkProblem | null> {
    if (!ALLOCATE_LINK.test(link)) return 'wrong';
    const { turn } = this;
    try {
      const { calendar } = await answerOf(
        this.http.post<ICalendar>(this.urlOf('calendar'), { link })
      );
      const all = readCalendar(calendar);
      const year = this.today().slice(0, 4);
      if (all.length > 0 && all.every(({ date }) => date < year)) return 'old';
      const classes = all.filter(({ date }) => date >= this.today());
      const { link: old, classes: known } = this.timetable();
      const isNew = link !== old || !same(classes, known);
      if (turn === this.turn && isNew) this.update({ link, classes });
      this.linkProblem.set(null);
      return null;
    } catch (error) {
      return problemOf(error);
    }
  }

  async invite(id: string, key: string): Promise<Invite> {
    try {
      const { title, full } = await answerOf(
        this.http.get<IInvite>(`${environment.apiV2Url}/groups/${id}`)
      );
      const opened = await open(key, title, readTitle);
      return opened ? { ...opened, full } : 'cut off';
    } catch (error) {
      if (isGone(error)) return 'gone';
      throw error;
    }
  }

  async create(name: string): Promise<GroupKey> {
    const { turn } = this;
    const url = this.urlOf('groups');
    const key = toText(crypto.getRandomValues(new Uint8Array(32)));
    const cipher = await cipherOf(key);
    const { name: from } = this.timetable();
    const title = await encryptWith(cipher, { name, from });
    const data = await encryptWith(cipher, this.times());
    const group = await answerOf(this.http.post<IGroup>(url, { title, data }));
    if (turn === this.turn) await this.enter(group, key);
    return { id: group.id, key };
  }

  async join(id: string, key: string) {
    const { turn } = this;
    const group = await this.send('POST', id, key);
    if (turn === this.turn) await this.enter(group, key);
  }

  leave(id: string): Promise<void> {
    return this.inTurn(async () => {
      const { turn } = this;
      await answerOf(this.http.delete(this.urlOf(`groups/${id}`)));
      if (turn !== this.turn) return;
      const groups = others(this.timetable().groups, id);
      this.save.set({ ...this.timetable(), groups });
      this.hide(id);
    });
  }

  async remove() {
    for (const { id } of this.groups() ?? []) await this.leave(id);
    this.save.set(EMPTY_TIMETABLE);
  }

  private reset() {
    this.turn++;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.groups.set(null);
    this.groupsFailed.set(false);
    this.notShared.set(false);
    this.linkProblem.set(null);
  }

  private async loadGroups() {
    const { turn } = this;
    try {
      const groups = await answerOf(
        this.http.get<IGroup[]>(this.urlOf('groups'))
      );
      const keyOf = (id: string) =>
        this.timetable().groups.find((group) => group.id === id)?.key ?? '';
      if (!groups.every(({ id }) => keyOf(id))) await this.save.load();
      const opened = await Promise.all(
        groups.map((group) => this.decrypt(group, keyOf(group.id)))
      );
      if (turn !== this.turn) return;
      this.groups.set(opened);
      this.groupsFailed.set(false);
    } catch {
      if (turn === this.turn) this.groupsFailed.set(true);
    }
  }

  private async send(method: 'POST' | 'PUT', id: string, key: string) {
    const url = this.urlOf(`groups/${id}`);
    const data = await encryptWith(await cipherOf(key), this.times());
    return answerOf(this.http.request<IGroup>(method, url, { body: { data } }));
  }

  private async enter(group: IGroup, key: string) {
    const { id } = group;
    const groups = [...others(this.timetable().groups, id), { id, key }];
    this.save.set({ ...this.timetable(), groups });
    await this.show(group, key);
  }

  private async show(group: IGroup, key: string) {
    const opened = await this.decrypt(group, key);
    this.groups.update((groups) => [
      ...others(groups ?? [], opened.id),
      opened,
    ]);
  }

  private hide(id: string) {
    this.groups.update((groups) => groups && others(groups, id));
  }

  private async decrypt(group: IGroup, key: string): Promise<Group> {
    const members = group.members.map(async ({ me, checkedAt, data }) => ({
      me,
      checkedAt,
      times: await open(key, data, readBusyTimes),
    }));
    return {
      id: group.id,
      key,
      title: await open(key, group.title, readTitle),
      members: (await Promise.all(members)).sort((a, b) => +b.me - +a.me),
    };
  }

  private urlOf(path: string) {
    return `${environment.apiV2Url}/users/${this.users.getId()}/${path}`;
  }

  private inTurn<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task);
    this.queue = result.catch(() => undefined);
    return result;
  }
}

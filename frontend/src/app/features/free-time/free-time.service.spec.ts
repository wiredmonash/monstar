import {
  HttpErrorResponse,
  HttpRequest,
  HttpResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  createEnvironmentInjector,
  EnvironmentInjector,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AutoSaveService } from '@features/auto-save/auto-save.service';
import { UserService } from '@features/users/user.service';
import { from } from 'rxjs';
import { Timetable } from './engine/free-time.types';
import { EMPTY_TIMETABLE } from './engine/timetable';
import { FreeTimeService } from './free-time.service';
import { IGroup } from './group.schema';

const MONDAY = new Date(2027, 2, 1, 9);
const LINK = 'https://my-timetable.monash.edu/odd/rest/calendar/ical/mia';

const calendarOf = (...days: string[]) =>
  [
    'BEGIN:VCALENDAR',
    ...days.flatMap((day) => [
      'BEGIN:VEVENT',
      `DTSTART:${day}T100000`,
      `DTEND:${day}T120000`,
      'SUMMARY:ALGORITHMS\\, Applied',
      'DESCRIPTION:FIT2004_CL_S1_DAY',
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ].join('\n');

interface Member {
  userId: string;
  data: string;
  checkedAt: string;
}

class Server {
  readonly requests: string[] = [];
  readonly groups = new Map<string, { title: string; members: Member[] }>();
  calendar: string | number = calendarOf('20270301', '20270308');
  broken = /^$/;
  held: Promise<void> | null = null;

  async answer({ method, url, body }: HttpRequest<unknown>) {
    const [, path] = url.split('/api/v2');
    const request = `${method} ${path}`;
    this.requests.push(`${request} ${JSON.stringify(body)}`);
    if (method !== 'GET') await this.held;
    if (this.broken.test(request)) this.fail(500);
    const [, , userId, kind, id] = path.split('/');
    const { title = '', data = '' } = (body ?? {}) as Record<string, string>;
    const member = { userId, data, checkedAt: new Date().toISOString() };

    if (path.startsWith('/groups/')) {
      const group = this.groups.get(userId) ?? this.fail(404);
      return { title: group.title, full: group.members.length > 9 };
    }
    if (kind === 'calendar') {
      if (typeof this.calendar === 'number') this.fail(this.calendar);
      return { calendar: this.calendar };
    }
    if (method === 'GET')
      return [...this.groups]
        .filter(([, { members }]) => members.some((m) => m.userId === userId))
        .map(([groupId]) => this.show(groupId, userId));
    if (method === 'POST' && !id) {
      const groupId = `group-${this.groups.size + 1}`;
      this.groups.set(groupId, { title, members: [member] });
      return this.show(groupId, userId);
    }
    const group = this.groups.get(id) ?? this.fail(404);
    const others = group.members.filter((m) => m.userId !== userId);
    if (method === 'PUT' && others.length === group.members.length)
      this.fail(404);
    group.members = method === 'DELETE' ? others : [...others, member];
    return method === 'DELETE' ? null : this.show(id, userId);
  }

  private show(id: string, userId: string): IGroup {
    const { title, members } = this.groups.get(id) ?? this.fail(404);
    return {
      id,
      title,
      members: members.map(({ userId: owner, data, checkedAt }) => ({
        me: owner === userId,
        data,
        checkedAt,
      })),
    };
  }

  private fail(status: number): never {
    throw new HttpErrorResponse({ status });
  }
}

describe('FreeTimeService', () => {
  let server: Server;

  const until = async (isTrue: () => boolean) => {
    while (!isTrue()) await new Promise((done) => requestAnimationFrame(done));
  };
  const sent = (pattern: RegExp) =>
    server.requests.filter((request) => pattern.test(request)).length;

  async function arrive(name: string, more: Partial<Timetable> = {}) {
    let id = `${name}-id`;
    const data = signal<Timetable | null>({
      ...EMPTY_TIMETABLE,
      name,
      ...more,
    });
    const ready = signal(true);
    const save = {
      data,
      ready,
      set: (next: Timetable) => data.set(next),
      load: async () => {},
    };
    const store = createEnvironmentInjector(
      [
        FreeTimeService,
        { provide: AutoSaveService, useValue: { open: () => save } },
        { provide: UserService, useValue: { getId: () => id } },
      ],
      TestBed.inject(EnvironmentInjector)
    ).get(FreeTimeService);
    TestBed.flushEffects();
    await until(() => store.groups() !== null);
    await store.share();
    const switchTo = async (other: string) => {
      ready.set(false);
      TestBed.flushEffects();
      expect(store.groups()).toBeNull();
      id = `${other}-id`;
      data.set({ ...EMPTY_TIMETABLE, name: other });
      ready.set(true);
      TestBed.flushEffects();
      await until(() => store.groups() !== null);
    };
    return { store, data, save, switchTo };
  }

  const peopleIn = ({ store }: { store: FreeTimeService }, group = 0) =>
    store.groups()?.[group].members.map(({ me, times }) => [me, times?.name]);

  beforeEach(() => {
    server = new Server();
    jasmine.clock().install().mockDate(MONDAY);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(
          withInterceptors([
            (request) =>
              from(
                server
                  .answer(request)
                  .then((body) => new HttpResponse({ status: 200, body }))
              ),
          ])
        ),
      ],
    });
  });

  afterEach(() => jasmine.clock().uninstall());

  it('shows two friends the same group, and the server none of it', async () => {
    const mia = await arrive('Mia', { link: LINK });
    const { id, key } = await mia.store.create('Study group');
    expect(mia.data()?.groups).toEqual([{ id, key }]);

    const sam = await arrive('Sam', { hours: ['1-14'] });
    expect(await sam.store.invite(id, key)).toEqual({
      name: 'Study group',
      from: 'Mia',
      full: false,
    });
    await sam.store.join(id, key);
    mia.store.wake();
    await until(() => peopleIn(mia)?.length === 2);

    expect(peopleIn(mia)).toEqual([
      [true, 'Mia'],
      [false, 'Sam'],
    ]);
    expect(peopleIn(sam)).toEqual([
      [true, 'Sam'],
      [false, 'Mia'],
    ]);
    const [, miaForSam] = sam.store.groups()?.[0].members ?? [];
    expect(miaForSam.times).toEqual({
      name: 'Mia',
      busy: { '2027-03-01': [[600, 720]], '2027-03-08': [[600, 720]] },
      until: '2027-03-08',
    });
    const everything = server.requests.join();
    for (const secret of ['Mia"', 'Sam"', 'Study', 'FIT2004', '1-14', key])
      expect(everything).not.toContain(secret);
  });

  it('sends changed times to every group a second later, and only then', async () => {
    const mia = await arrive('Mia');
    await mia.store.create('One');
    await mia.store.create('Two');
    await mia.store.share();
    expect(sent(/^PUT/)).toBe(0);

    mia.store.update({ hours: ['2-9'] });
    mia.store.update({ hours: ['2-9', '2-10'] });
    jasmine.clock().tick(999);
    expect(sent(/^PUT/)).toBe(0);
    jasmine.clock().tick(1);
    await mia.store.share();
    expect(sent(/^PUT .*group-1/)).toBe(1);
    expect(sent(/^PUT .*group-2/)).toBe(1);
    expect(mia.store.groups()?.[0].members[0].times?.busy).toEqual({
      2: [[540, 660]],
    });
  });

  it('still sends the last change when the student leaves the page', async () => {
    const { store } = await arrive('Mia');
    await store.create('One');
    store.update({ hours: ['2-9'] });
    store.ngOnDestroy();
    await until(() => sent(/^PUT/) === 1);
    expect(sent(/^PUT .*group-1/)).toBe(1);
  });

  it('keeps the groups it has when they cannot be loaded again', async () => {
    const { store } = await arrive('Mia');
    await store.create('One');
    server.broken = /^GET .*groups/;
    await store.load();
    expect(store.groupsFailed()).toBeTrue();
    expect(store.groups()?.length).toBe(1);

    server.broken = /^$/;
    await store.load();
    expect(store.groupsFailed()).toBeFalse();
  });

  it('tells the student when friends do not have the new times', async () => {
    const mia = await arrive('Mia');
    await mia.store.create('One');
    server.broken = /^PUT/;
    mia.store.update({ hours: ['2-9'] });
    await mia.store.share();
    expect(mia.store.notShared()).toBeTrue();

    server.broken = /^$/;
    await mia.store.share();
    expect(mia.store.notShared()).toBeFalse();
  });

  it('looks for new classes on the first visit of a day', async () => {
    const mia = await arrive('Mia', { link: LINK });
    await mia.store.create('One');
    const before = server.requests.length;
    mia.store.wake();
    await until(() => server.requests.length > before);
    expect(sent(/calendar/)).toBe(1);

    jasmine.clock().mockDate(new Date(2027, 2, 2, 9));
    server.calendar = calendarOf('20270303');
    mia.store.wake();
    await until(() => sent(/^PUT/) === 1);
    await mia.store.share();
    expect(mia.data()?.classes.map(({ date }) => date)).toEqual(['2027-03-03']);

    jasmine.clock().mockDate(new Date(2027, 2, 3, 9));
    mia.store.wake();
    await until(() => sent(/^PUT/) === 2);
    await mia.store.share();
    const [{ checkedAt }] = mia.store.groups()?.[0].members ?? [];
    expect(new Date(checkedAt).getDate()).toBe(3);
  });

  it('keeps the last classes and their date when the link is dead', async () => {
    const mia = await arrive('Mia', { link: LINK });
    await mia.store.create('One');
    jasmine.clock().mockDate(new Date(2027, 2, 2, 9));
    server.calendar = 422;
    await mia.store.load();

    expect(mia.store.linkProblem()).toBe('dead');
    expect(mia.data()?.classes.length).toBe(2);
    expect(sent(/^PUT/)).toBe(0);

    server.calendar = calendarOf('20270303');
    await mia.store.readLink(`${LINK}-new`);
    expect(mia.store.linkProblem()).toBeNull();
  });

  it('says what is wrong with a link, and sends no other text', async () => {
    const { store, data } = await arrive('Mia');
    for (const text of [
      'my secret password',
      'https://example.com/my-timetable.monash.edu/',
      'https://my-timetable.monash.edu.example.com/ical/1',
    ])
      expect(await store.readLink(text)).toBe('wrong');
    expect(sent(/calendar/)).toBe(0);

    for (const [answer, problem] of [
      [422, 'dead'],
      [500, 'unreached'],
      ['BEGIN:VCALENDAR\nBEGIN:VEVENT\nEND:VEVENT', 'unreadable'],
      [calendarOf('20260805', '20261230'), 'old'],
    ] as const) {
      server.calendar = answer;
      expect(await store.readLink(LINK)).toBe(problem);
    }
    expect(data()?.link).toBeNull();

    for (const calendar of [calendarOf(), calendarOf('20270226')]) {
      server.calendar = calendar;
      expect(await store.readLink(LINK)).toBeNull();
    }
    server.calendar = calendarOf('20261230', '20270305');
    expect(await store.readLink(LINK)).toBeNull();
    expect(data()?.link).toBe(LINK);
    expect(data()?.classes.map(({ date }) => date)).toEqual(['2027-03-05']);
  });

  it('tells a group that is gone from a link that is cut off', async () => {
    const mia = await arrive('Mia');
    const { id, key } = await mia.store.create('One');
    const { store } = await arrive('Sam');
    expect(await store.invite('elsewhere', key)).toBe('gone');
    expect(await store.invite(id, key.slice(0, 20))).toBe('cut off');
    expect(await store.invite(id, '')).toBe('cut off');
    server.broken = /^GET \/groups/;
    await expectAsync(store.invite(id, key)).toBeRejected();
  });

  it('shows a group it has no key to as locked, beside the others', async () => {
    const mia = await arrive('Mia');
    const { id, key } = await mia.store.create('One');
    await mia.store.create('Two');
    mia.data.update((all) => all && { ...all, groups: [{ id, key }] });
    await mia.store.load();
    expect(mia.store.groups()?.map(({ title }) => title?.name)).toEqual([
      'One',
      undefined,
    ]);
    expect(sent(/^PUT .*group-2/)).toBe(0);
  });

  it('finds the key of a group that was joined on another device', async () => {
    const { store, data, save } = await arrive('Mia');
    await store.create('One');
    const latest = data();
    data.set({ ...EMPTY_TIMETABLE, name: 'Mia' });
    save.load = async () => data.set(latest);
    await store.load();
    expect(store.groups()?.[0].title?.name).toBe('One');
  });

  it('sends nothing to a group after leaving it', async () => {
    const mia = await arrive('Mia');
    const { id } = await mia.store.create('One');
    let release = () => {};
    server.held = new Promise((done) => (release = done));
    mia.store.update({ hours: ['2-9'] });
    const sharing = mia.store.share();
    const leaving = mia.store.leave(id);
    release();
    await Promise.all([sharing, leaving]);
    mia.store.update({ hours: [] });
    await mia.store.share();

    expect(server.requests.at(-1)).toContain('DELETE');
    expect(server.groups.get(id)?.members).toEqual([]);
    expect(mia.store.groups()).toEqual([]);
    expect(mia.data()?.groups).toEqual([]);
  });

  it('stays out of a group that was left on another device', async () => {
    const mia = await arrive('Mia');
    const { id } = await mia.store.create('One');
    await mia.store.create('Two');
    server.groups.set(id, { title: '', members: [] });
    mia.store.update({ hours: ['2-9'] });
    await mia.store.share();

    expect(server.groups.get(id)?.members).toEqual([]);
    expect(mia.store.notShared()).toBeFalse();
    expect(
      mia.store
        .groups()
        ?.map(({ title, members }) => [title?.name, members[0].times?.busy])
    ).toEqual([['Two', { 2: [[540, 600]] }]]);
  });

  it('leaves every group before it forgets the timetable', async () => {
    const mia = await arrive('Mia', { hours: ['1-9'] });
    await mia.store.create('One');
    await mia.store.create('Two');
    server.broken = /^DELETE .*group-2/;
    await expectAsync(mia.store.remove()).toBeRejected();
    expect(mia.data()?.groups.length).toBe(1);
    expect(mia.data()?.hours).toEqual(['1-9']);

    server.broken = /^$/;
    await mia.store.remove();
    expect(mia.data()).toEqual(EMPTY_TIMETABLE);
  });

  it("never puts one student's times or keys with the next one's", async () => {
    const { store, data, switchTo } = await arrive('Mia', { hours: ['1-9'] });
    await store.create('One');
    await store.create('Two');
    let release = () => {};
    server.held = new Promise((done) => (release = done));
    store.update({ hours: ['1-10'] });
    const sharing = store.share();
    const creating = store.create('Three');
    await until(() => sent(/^PUT/) === 1);

    await switchTo('Sam');
    release();
    await Promise.all([sharing, creating]);
    await store.share();

    expect(sent(/^PUT/)).toBe(1);
    expect(sent(/(PUT|POST) \/users\/Sam-id/)).toBe(0);
    expect(store.groups()).toEqual([]);
    expect(data()?.groups).toEqual([]);
  });
});

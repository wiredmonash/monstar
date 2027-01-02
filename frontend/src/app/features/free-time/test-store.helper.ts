import { computed, signal } from '@angular/core';
import { SaveStatus } from '@features/auto-save/auto-save.types';
import { dateOf } from './engine/days';
import { BusyTimes, ClassTime, Timetable } from './engine/free-time.types';
import { EMPTY_TIMETABLE, ownWeek } from './engine/timetable';
import { FreeTimeService } from './free-time.service';
import { Group, LinkProblem } from './free-time.types';

const TUESDAY = new Date(2027, 2, 2, 10, 30);

type TestStore = Partial<Omit<FreeTimeService, 'save'>> & {
  save: Partial<FreeTimeService['save']>;
};

export const applied: ClassTime = {
  code: 'FIT2004',
  type: 'Applied',
  date: '2027-03-02',
  from: 600,
  to: 720,
};

export function testGroup(
  id: string,
  ...members: [name: string, busy: BusyTimes['busy']][]
): Group {
  return {
    id,
    key: `${id}-key`,
    title: { name: id, from: 'Mia' },
    members: members.map(([name, busy], i) => ({
      me: i === 0,
      checkedAt: TUESDAY.toISOString(),
      times: { name, busy, until: null },
    })),
  };
}

export function testStore(timetable: Partial<Timetable> = {}) {
  const own = signal<Timetable>({ ...EMPTY_TIMETABLE, ...timetable });
  const status = signal<SaveStatus>('account');
  const now = signal(TUESDAY);
  const today = computed(() => dateOf(now()));
  const spy = (name: string) => jasmine.createSpy(name).and.resolveTo(null);
  return {
    save: { status, ready: signal(true), retry: spy('retry') },
    timetable: own,
    isAdded: computed(() => own().name !== ''),
    now,
    today,
    week: computed(() => ownWeek(own(), today())),
    groups: signal<Group[] | null>([]),
    groupsFailed: signal(false),
    notShared: signal(false),
    linkProblem: signal<LinkProblem | null>(null),
    update: (change: Partial<Timetable>) =>
      own.update((all) => ({ ...all, ...change })),
    load: spy('load'),
    wake: spy('wake'),
    share: spy('share'),
    readLink: spy('readLink'),
    invite: spy('invite'),
    create: spy('create'),
    join: spy('join'),
    leave: spy('leave'),
    remove: spy('remove'),
  } satisfies TestStore;
}

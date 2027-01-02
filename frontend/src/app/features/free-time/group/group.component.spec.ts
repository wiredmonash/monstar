import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MessageService } from 'primeng/api';
import { Timetable } from '../engine/free-time.types';
import { FreeTimeService } from '../free-time.service';
import { testGroup, testStore } from '../test-store.helper';
import { GroupComponent } from './group.component';

@Component({ standalone: true, template: '' })
class PageComponent {}

describe('GroupComponent', () => {
  const ADDRESS = '/free-time/team#the-key';
  const INVITE = { name: 'FIT2099 team', from: 'Sam', full: false };
  let harness: RouterTestingHarness;
  let messages: jasmine.SpyObj<MessageService>;
  let store: ReturnType<typeof testStore>;

  const draw = () => {
    harness.detectChanges();
    return harness.fixture.whenStable();
  };
  const page = () => harness.routeNativeElement ?? document.body;
  const wordsOf = ({ textContent }: Element) =>
    (textContent ?? '').replace(/\s+/g, ' ').trim();
  const words = (selector: string) =>
    Array.from(page().querySelectorAll(selector), wordsOf);
  const press = async (text: string) => {
    const buttons = Array.from(page().querySelectorAll('button'));
    buttons.find((button) => button.textContent?.includes(text))?.click();
    await draw();
    await draw();
  };

  beforeEach(() => {
    store = testStore();
    store.invite.and.resolveTo(INVITE);
    messages = jasmine.createSpyObj('MessageService', ['add']);
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideRouter([
          { path: 'free-time/:groupId', component: GroupComponent },
          { path: '**', component: PageComponent },
        ]),
        { provide: FreeTimeService, useValue: store },
        { provide: MessageService, useValue: messages },
      ],
    });
  });

  async function arrive(timetable: Partial<Timetable> = {}, state = {}) {
    store.update(timetable);
    harness = await RouterTestingHarness.create();
    await TestBed.inject(Router).navigateByUrl(ADDRESS, { state });
    await draw();
    await draw();
  }

  it('shows a visitor who invites them, and brings them back after signing in', async () => {
    store.save.status.set('signedOut');
    store.save.ready.set(false);
    store.groups.set(null);
    await arrive();
    expect(store.invite).toHaveBeenCalledOnceWith('team', 'the-key');
    expect(words('.says')).toEqual([
      "Sam wants to find a time for FIT2099 team. Add your timetable to see when everyone's free.",
    ]);

    page().querySelector<HTMLElement>('a.main')?.click();
    await draw();
    const location = TestBed.inject(Location);
    expect(location.path()).toBe('/auth');
    expect(location.getState()).toEqual(
      jasmine.objectContaining({ returnTo: ADDRESS, adding: true })
    );
  });

  it('joins with the timetable a student adds', async () => {
    await arrive();
    await press('Add my timetable');
    await press('by hand');
    const name = page().querySelector<HTMLInputElement>('.own form input');
    if (name) name.value = 'Leo';
    store.join.and.callFake(async () =>
      store.groups.set([testGroup('team', ['Leo', {}], ['Sam', {}])])
    );
    await press("See when we're free");
    expect(store.join).toHaveBeenCalledOnceWith('team', 'the-key');
    expect(store.timetable().name).toBe('Leo');
    expect(words('h1')).toEqual(['team']);
    expect(words('.answer > *')).toEqual([
      "You're both free",
      'Now, until 6 pm',
    ]);
  });

  it('goes on with the timetable right after the sign-in', async () => {
    await arrive({}, { adding: true });
    expect(words('h1')).toEqual(['Add your timetable']);
  });

  it('never joins without a click, and needs one only with a timetable', async () => {
    await arrive({ name: 'Leo' }, { adding: true });
    expect(store.join).not.toHaveBeenCalled();
    store.join.and.rejectWith(new Error('500'));
    await press('Join');
    expect(messages.add).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ summary: 'You have not joined yet' })
    );
    expect(words('h1')).toEqual(['When are you free?']);
    expect(store.invite).toHaveBeenCalledTimes(2);
  });

  for (const [answer, title] of [
    ['gone', 'This group is gone'],
    ['cut off', 'This link is cut off'],
    [{ ...INVITE, full: true }, 'This group is full'],
  ] as const)
    it(`explains a dead end: ${title}`, async () => {
      store.invite.and.resolveTo(answer);
      await arrive();
      expect(words('h1')).toEqual([title]);
      expect(page().querySelector('button')).toBeNull();
    });

  it('lets a member whose key was lost back in, even when it is full', async () => {
    store.invite.and.resolveTo({ ...INVITE, full: true });
    store.groups.set([{ ...testGroup('team', ['Leo', {}]), key: '' }]);
    await arrive({ name: 'Leo' });
    await press('Join');
    expect(store.join).toHaveBeenCalledOnceWith('team', 'the-key');
  });

  it('tries again when the invite could not be loaded', async () => {
    store.invite.and.rejectWith(new Error('500'));
    await arrive();
    expect(words('.says')).toEqual(['This invite could not be loaded.']);
    store.invite.and.resolveTo(INVITE);
    await press('Try again');
    expect(words('h1')).toEqual(['When are you free?']);
  });

  it('answers when the group is free, and who is in it', async () => {
    store.groups.set([
      testGroup(
        'team',
        ['Mia', { 2: [[480, 720]] }],
        ['Sam', { 2: [[840, 1080]] }],
        ['Ana', {}]
      ),
    ]);
    await arrive({ name: 'Mia' });
    expect(words('.answer > *')).toEqual([
      "Next time you're all free",
      'Today, 12 to 2 pm',
    ]);
    expect(words('section[aria-label="People"] li > *')).toEqual([
      ...['M', 'Mia (you)', 'today'],
      ...['S', 'Sam', 'today'],
      ...['A', 'Ana', 'today'],
    ]);
    expect(store.invite).not.toHaveBeenCalled();

    store.now.set(new Date(2027, 2, 2, 12, 15));
    await draw();
    expect(words('.answer > *')).toEqual([
      "You're all free",
      'Now, until 2 pm',
    ]);
  });

  it('copies the invite link', async () => {
    store.groups.set([testGroup('team', ['Mia', {}])]);
    await arrive({ name: 'Mia' });
    const copy = spyOn(navigator.clipboard, 'writeText').and.resolveTo();
    await press('Send the invite');
    const link = `${location.origin}/free-time/team#team-key`;
    expect(copy).toHaveBeenCalledOnceWith(link);

    copy.and.rejectWith(new DOMException('no', 'NotAllowedError'));
    await press('Send the invite');
    expect(messages.add).toHaveBeenCalledWith(
      jasmine.objectContaining({ detail: link, sticky: true })
    );
  });

  it('leaves after a second click, and Back does not return', async () => {
    store.groups.set([testGroup('team', ['Mia', {}], ['Sam', {}])]);
    await arrive({ name: 'Mia' });
    store.leave.and.callFake(async () => store.groups.set([]));
    await press('Leave group');
    await press('Stay');
    await press('Leave group');
    expect(store.leave).not.toHaveBeenCalled();
    await press('Yes, leave');
    expect(store.leave).toHaveBeenCalledOnceWith('team');
    expect(store.invite).not.toHaveBeenCalled();
    expect(TestBed.inject(Router).url).toBe('/free-time');
    TestBed.inject(Location).back();
    expect(TestBed.inject(Location).path()).not.toContain('team');
  });
});

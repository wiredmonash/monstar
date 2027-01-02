import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { Timetable } from '../engine/free-time.types';
import { FreeTimeService } from '../free-time.service';
import { testGroup, testStore } from '../test-store.helper';
import { MyGroupsComponent } from './my-groups.component';

@Component({ standalone: true, template: '' })
class PageComponent {}

describe('MyGroupsComponent', () => {
  let fixture: ComponentFixture<MyGroupsComponent>;
  let messages: jasmine.SpyObj<MessageService>;

  function draw(timetable: Partial<Timetable>) {
    const store = testStore(timetable);
    messages = jasmine.createSpyObj('MessageService', ['add']);
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideRouter([{ path: '**', component: PageComponent }]),
        { provide: FreeTimeService, useValue: store },
        { provide: MessageService, useValue: messages },
      ],
    });
    fixture = TestBed.createComponent(MyGroupsComponent);
    fixture.autoDetectChanges();
    return store;
  }
  const page = (): HTMLElement => fixture.nativeElement;
  const wordsOf = ({ textContent }: Element) =>
    (textContent ?? '').replace(/\s+/g, ' ').trim();
  const press = async (words: string) => {
    const buttons = Array.from(page().querySelectorAll('button'));
    buttons.find((button) => wordsOf(button).includes(words))?.click();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const type = (selector: string, text: string) => {
    const box = page().querySelector<HTMLInputElement>(selector);
    if (box) box.value = text;
  };

  it('makes the first group: a name, the timetable, and on to the group', async () => {
    const store = draw({});
    await TestBed.inject(Router).navigateByUrl('/free-time?fbclid=1');
    store.create.and.resolveTo({ id: 'made', key: 'its-key' });
    type('[aria-label="Group name"]', '  Study group ');
    await press('Next');
    expect(store.create).not.toHaveBeenCalled();
    await press('by hand');
    type('.own form input', 'Mia');
    await press('Make the group');

    expect(store.timetable().name).toBe('Mia');
    expect(store.create).toHaveBeenCalledOnceWith('Study group');
    expect(TestBed.inject(Location).path(true)).toBe('/free-time/made#its-key');
  });

  it('stays where the student went while the group was made', async () => {
    const store = draw({ name: 'Mia' });
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/free-time');
    store.create.and.callFake(async () => {
      await router.navigateByUrl('/list');
      return { id: 'made', key: 'its-key' };
    });
    type('[aria-label="Group name"]', 'Study group');
    await press('Make the group');
    expect(router.url).toBe('/list');
  });

  it('keeps the name of a group that could not be made', async () => {
    const store = draw({});
    store.create.and.rejectWith(new Error('500'));
    type('[aria-label="Group name"]', 'Study group');
    await press('Next');
    await press('by hand');
    type('.own form input', 'Mia');
    await press('Make the group');
    expect(messages.add).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ summary: 'The group was not made' })
    );
    const box = page().querySelector<HTMLInputElement>('header input');
    expect(box?.value).toBe('Study group');
  });

  it('puts the group that is free first at the top', () => {
    const store = draw({ name: 'Mia' });
    const all: [number, number][] = [[480, 1080]];
    const never = { 1: all, 2: all, 3: all, 4: all, 5: all };
    store.groups.set([
      testGroup('Never', ['Mia', never], ['Sam', never]),
      testGroup('Alone', ['Mia', {}]),
      testGroup(
        'Without one',
        ['Mia', { ...never, 4: [[480, 900]] }],
        ['Sam', { ...never, 4: [[480, 900]] }],
        ['Raj', never]
      ),
      testGroup('Later', ['Mia', { 2: [[480, 840]] }], ['Sam', {}]),
      testGroup('Soon', ['Mia', { 2: [[480, 720]] }], ['Sam', {}], ['Leo', {}]),
      testGroup('Now', ['Mia', { 2: [[480, 600]] }], ['Sam', {}]),
      { ...testGroup('Locked', ['Mia', {}]), key: '', title: null },
    ]);
    fixture.detectChanges();
    const cards = Array.from(page().querySelectorAll('.cards > *'), (card) =>
      Array.from(card.children, wordsOf)
    );
    expect(cards).toEqual([
      ['Now', 'Free now, until 6 pm', 'with Sam'],
      ['Soon', 'Today, 12 to 6 pm', 'with Sam and Leo'],
      ['Later', 'Today, 2 to 6 pm', 'with Sam'],
      ['Without one', 'Thu, 3 to 6 pm', 'without Raj, no time suits all 3'],
      ['Never', 'No shared time', 'with Sam'],
      ['Alone', 'Only you so far', 'Send your friends the invite.'],
      [
        "A group this browser can't open",
        'Open its invite link again, or leave it.',
        'Leave group',
      ],
    ]);
    const first = page().querySelector('.cards a');
    expect(first?.getAttribute('href')).toBe('/free-time/Now#Now-key');
  });

  it('leaves a group it has no key to', async () => {
    const store = draw({ name: 'Mia' });
    store.groups.set([{ ...testGroup('lost', ['Mia', {}]), key: '' }]);
    fixture.detectChanges();
    await press('Leave group');
    expect(store.leave).toHaveBeenCalledOnceWith('lost');
  });

  it('deletes the timetable only after a second click', async () => {
    const store = draw({ name: 'Mia' });
    await press('Delete my timetable');
    await press('Keep it');
    await press('Delete my timetable');
    expect(store.remove).not.toHaveBeenCalled();
    await press('Yes, delete it');
    expect(store.remove).toHaveBeenCalledTimes(1);
  });

  it('offers the sign-in again when the session has ended', () => {
    const store = draw({ name: 'Mia' });
    store.save.status.set('signedOut');
    fixture.detectChanges();
    expect(page().querySelector('a')?.getAttribute('href')).toBe('/auth');
    expect(page().querySelector('app-my-week')).toBeNull();
  });
});

import { TestBed } from '@angular/core/testing';
import { Timetable } from '../engine/free-time.types';
import { FreeTimeService } from '../free-time.service';
import { LinkProblem } from '../free-time.types';
import { applied, testStore } from '../test-store.helper';
import { AddTimetableComponent } from './add-timetable.component';

describe('AddTimetableComponent', () => {
  function draw(
    timetable: Partial<Timetable> = {},
    linkProblem: LinkProblem | null = null
  ) {
    const store = testStore(timetable);
    store.linkProblem.set(linkProblem);
    TestBed.configureTestingModule({
      providers: [{ provide: FreeTimeService, useValue: store }],
    });
    const fixture = TestBed.createComponent(AddTimetableComponent);
    fixture.componentRef.setInput('action', 'Make the group');
    fixture.autoDetectChanges();
    const done = jasmine.createSpy('done');
    fixture.componentInstance.done.subscribe(done);
    const page: HTMLElement = fixture.nativeElement;
    const find = (selector: string) => {
      const found = page.querySelector<HTMLInputElement>(selector);
      if (!found) throw new Error(`No ${selector}`);
      return found;
    };
    const press = async (words: string) => {
      const buttons = Array.from(page.querySelectorAll('button'));
      buttons.find((b) => b.textContent?.includes(words))?.click();
      await new Promise((rest) => setTimeout(rest));
      fixture.detectChanges();
      await fixture.whenStable();
    };
    const answer = () => find('.answer').textContent?.trim();
    return { store, done, page, find, press, answer };
  }

  it('shows the week once the link has given its classes', async () => {
    const { store, find, press, answer } = draw();
    expect(find('.own').inert).toBeTrue();
    spyOn(navigator.clipboard, 'readText').and.resolveTo(' the link ');
    store.readLink.and.callFake(async () => {
      store.update({
        link: 'the link',
        classes: [applied, { ...applied, date: '2027-03-09' }],
      });
      return null;
    });
    await press('Paste');

    expect(store.readLink).toHaveBeenCalledOnceWith('the link');
    expect(answer()).toBe('1 class found');
    expect(find('.own').inert).toBeFalse();
    expect(document.activeElement).toBe(find('h2'));
    expect(find('h2').textContent).toContain('Is this your week?');
  });

  it('reads a link that is typed or pasted by key, once it is complete', () => {
    jasmine.clock().install();
    const { store, find } = draw();
    for (const text of ['ht', 'https://link']) {
      find('input[type=url]').value = text;
      find('input[type=url]').dispatchEvent(new Event('input'));
      jasmine.clock().tick(300);
    }
    expect(store.readLink).not.toHaveBeenCalled();
    jasmine.clock().tick(100);
    expect(store.readLink).toHaveBeenCalledOnceWith('https://link');
    jasmine.clock().uninstall();
  });

  it('says what to do when the link does not work', async () => {
    const { store, find, press, answer } = draw();
    spyOn(navigator.clipboard, 'readText').and.resolveTo('link');
    for (const [problem, words] of [
      ['wrong', 'not the calendar link'],
      ['old', 'from last year'],
      ['dead', 'Copy it from Settings again'],
      ['unreadable', 'by hand instead'],
      ['unreached', "didn't answer"],
    ]) {
      store.readLink.and.resolveTo(problem);
      await press('Paste');
      expect(answer()).toContain(words);
      expect(find('.own').inert).toBeTrue();
    }
  });

  for (const { problem, isShut } of [
    { problem: null, isShut: false },
    { problem: 'unreached', isShut: false },
    { problem: 'dead', isShut: true },
  ] as const)
    it(`starts ${isShut ? 'at the link' : 'with the week'} when its problem is ${problem}`, () => {
      const { find } = draw({ link: 'the link' }, problem);
      expect(find('.own').inert).toBe(isShut);
    });

  it('puts the cursor in the box when the browser keeps the clipboard shut', async () => {
    const { store, find, press } = draw();
    spyOn(navigator.clipboard, 'readText').and.rejectWith(new Error('no'));
    await press('Paste');
    expect(document.activeElement).toBe(find('input[type=url]'));
    expect(store.readLink).not.toHaveBeenCalled();
  });

  it('works without a link, and always asks for a name', async () => {
    const { store, done, find, press } = draw();
    await press('by hand');
    expect(find('h2').textContent).toContain('When are you busy?');
    for (const name of ['', '   ']) {
      find('form input').value = name;
      await press('Make the group');
    }
    expect(done).not.toHaveBeenCalled();
    find('form input').value = ' Mia ';
    await press('Make the group');
    expect(store.timetable().name).toBe('Mia');
    expect(done).toHaveBeenCalledTimes(1);
  });
});

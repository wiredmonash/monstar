import { NgZone } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, RouterLink } from '@angular/router';
import { GetUnitService } from '@features/units/get-unit.service';
import { IUnit } from '@features/units/unit.schema';
import { UserService } from '@features/users/user.service';
import { of, throwError } from 'rxjs';
import { EMPTY_RECORD, readRecord } from './engine/grade-record';
import { GradesComponent } from './grades.component';
import { GradesService } from './grades.service';

describe('GradesComponent', () => {
  let fixture: ComponentFixture<GradesComponent>;
  let page: HTMLElement;
  let units: jasmine.SpyObj<GetUnitService>;
  const root = document.documentElement;
  const frame = window.frameElement as HTMLElement;

  const find = <T extends HTMLElement = HTMLInputElement>(selector: string) =>
    page.querySelector<T>(selector)!;
  const text = (selector: string) =>
    find(selector).textContent!.replace(/\s+/g, ' ').trim();

  function enter(selector: string, value: string, ...events: string[]) {
    const input = find(selector);
    input.value = value;
    for (const event of events.length ? events : ['input', 'change', 'blur'])
      input.dispatchEvent(new Event(event));
    fixture.detectChanges();
  }

  async function add(code: string) {
    enter('[role="combobox"]', code, 'input');
    await new Promise((done) => setTimeout(done, 250));
    fixture.detectChanges();
    find('[role="combobox"]').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter' })
    );
    fixture.detectChanges();
  }

  const click = (selector: string) => {
    find(selector).click();
    fixture.detectChanges();
  };
  const point = (selector: string, type: string) => {
    find(selector).dispatchEvent(new PointerEvent(type, { bubbles: true }));
    fixture.detectChanges();
  };
  const tile = (name: string) =>
    Array.from(page.querySelectorAll<HTMLElement>('.assessment')).find(
      ({ textContent }) => textContent!.trim().startsWith(name)
    )!;
  const openTile = (name: string) => {
    tile(name).click();
    fixture.detectChanges();
  };
  const button = (label: string) => {
    const found = Array.from(page.querySelectorAll('button')).find((other) =>
      other.textContent!.replace(/\s+/g, ' ').trim().startsWith(label)
    );
    if (!found) throw new Error(`No button "${label}"`);
    found.click();
    fixture.detectChanges();
  };
  const settle = async (ms = 0) => {
    await new Promise((done) => setTimeout(done, ms));
    fixture.detectChanges();
  };
  const http = () => TestBed.inject(HttpTestingController);
  const forSaves = ({ url }: { url: string }) => url.endsWith('/grades');

  async function signIn(data: object) {
    TestBed.inject(UserService).me().subscribe();
    http()
      .expectOne((request) => request.url.endsWith('/users/me'))
      .flush({ _id: 'b' });
    fixture.detectChanges();
    http().expectOne(forSaves).flush({ version: 1, data });
    await settle(20);
  }
  const endSession = () => {
    TestBed.inject(UserService).clearSession();
    fixture.detectChanges();
  };
  const unit = (code: string, change = {}) => ({
    id: crypto.randomUUID(),
    code,
    name: 'A unit',
    level: 2,
    creditPoints: 6,
    tasks: [],
    mark: null,
    outcome: null,
    guess: null,
    ...change,
  });
  const task = ({
    mark = null,
    ...change
  }: Record<string, unknown> & { mark?: number | null } = {}) => ({
    id: 1,
    name: '',
    weight: 0,
    marks: [mark],
    outOf: 100,
    hurdle: null,
    guess: null,
    ...change,
  });
  const show = (units: object[]) => {
    TestBed.inject(GradesService).replace(
      readRecord({ ...EMPTY_RECORD, units }),
      'Units shown'
    );
    fixture.detectChanges();
  };

  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    units = jasmine.createSpyObj('GetUnitService', ['getUnitsFiltered']);
    units.getUnitsFiltered.and.callFake(({ search }) =>
      of({
        total: 1,
        units: [
          {
            unitCode: search.toLowerCase(),
            name: 'A unit',
            level: Number(search[3]),
            creditPoints: 6,
          },
        ] as IUnit[],
      })
    );
    TestBed.configureTestingModule({
      imports: [GradesComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        { provide: GetUnitService, useValue: units },
      ],
    });
    fixture = TestBed.createComponent(GradesComponent);
    page = fixture.nativeElement;
    fixture.detectChanges();
    expect(find('.units').inert).toBeTrue();
    expect(find('.empty')).toBeNull();
    TestBed.inject(UserService).validateSession().subscribe();
    http()
      .expectOne((request) => request.url.endsWith('/users/validate'))
      .flush({ data: { _id: 'a' } });
    http().expectOne(forSaves).flush({ version: 0, data: null });
    await settle();
    expect(find('.units').inert).toBeFalse();
  });

  afterEach(() => {
    fixture.destroy();
    localStorage.clear();
    sessionStorage.clear();
    root.style.overflowAnchor = '';
    frame.style.cssText = '';
  });

  it('counts a level 1 unit half', async () => {
    await add('FIT1045');
    enter('[aria-label="Final mark, FIT1045"]', '60');
    await add('FIT2004');
    enter('[aria-label="Final mark, FIT2004"]', '90');
    expect(text('.wam dd')).toBe('80.000');
    expect(text('.gpa dd')).toBe('3.000');
  });

  it('keeps a number that is typed again before the page redraws', () => {
    show([unit('FIT2004')]);
    TestBed.inject(GradesService).update({ targetWam: 75 });
    fixture.detectChanges();
    const box = find('.goal input');
    for (const typed of ['7', '75']) {
      box.value = typed;
      box.dispatchEvent(new Event('input'));
    }
    fixture.detectChanges();
    expect(box.value).toBe('75');
    expect(TestBed.inject(GradesService).record().targetWam).toBe(75);
  });

  it('keeps what was typed when the next tap comes before the page redraws', () => {
    show([
      unit('FIT2004', {
        tasks: [task({ name: 'Quiz', weight: 20, mark: 17 })],
      }),
    ]);
    fixture.autoDetectChanges();
    click('.summary');
    openTile('Quiz');
    const typeAndTap = (selector: string, value: string, event: string) => {
      const box = find(selector);
      box.value = value;
      TestBed.inject(NgZone).run(() => {
        box.dispatchEvent(new Event(event));
        find('.hurdle').click();
      });
      return TestBed.inject(GradesService).record().units[0].tasks[0];
    };
    expect(typeAndTap('.out-of input', '20', 'blur').outOf).toBe(20);
    expect(typeAndTap('.task-name', 'Exam', 'input').name).toBe('Exam');
  });

  it('moves the WAM while the student types', async () => {
    await add('FIT2004');
    enter('[aria-label="Final mark, FIT2004"]', '83', 'input');
    expect(text('.wam dd')).toBe('83.000');
    enter('[aria-label="Final mark, FIT2004"]', '8', 'input');
    expect(text('.wam dd')).toBe('83.000');
    await settle(350);
    expect(text('.wam dd')).toBe('8.000');
  });

  it('follows a name and a maximum while the student types', async () => {
    show([
      unit('FIT2004', {
        tasks: [
          task({ name: 'Quiz', weight: 40, mark: 15, outOf: 20 }),
          task({ id: 2, name: 'Exam', weight: 60 }),
        ],
      }),
    ]);
    click('.summary');
    openTile('Exam');
    enter('.task-name', 'Essay', 'input');
    expect(text('.needs h3')).toBe('What you need on Essay');
    openTile('Quiz');

    const outOf = '[aria-label="Out of, Quiz"]';
    const quiz = () => {
      const [saved] = TestBed.inject(GradesService).record().units[0].tasks;
      return `${saved.marks[0]}/${saved.outOf}`;
    };
    enter(outOf, '3', 'input');
    expect(quiz()).toBe('15/20');
    enter(outOf, '30', 'input');
    await settle(350);
    expect(quiz()).toBe('15/30');
  });

  it('moves the WAM at once when a what-if slider moves', async () => {
    await add('FIT2004');
    enter('[aria-label="Final mark, FIT2004"]', '70');
    await add('FIT3155');
    const slider = '[aria-label="What if I get, final mark, FIT3155"]';
    enter(slider, '90', 'input');
    expect(text('.wam dd')).toBe('70.000');
    expect(text('.then b')).toBe('80.000');
    enter(slider, '50', 'input');
    expect(text('.then b')).toBe('60.000');
  });

  it('tells a student what to do with a new unit', async () => {
    await add('FIT2004');
    expect(text('.hint')).toBe(
      'Finished? Type your final mark. Still taking it? Add your assessments.'
    );
    expect(text('.try span')).toBe('What if I get…');
    expect(find('.final input').placeholder).toBe('Final mark');
    click('.add');
    expect(text('.editor')).toBe(
      'NameWorth %How manyYour markOut of Hurdle Remove What if I get'
    );
  });

  it('shows what the final needs, and finishes the unit with that mark', async () => {
    await add('FIT2004');
    click('.add');
    enter('[aria-label^="Worth"]', '50');
    enter('[aria-label^="Your mark"]', '70');
    click('.add');
    expect(text('.needs h3')).toBe('What you need on Assessment 2');
    expect(text('.needs ol')).toBe('P29%C49%D69%HD89%');

    enter('[aria-label="Your mark, Assessment 2"]', '69');
    expect(text('.needs h3')).toBe('You finish on 70, a D all marks are in');
    expect(text('.needs ol')).toBe('PCDHD–');
    expect(text('.entry .chip')).toBe('D');
    expect(text('.wam dd')).toBe('70.000');
  });

  it('keeps the circle between the marks a unit can still end on', () => {
    show([
      unit('FIT2004', {
        tasks: [
          task({ weight: 60, mark: 80 }),
          task({ id: 2, weight: 40, name: 'Exam' }),
        ],
      }),
    ]);
    expect(text('.name')).toBe('You can still finish on 48 to 88');
    const circle = find('.circle');
    expect([circle.min, circle.max]).toEqual(['48', '88']);
    expect(circle.getAttribute('aria-valuetext')).toBe('Not set');
    enter('.circle', '88', 'input');
    expect(circle.getAttribute('aria-valuetext')).toBe('88, HD');
    expect(text('.then b')).toBe('88.000');
  });

  it('turns the circle into the dot of the final mark, and back', () => {
    show([
      unit('FIT2004', {
        tasks: [
          task({ weight: 60, mark: 80 }),
          task({ id: 2, weight: 40, name: 'Exam' }),
        ],
      }),
    ]);
    click('.summary');
    openTile('Exam');
    const [dot, band] = [find('.scale .dot'), find('.scale .band')];
    const looks = () => [
      find('.scale .dot') === dot && find('.scale .band') === band,
      dot.classList.contains('unset'),
      dot.classList.contains('hd'),
      band.classList.contains('closed'),
    ];
    expect(looks()).toEqual([true, true, false, false]);
    enter('[aria-label="Your mark, Exam"]', '90');
    expect(looks()).toEqual([true, false, true, true]);
    enter('[aria-label="Your mark, Exam"]', '');
    expect(looks()).toEqual([true, true, false, false]);
  });

  it('follows a slider at once, and glides after anything else', () => {
    show([
      unit('FIT2004', {
        tasks: [task({ weight: 60, mark: 80 }), task({ id: 2, weight: 40 })],
      }),
    ]);
    const time = () =>
      getComputedStyle(find('.scale .dot')).getPropertyValue('--t');
    expect(time()).toBe('0.3s');
    for (const end of ['pointerup', 'pointercancel']) {
      point('.circle', 'pointerdown');
      expect(time()).toBe('0s');
      point('.circle', end);
      expect(time()).toBe('0.3s');
    }
    point('.summary', 'pointerdown');
    expect(time()).toBe('0.3s');
  });

  it('takes a what-if back when the finger on it scrolls the page', async () => {
    const saved = unit('FIT2004', {
      tasks: [
        task({ weight: 60, mark: 80 }),
        task({ id: 2, weight: 40, name: 'Exam' }),
      ],
    });
    show([saved]);
    click('.summary');
    openTile('Exam');
    for (const slider of ['.circle', '.what-if-slider']) {
      const { value } = find(slider);
      point(slider, 'pointerdown');
      enter(slider, '60', 'input');
      expect(find('.then')).not.toBeNull();
      point(slider, 'pointercancel');
      enter(slider, value, 'input');
      await settle();
      expect(find('.then')).toBeNull();
      expect(find(slider).value).toBe(value);

      point(slider, 'pointerdown');
      enter(slider, '60', 'input');
      point(slider, 'pointerup');
      await settle();
      expect(find('.then')).not.toBeNull();
      show([saved]);
    }
  });

  it('takes back one what-if, or all those of a unit', () => {
    show([
      unit('FIT2004', {
        tasks: [
          task({ weight: 40, name: 'Quiz' }),
          task({ id: 2, weight: 60, name: 'Exam' }),
        ],
      }),
      unit('FIT3155', { guess: 80 }),
    ]);
    click('.summary');
    openTile('Quiz');
    enter('[aria-label="What if I get, Quiz"]', '94', 'input');
    expect(text('.needs h3')).toBe('What you need on Exam, with your what-if');
    expect(text('.assessment')).toBe('Quiz 40% What if 94%');
    click('[aria-label="Take back 94%, Quiz"]');
    expect(text('.needs h3')).toBe('What you need on average for the rest');
    expect(text('.assessment')).toBe('Quiz 40% Add mark');

    const needed = text('.needs');
    enter('.circle', '76', 'input');
    expect(text('.needs')).toBe(needed);
    expect(find('.final input').value).toBe('76');
    click('[aria-label="Take back the what-if, FIT2004"]');
    expect(find('.final input').placeholder).toBe('Final mark');
    expect(document.activeElement).toBe(find('.summary'));
    expect(find('.editor .back')).toBeNull();
    expect(text('.then b')).toBe('80.000');
    click('[aria-label="Take back the what-if, FIT3155"]');
    expect(find('.then')).toBeNull();
  });

  it('opens a unit from its what-if on a phone, away from the final mark', () => {
    show([unit('FIT2004', { guess: 76 })]);
    const tiled = () => find('.line').classList.contains('blank');
    expect(tiled()).toBeTrue();
    expect(text('.summary .tile')).toBe('What if 76 D');
    click('.tile');
    expect(tiled()).toBeFalse();
    click('[aria-label="Take back 76, FIT2004"]');
    expect(find('.what-if-slider').classList).toContain('unset');
    expect(find('.tile')).toBeNull();
  });

  it('moves a what-if by typing over it, apart from the final mark', async () => {
    show([
      unit('FIT2004', {
        tasks: [
          task({ weight: 60, mark: 80 }),
          task({ id: 2, weight: 40, name: 'Exam' }),
        ],
      }),
    ]);
    fixture.autoDetectChanges();
    const box = '.final input';
    expect(find(box).placeholder).toBe('Final mark');
    enter('.circle', '76', 'input');
    expect(find(box).value).toBe('76');
    enter(box, '88', 'input');
    expect(find('.circle').value).toBe('88');
    expect(text('.then b')).toBe('88.000');
    expect(text('.wam dd')).toBe('–');
    enter(box, '89', 'input');
    expect(text('.final [role="alert"]')).toBe('At most 88');
    expect(find(box).value).toBe('88');

    click('.summary');
    button('Results out?');
    const final = '.settings [aria-label="Final mark, FIT2004"]';
    expect(document.activeElement).toBe(find(final));
    enter(final, '95');
    expect(text('.wam dd')).toBe('95.000');
    expect(find(box).value).toBe('95');

    find(box).focus();
    fixture.detectChanges();
    enter(box, '', 'input');
    expect(find(box).value).toBe('');
    enter(box, '91', 'input');
    expect(text('.wam dd')).toBe('91.000');
    enter(box, '', 'input');
    find(box).blur();
    fixture.detectChanges();
    expect(find(box).value).toBe('88');
    expect(text('.wam dd')).toBe('–');
  });

  it('keeps a mark at or below its maximum', async () => {
    await add('FIT2004');
    click('.add');
    const mark = '[aria-label^="Your mark"]';
    const outOf = '[aria-label^="Out of,"]';
    enter(outOf, '20');
    enter(mark, '15');
    enter(mark, '155', 'input');
    expect(find(mark).value).toBe('15');
    expect(text('.score [role="alert"]')).toBe('At most 20');
    enter(outOf, '12');
    expect(find(outOf).value).toBe('20');
    expect(text('.out-of [role="alert"]')).toBe('At least 15');
    expect(text('.wam dd')).toBe('75.000');
  });

  it('puts the keyboard on the row it adds', async () => {
    await add('FIT2004');
    fixture.autoDetectChanges();
    click('.pill');
    await settle(50);
    expect(document.activeElement).toBe(find('.task-name'));
  });

  it('puts a dot on the shared scale for each finished and what-if unit', () => {
    show([
      unit('FIT2004', { mark: 82 }),
      unit('FIT1045', { mark: 81, level: 1 }),
      unit('FIT3155', { guess: 60 }),
      unit('FIT3077'),
      unit('FIT1047', { outcome: 'CREDIT' }),
    ]);
    const dots = Array.from(
      page.querySelectorAll<HTMLElement>('.dots .dot'),
      ({ classList, style }) =>
        [
          ...['c', 'hd', 'guess'].filter((name) => classList.contains(name)),
          Math.round(parseFloat(style.getPropertyValue('--size'))),
          style.getPropertyValue('--level'),
        ].join(', ')
    );
    expect(dots.sort()).toEqual(['c, guess, 17, 0', 'hd, 12, 0', 'hd, 17, 1']);
  });

  it('opens one assessment at a time, and shows a refusal first', async () => {
    show([
      unit('FIT2004', {
        tasks: [
          task({ weight: 40, name: 'Quiz' }),
          task({ id: 2, weight: 60, name: 'Exam' }),
        ],
      }),
    ]);
    fixture.autoDetectChanges();
    click('.summary');
    const editing = () =>
      Array.from(page.querySelectorAll('.editor'), (editor) =>
        editor.getAttribute('aria-label')
      );
    openTile('Quiz');
    expect(editing()).toEqual(['Quiz']);
    expect(document.activeElement).toBe(find('[aria-label="Your mark, Quiz"]'));
    openTile('Exam');
    await settle();
    expect(editing()).toEqual(['Exam']);
    expect(tile('Exam').getAttribute('aria-expanded')).toBe('true');

    const outOf = find('[aria-label="Out of, Exam"]');
    outOf.focus();
    document.execCommand('insertText', false, '0');
    click('.done');
    expect(editing()).toEqual(['Exam']);
    expect(document.activeElement).toBe(outOf);
    expect(outOf.value).toBe('100');
    expect(text('.out-of [role="alert"]')).toBe('At least 0.01');

    enter('[aria-label="Out of, Exam"]', '50');
    enter('[aria-label="Your mark, Exam"]', '40');
    click('.done');
    await settle();
    expect(editing()).toEqual([]);
    expect(document.activeElement).toBe(tile('Exam'));
    expect(tile('Exam').innerText.replace(/\s+/g, ' ')).toBe('Exam 60% 40/50');

    openTile('Exam');
    openTile('Exam');
    await settle();
    expect(editing()).toEqual([]);

    openTile('Exam');
    click('.summary');
    await settle();
    click('.summary');
    expect(find('article .panel')).not.toBeNull();
    expect(editing()).toEqual([]);
  });

  it('gives a tile the grade of its mark, and red for a missed hurdle', () => {
    const saved = unit('FIT2004');
    const looks = (change: object) => {
      show([{ ...saved, tasks: [task({ weight: 40, ...change })] }]);
      if (!find('article .panel')) click('.summary');
      const { classList } = find('.assessment');
      return [
        ['p', 'c', 'd', 'hd', 'nh', 'todo', 'tried']
          .filter((name) => classList.contains(name))
          .join(' '),
        text('.assessment'),
      ];
    };
    expect(looks({ mark: 5.6, outOf: 7 })).toEqual([
      'hd',
      'Assessment 1 40% 5.6/7',
    ]);
    expect(looks({ mark: 79.4 })).toEqual(['d', 'Assessment 1 40% 79.4']);
    expect(looks({ hurdle: 50 })).toEqual([
      'todo',
      'Assessment 1 40% at least 50% Add mark',
    ]);
    expect(looks({ hurdle: 50, mark: 50 })).toEqual([
      'p',
      'Assessment 1 40% passed 50',
    ]);
    expect(looks({ hurdle: 60, mark: 59 })).toEqual([
      'nh',
      'Assessment 1 40% needed 60% 59',
    ]);
    expect(looks({ guess: 80 })).toEqual([
      'todo tried',
      'Assessment 1 40% What if 80%',
    ]);
    expect(looks({ guess: 80, weight: 0 })).toEqual([
      'todo',
      'Assessment 1 0% Add mark',
    ]);
  });

  it('keeps one line about the hurdles, however many there are', async () => {
    const saved = unit('FIT2004');
    const hurdle = (id: number, change = {}) =>
      task({ id, name: `Task ${id}`, weight: 20, hurdle: 50, ...change });
    const line = async (...tasks: object[]) => {
      show([{ ...saved, tasks }]);
      if (!find('article .panel')) click('.summary');
      await settle();
      return text('.needs small');
    };
    const rest = [hurdle(3), hurdle(4), task({ id: 5, weight: 20 })];
    expect(await line(hurdle(1), hurdle(2), ...rest)).toBe(
      'on average for the rest, and pass 4 hurdles'
    );
    expect(await line(hurdle(1, { guess: 60 }), hurdle(2), ...rest)).toBe(
      'on average for the rest, with your what-if, and pass 3 hurdles'
    );
    expect(await line(hurdle(1, { mark: 49 }), hurdle(2), ...rest)).toBe(
      'Hurdle missed: 45 at most'
    );
    const exam = task({ name: 'Exam', weight: 100 });
    const lab = hurdle(2, { weight: 0 });
    expect(await line(exam, lab)).toBe('on Exam, and pass the hurdle');
    expect(await line({ ...exam, marks: [80] }, lab)).toBe(
      'just to pass the hurdle'
    );
    expect(await line({ ...exam, marks: [80] }, { ...lab, marks: [40] })).toBe(
      'because of a missed hurdle'
    );
    openTile('Task 2');
    expect(text('.tip')).toBe('Only pass or fail? Type 100 or 0.');
  });

  describe('with a set of quizzes', () => {
    const howMany = '[aria-label="How many, Quizzes"]';
    const quiz = (number: number) =>
      `[aria-label="Quizzes ${number}, out of 10"]`;
    const saved = () =>
      TestBed.inject(GradesService).record().units[0].tasks[0].marks;
    const open = (...marks: (number | null)[]) => {
      const quizzes = { name: 'Quizzes', weight: 100, outOf: 10, marks };
      show([unit('FIT2004', { tasks: [task(quizzes)] })]);
      fixture.autoDetectChanges();
      click('.summary');
      openTile('Quizzes');
    };
    const pressEnter = (selector: string) => {
      find(selector).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
      );
      fixture.detectChanges();
    };

    it('makes one assessment many, and one again, but drops no mark', () => {
      open(8);
      enter(howMany, '4');
      expect(saved()).toEqual([8, null, null, null]);
      expect(text('.assessment')).toBe('Quizzes 100%, 1 of 4 done 80%Add next');
      enter(quiz(3), '6', 'input');
      expect(text('.average')).toBe('So far70%');
      expect(text('.needs small')).toBe('on the rest of Quizzes');

      enter(howMany, '2');
      expect(text('.editor [role="alert"]')).toBe('At least 3');
      expect(saved()).toEqual([8, null, 6, null]);
      enter(quiz(3), '');
      enter(howMany, '1');
      expect(saved()).toEqual([8]);
      expect(find('[aria-label="Your mark, Quizzes"]').value).toBe('8');
    });

    it('goes to the next quiz with Enter, and from the last to Done', () => {
      open(8, null, 9);
      expect(document.activeElement).toBe(find(quiz(2)));
      enter(quiz(2), '12', 'input');
      pressEnter(quiz(2));
      expect(document.activeElement).toBe(find(quiz(2)));

      enter(quiz(2), '7', 'input');
      pressEnter(quiz(2));
      expect(document.activeElement).toBe(find(quiz(3)));
      pressEnter(quiz(3));
      expect(document.activeElement).toBe(find('.done'));
      expect(text('.assessment')).toBe('Quizzes 100%, all 3 done 80%');
      expect(text('.average')).toBe('Average80%');
      expect(text('.tip')).toBe('That is 80%, an HD.');
    });

    it('tries an average for the quizzes that are left', () => {
      open(8, 6, null, null);
      enter('.what-if-slider', '90', 'input');
      expect(text('.assessment')).toBe(
        'Quizzes 100%, 2 of 4 done 70%rest 90%?'
      );
      expect(find('.final input').value).toBe('80');
    });

    it('gives each quiz the colour of its own mark', () => {
      open(8, 4, null);
      click('.hurdle');
      const grades = (selector: string) =>
        Array.from(page.querySelectorAll(selector), ({ classList }) =>
          ['hd', 'n', 'nh', 'todo'].filter((name) => classList.contains(name))
        );
      expect(grades('.box')).toEqual([['hd'], ['n'], ['todo']]);
      expect(grades('.bars i')).toEqual([['hd'], ['n'], []]);
    });
  });

  it('says what a mark comes to in per cent', () => {
    show([
      unit('FIT2004', { tasks: [task({ weight: 40, mark: 27, outOf: 40 })] }),
    ]);
    click('.summary');
    click('.assessment');
    expect(text('.tip')).toBe('That is 67.5%, a C.');
    click('.hurdle');
    enter('.minimum input', '70');
    expect(text('.tip')).toBe('That is 67.5%, below the hurdle.');
  });

  it('holds the open assessment still while the line above it wraps', () => {
    frame.style.width = '390px';
    root.style.overflowAnchor = 'none';
    const exam = 'Written examination at the end of the semester, on campus';
    show([
      unit('FIT2004', {
        tasks: [
          task({ weight: 40, name: 'Quiz' }),
          task({ id: 2, weight: 60, name: exam }),
        ],
      }),
      ...Array.from({ length: 10 }, () => unit('FIT2014', { mark: 70 })),
    ]);
    fixture.autoDetectChanges();
    click('.summary');
    const top = () => find('.editor').getBoundingClientRect().top;
    const lines = () => find('.needs small').getClientRects()[0].height;

    openTile('Quiz');
    find('.editor').scrollIntoView({ behavior: 'instant' });
    let before = top();
    const short = lines();
    enter('.what-if-slider', '94', 'input');
    expect(lines()).toBeGreaterThan(short);
    expect(top()).toBeCloseTo(before, 0);
    click('.editor .back');
    expect(lines()).toBe(short);
    expect(top()).toBeCloseTo(before, 0);

    enter('[aria-label="Your mark, Quiz"]', '80', 'input');
    openTile(exam);
    before = top();
    expect(lines()).toBeGreaterThan(short);
    enter(`[aria-label="Your mark, ${exam}"]`, '70', 'input');
    expect(text('.needs small')).toBe('all marks are in');
    expect(lines()).toBe(short);
    expect(top()).toBeCloseTo(before, 0);
  });

  it('lets the card at the top grow with its answer, and holds the open assessment still', async () => {
    frame.style.width = '390px';
    frame.style.height = '1200px';
    root.style.overflowAnchor = 'none';
    const growing = () => find('.score').getAnimations().length;
    show([
      unit('FIT2004', {
        tasks: [
          task({ weight: 40, name: 'Quiz', mark: 80 }),
          task({ id: 2, weight: 60, name: 'Exam' }),
        ],
      }),
      ...Array.from({ length: 10 }, () => unit('FIT2014', { mark: 70 })),
    ]);
    expect(growing()).toBe(0);
    fixture.autoDetectChanges();
    click('.summary');
    openTile('Exam');
    await settle(50);
    window.parent.scrollTo({ top: 0, behavior: 'instant' });
    window.scrollTo({ top: 60, behavior: 'instant' });
    await settle(50);
    const { height } = find('.score').getBoundingClientRect();
    const { top } = find('.editor').getBoundingClientRect();
    enter('[aria-label="Your mark, Exam"]', '90', 'input');
    expect(growing()).toBe(1);
    expect(find('.score').getBoundingClientRect().height).toBe(height);
    for (let i = 0; i < 4; i++) {
      await settle(100);
      expect(find('.editor').getBoundingClientRect().top).toBeCloseTo(top, 0);
    }
    expect(growing()).toBe(0);
    expect(find('.score').getBoundingClientRect().height).not.toBe(height);
  });

  it('holds a clicked assessment still while the one above it closes', async () => {
    root.style.overflowAnchor = 'none';
    const tasks = Array.from({ length: 24 }, (_, i) =>
      task({ id: i + 1, name: `Quiz ${i + 1}!`, weight: 4 })
    );
    show([unit('FIT2004', { tasks })]);
    fixture.autoDetectChanges();
    click('.summary');
    openTile('Quiz 1!');
    frame.style.height = '800px';
    tile('Quiz 24!').scrollIntoView({ behavior: 'instant' });
    const { top } = tile('Quiz 24!').getBoundingClientRect();
    openTile('Quiz 24!');
    await settle(50);
    expect(page.querySelectorAll('.editor').length).toBe(1);
    expect(tile('Quiz 24!').getBoundingClientRect().top).toBeCloseTo(top, 0);
  });

  it('scrolls an assessment that opens near the bottom edge into view', async () => {
    const tasks = Array.from({ length: 24 }, (_, i) =>
      task({ id: i + 1, name: `Quiz ${i + 1}!`, weight: 4 })
    );
    show([unit('FIT2004', { tasks })]);
    fixture.autoDetectChanges();
    click('.summary');
    frame.style.height = '800px';
    tile('Quiz 12!').scrollIntoView({ block: 'end', behavior: 'instant' });
    openTile('Quiz 12!');
    await settle(50);
    const { top, bottom } = find('.editor').getBoundingClientRect();
    expect(top).toBeGreaterThan(79);
    expect(bottom).toBeLessThan(window.innerHeight - 79);
  });

  it('keeps the box of a mark in the row while it is typed over', () => {
    show([unit('FIT2004', { mark: 82 })]);
    const blank = () => find('.line').classList.contains('blank');
    const box = '.final input';
    find(box).focus();
    enter(box, '', 'input');
    expect(blank()).toBeFalse();
    find(box).blur();
    fixture.detectChanges();
    expect(blank()).toBeTrue();
    expect(text('.tile')).toBe('Add marks');
  });

  it('says how much weight is left, and lets no one go past 100%', async () => {
    await add('FIT2004');
    click('.add');
    enter('[aria-label^="Worth"]', '101', 'input');
    expect(text('.worth [role="alert"]')).toBe('At most 100');
    enter('[aria-label^="Worth"]', '65.5');
    expect(text('.add')).toBe('Add assessment 34.5% left');
    enter('[aria-label^="Your mark"]', '80');
    expect(text('.needs small')).toBe('on average for the last 34.5%');
    click('.summary');
    expect(text('.fix')).toContain('Weights add up to 65.5%');
    await settle();
    click('.summary');

    click('.add');
    expect(text('.add')).toBe('Add assessment');
    const second = '[aria-label="Worth, per cent, Assessment 2"]';
    expect(find(second).value).toBe('34.5');
    enter(second, '35', 'input');
    expect(text('.worth [role="alert"]')).toBe('Only 34.5% left');
    expect(find(second).value).toBe('34.5');
    enter(second, '34.5');

    click('.add');
    await settle();
    const third = '[aria-label="Worth, per cent, Assessment 3"]';
    expect(find(third).value).toBe('0');
    enter(third, '1', 'input');
    expect(text('.worth [role="alert"]')).toBe('Lower another one first');
    const { tasks } = TestBed.inject(GradesService).record().units[0];
    expect(tasks.map(({ weight }) => weight)).toEqual([65.5, 34.5, 0]);
  });

  it('says how to get older weights back to 100%', () => {
    show([
      unit('FIT2004', {
        tasks: [
          task({ weight: 60, name: 'Quiz' }),
          task({ id: 2, weight: 60, name: 'Exam' }),
        ],
      }),
    ]);
    click('.summary');
    expect(text('.needs')).toBe(
      'What you need Weights add up to 120%: take 20% off'
    );
    openTile('Quiz');
    enter('[aria-label="Worth, per cent, Quiz"]', '50', 'input');
    expect(text('.worth [role="alert"]')).toBe('Only 40% left');
    enter('[aria-label="Worth, per cent, Quiz"]', '40', 'input');
    expect(text('.needs small')).toBe('on average for the rest');
  });

  it('brings back a removed assessment, and says which one', () => {
    show([
      unit('FIT2004', {
        tasks: [
          task({ weight: 40, name: 'Quiz', mark: 80 }),
          task({ id: 2, weight: 60 }),
        ],
      }),
    ]);
    click('.summary');
    openTile('Quiz');
    click('[aria-label="Remove Quiz"]');
    expect(document.activeElement).toBe(find('.add'));
    expect(text('.undo span')).toBe('Quiz removed');
    click('.undo button');
    expect(find('.undo')).toBeNull();
    expect(find('[aria-label="Your mark, Quiz"]').value).toBe('80');
    openTile('Assessment 2');
    click('[aria-label="Remove Assessment 2"]');
    expect(text('.undo span')).toBe('Assessment removed');
  });

  it('says that assessments are still there under a final mark', async () => {
    await add('FIT2004');
    click('.add');
    click('.add');
    enter('.final input', '80');
    expect(find('.assessment')).toBeNull();
    expect(text('.hint')).toBe(
      'Your 2 assessments are still saved. Clear the final mark to see them.'
    );
    enter('.final input', '');
    expect(page.querySelectorAll('.assessment').length).toBe(2);
  });

  it('brings a new unit to the top, and the keyboard with it', async () => {
    const scroll = spyOn(Element.prototype, 'scrollIntoView');
    await add('FIT2004');
    await settle();
    expect(scroll).toHaveBeenCalledOnceWith({ block: 'start' });
    expect(scroll.calls.mostRecent().object).toBe(find('article'));
    expect(document.activeElement).toBe(find('.summary'));
  });

  it('leads from a new unit back to the search box', async () => {
    await add('FIT2004');
    click('.another');
    expect(document.activeElement).toBe(find('[role="combobox"]'));
    await add('FIT3155');
    expect(page.querySelectorAll('.another').length).toBe(1);
    click('.summary');
    expect(find('.another')).toBeNull();
  });

  it('asks before it adds a unit twice', async () => {
    await add('FIT2004');
    await add('FIT2004');
    expect(page.querySelectorAll('article').length).toBe(1);
    expect(text('.notices')).toContain('FIT2004 is in your list already.');
    click('.summary');
    button('Show it');
    expect(find('.summary').getAttribute('aria-expanded')).toBe('true');
    expect(text('.notices')).toBe('');
    await add('FIT2004');
    fixture.autoDetectChanges();
    const scroll = spyOn(Element.prototype, 'scrollIntoView');
    button('Add it again');
    expect(page.querySelectorAll('article').length).toBe(2);
    await settle(100);
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it('goes to a repeated unit once the open one has folded', async () => {
    const repeated = unit('FIT2004');
    show([unit('FIT2099'), repeated]);
    click('.summary');
    const scroll = spyOn(Element.prototype, 'scrollIntoView');
    await add('FIT2004');
    button('Show it');
    await settle(200);
    expect(scroll).not.toHaveBeenCalled();
    await settle(150);
    expect((scroll.calls.mostRecent().object as Element).id).toBe(
      `grade-unit-${repeated.id}`
    );
  });

  it('holds a clicked row still while the unit above it folds', async () => {
    const tasks = Array.from({ length: 12 }, (_, i) => task({ id: i + 1 }));
    const [above, below] = [unit('FIT2004', { tasks }), unit('FIT2099')];
    show([above, below]);
    fixture.autoDetectChanges();
    click('.summary');
    const row = find(`#grade-unit-${below.id}`);
    row.scrollIntoView({ block: 'center', behavior: 'instant' });
    const { top } = row.getBoundingClientRect();
    find(`#grade-unit-${below.id} .summary`).click();
    await settle();
    await settle(50);
    expect(find(`#grade-unit-${above.id} .panel`)).toBeNull();
    expect(row.getBoundingClientRect().top).toBeCloseTo(top, 0);
  });

  it('finds a code typed with a space', async () => {
    await add('fit 2014');
    expect(units.getUnitsFiltered.calls.mostRecent().args[0].search).toBe(
      'FIT2014'
    );
    expect(text('.code')).toBe('FIT2014');
  });

  it('leaves a unit in its group until the student is done with it', async () => {
    await add('FIT2004');
    expect(text('.units h3')).toBe('This semester');
    find('.final input').focus();
    enter('.final input', '8', 'input');
    await settle(350);
    expect(text('.units h3')).toBe('This semester');
    find('.goal input').focus();
    await settle(350);
    expect(text('.units h3')).toBe('Finished');
  });

  it('leaves an open unit in its group while nothing has the focus', async () => {
    await add('FIT2004');
    find('.final input').focus();
    enter('.final input', '80', 'input');
    find('.final input').blur();
    await settle(350);
    expect(text('.units h3')).toBe('This semester');
    click('.summary');
    await settle(350);
    expect(text('.units h3')).toBe('Finished');
  });

  it('holds a unit still while the one above it moves to Finished', async () => {
    root.style.overflowAnchor = 'none';
    const [above, below] = [unit('FIT2004'), unit('FIT2099')];
    const others = Array.from({ length: 12 }, () => unit('FIT2014'));
    show([above, below, ...others]);
    fixture.autoDetectChanges();
    find('.final input').focus();
    enter('.final input', '80', 'input');
    const row = find(`#grade-unit-${below.id}`);
    row.scrollIntoView({ block: 'center', behavior: 'instant' });
    row.querySelector('input')!.focus({ preventScroll: true });
    const { top } = row.getBoundingClientRect();
    expect(find('.code').textContent).toBe('FIT2004');
    await settle(350);
    expect(find('.code').textContent).toBe('FIT2099');
    expect(row.getBoundingClientRect().top).toBeCloseTo(top, 0);
  });

  it('lists the best mark first, but moves no unit that is being edited', async () => {
    show([
      unit('FIT2004', { mark: 66 }),
      unit('FIT2094', { mark: 81 }),
      unit('FIT2001', { mark: 74 }),
    ]);
    const codes = () =>
      Array.from(page.querySelectorAll('.code'), (code) => code.textContent);
    const byMark = ['FIT2094', 'FIT2001', 'FIT2004'];
    expect(codes()).toEqual(byMark);
    const box = '[aria-label="Final mark, FIT2004"]';
    find(box).focus();
    enter(box, '90', 'input');
    await settle(350);
    expect(codes()).toEqual(byMark);
    find('.goal input').focus();
    await settle(350);
    expect(codes()).toEqual(['FIT2004', 'FIT2094', 'FIT2001']);
  });

  it('adds a typed code when the unit search is down', async () => {
    units.getUnitsFiltered.and.returnValue(throwError(() => new Error('down')));
    await add('fit1008');
    expect(text('.code')).toContain('FIT1008');
    expect(text('.level')).toContain('counts half');
    expect(text('.fix')).toBe('Add its credit points for this unit to count.');
    enter('.credit input', '6');
    expect(find('.credit input').value).toBe('6');
  });

  it('takes the level and the credit points from the unit', async () => {
    await add('FIT1045');
    expect(find('.level')).toBeNull();
    click('.more');
    expect(text('.level')).toBe('Level 1, counts half');
    expect(text('.credit')).toBe('6 credit points');
    expect(find('.level input, .credit input')).toBeNull();
  });

  it('asks for credit points the search did not give, and counts nothing until then', async () => {
    for (const creditPoints of [undefined, null, NaN, '6'] as unknown[]) {
      show([unit('FIT2099', { mark: 50 })]);
      units.getUnitsFiltered.and.returnValue(
        of({
          total: 1,
          units: [
            { unitCode: 'fit2004', name: 'A unit', level: 2, creditPoints },
          ] as unknown as IUnit[],
        })
      );
      await add('FIT2004');
      enter('[aria-label="Final mark, FIT2004"]', '90');
      expect(text('.wam dd')).toBe('50.000');
      expect(text('.gpa dd')).toBe('1.000');
      expect(text('.fix')).toBe(
        'Add its credit points for this unit to count.'
      );
      expect(find('.credit input').value).toBe('');
      enter('.credit input', '6');
      expect(text('.wam dd')).toBe('70.000');
      expect(find('.fix')).toBeNull();
      expect(text('.credit')).toBe('6 credit points');
    }
  });

  it('reads the level from the code, whatever the search says', async () => {
    units.getUnitsFiltered.and.returnValue(
      of({
        total: 1,
        units: [
          { unitCode: 'fit1008', name: 'A unit', level: 'one' },
        ] as unknown as IUnit[],
      })
    );
    await add('FIT1008');
    expect(text('.level')).toBe('Level 1, counts half');
  });

  it('asks for a level that is missing', () => {
    show([unit('FIT2004', { level: null, mark: 90 })]);
    expect(text('.fix')).toBe('Add its level for this unit to count.');
    expect(text('.wam dd')).toBe('–');
    click('.summary');
    enter('.level input', '2');
    expect(text('.wam dd')).toBe('90.000');
    expect(text('.level')).toBe('Level 2');
  });

  it('tells no match apart from a search that is down', async () => {
    const says = async (status: number) => {
      units.getUnitsFiltered.and.returnValue(
        throwError(() => new HttpErrorResponse({ status }))
      );
      enter('[role="combobox"]', 'zzzz' + status, 'input');
      await settle(250);
      return text('app-unit-search .panel');
    };
    expect(await says(404)).toContain('No match');
    expect(await says(500)).toContain('Unit search is down');
  });

  it('turns a missed hurdle into 45 NH', async () => {
    await add('FIT2004');
    click('.add');
    click('.hurdle');
    enter('[aria-label^="Your mark"]', '49');
    expect(text('.entry .chip')).toBe('NH');
    expect(text('.wam dd')).toBe('45.000');
  });

  it('keeps Hurdle and Remove still while the box between them comes and goes', async () => {
    await add('FIT2004');
    click('.add');
    const places = () =>
      ['.hurdle', '.drop', '.add'].map((button) => {
        const { left, top } = find(button).getBoundingClientRect();
        return [left, top];
      });
    const before = places();
    click('.hurdle');
    expect(find('.minimum')).not.toBeNull();
    expect(places()).toEqual(before);
    enter('.minimum input', '150', 'input');
    expect(find('.minimum small')).not.toBeNull();
    expect(places().slice(0, 2)).toEqual(before.slice(0, 2));
  });

  it('leaves an exempt unit out, and switches to the Malaysian scale', async () => {
    show([unit('FIT2004', { mark: 75 })]);
    await add('FIT3155');
    click('.more');
    enter('.details select', 'CREDIT');
    expect(text('.wam dd')).toBe('75.000');
    click('.malaysia input');
    expect(text('.gpa dt')).toBe('CGPA');
    expect(text('.gpa dd')).toBe('3.670');
  });

  it('shows no what-if WAM while a unit has sliders left to set', () => {
    show([
      unit('FIT2004', {
        tasks: [task({ weight: 40 }), task({ id: 2, weight: 60 })],
      }),
    ]);
    click('.summary');
    click('.assessment');
    enter('.what-if-slider', '80', 'input');
    expect(find('.what-if-slider').classList).not.toContain('unset');
    expect(find('.then')).toBeNull();
  });

  it('asks before it clears, and undoes', async () => {
    await add('FIT2004');
    fixture.autoDetectChanges();
    enter('[aria-label="Final mark, FIT2004"]', '70');
    button('Clear');
    expect(text('.files')).toContain('Remove all 1 unit?');
    await settle();
    expect(document.activeElement).toBe(find('.keep'));
    button('Keep them');
    await settle();
    expect(document.activeElement).toBe(find('.clear'));
    expect(text('.wam dd')).toBe('70.000');
    button('Clear');
    button('Yes, clear');
    await settle();
    expect(document.activeElement).toBe(find('.undo button'));
    expect(text('.wam dd')).toBe('–');
    click('.undo button');
    expect(text('.wam dd')).toBe('70.000');
  });

  it('answers what the target WAM takes', () => {
    show([unit('FIT2004', { mark: 70 })]);
    expect(text('.sentence')).toContain('how many units do you have left?');
    expect(text('.answer')).toBe('');
    enter('.left input', '1');
    enter('.sentence .goal input', '75');
    expect(text('.answer')).toBe('unit left, you need to average 80.');
    enter('.sentence .goal input', '90');
    expect(text('.answer')).toContain('The best you can reach is 85.');
    enter('.sentence .goal input', '30');
    expect(text('.answer')).toContain('nothing more');
  });

  it('puts the lower of WAM and target left of its line, the other right', () => {
    const swapped = (mark: number, targetWam: number) => {
      show([unit('FIT2004', { mark })]);
      TestBed.inject(GradesService).update({ targetWam });
      fixture.detectChanges();
      return find('.ruler').classList.contains('swapped');
    };
    expect(swapped(74, 75)).toBeFalse();
    expect(swapped(75, 75)).toBeFalse();
    expect(swapped(76, 75)).toBeTrue();
  });

  it('counts the units being taken now among those left', () => {
    show([unit('FIT2004', { mark: 70 }), unit('FIT3155')]);
    expect(find('.left input').value).toBe('1');
    enter('.left input', '4');
    expect(TestBed.inject(GradesService).record().laterUnits).toBe(3);
    enter('.left input', '0');
    expect(text('.left')).toBe('At least 1');
  });

  describe('where the marks are kept', () => {
    it('says when the session has ended, with a way back', () => {
      endSession();
      expect(text('.notices span')).toBe('You are signed out.');
      expect(text('.notices a')).toBe(
        'Sign in again to see and save your marks'
      );
      expect(find('.units').inert).toBeTrue();
      const link = fixture.debugElement.query(By.css('.notices a'));
      expect(link.nativeElement.pathname).toBe('/auth');
      expect(link.injector.get(RouterLink).state).toEqual({
        returnTo: '/grades',
      });
    });

    it('shows that they are loading, not that there are none', async () => {
      TestBed.inject(UserService).me().subscribe();
      http()
        .expectOne((request) => request.url.endsWith('/users/me'))
        .flush({ _id: 'b' });
      fixture.detectChanges();
      expect(find('.units p-skeleton')).not.toBeNull();
      expect(text('.score')).not.toContain('0 finished');
      http().expectOne(forSaves).flush({ version: 0, data: null });
      await settle(20);
      expect(find('p-skeleton')).toBeNull();
      expect(text('.score')).toContain('0 finished units');
    });

    it('asks which mark is right when another device changed it too', async () => {
      const saved = unit('FIT2004', { mark: 60 });
      const marked = (mark: number) => ({
        ...EMPTY_RECORD,
        units: [{ ...saved, mark }],
      });
      await signIn(marked(60));
      enter('.final input', '70');
      TestBed.inject(GradesService).save.retry();
      http()
        .expectOne(forSaves)
        .flush(
          { version: 2, data: marked(90) },
          { status: 409, statusText: 'Conflict' }
        );
      await settle(20);
      expect(text('.problem')).toContain(
        'FIT2004 changed on another device too. Which marks are right?'
      );
      expect(find('.units').inert).toBeTrue();
      button('The other device');
      expect(find('.units').inert).toBeFalse();
      expect(text('.wam dd')).toBe('90.000');
    });

    it('says that they are in the account, for the student only', async () => {
      await signIn({ ...EMPTY_RECORD, units: [unit('FIT2004')] });
      expect(text('.status')).toBe(
        'Saved to your account. Only you can see this.'
      );
      TestBed.inject(GradesService).update({ targetWam: 80 });
      fixture.detectChanges();
      expect(text('.status')).toBe('Saving…');
    });
  });

  it('shows no what-if WAM once marks replace the unit slider', () => {
    show([unit('FIT2004', { guess: 80 })]);
    expect(find('.then')).not.toBeNull();
    show([
      unit('FIT2004', {
        guess: 80,
        tasks: [
          task({ weight: 100, mark: 70 }),
          task({ id: 2, outOf: 1, hurdle: 100 }),
        ],
      }),
    ]);
    expect(find('.then')).toBeNull();
  });

  it('stops adding where it would stop reading', () => {
    show(Array.from({ length: 100 }, () => unit('FIT2004')));
    expect(find('app-unit-search')).toBeNull();
    show([
      unit('FIT2004', { tasks: Array.from({ length: 49 }, () => task()) }),
    ]);
    expect(find('app-unit-search')).not.toBeNull();
    click('.summary');
    click('.add');
    click('.add');
    expect(page.querySelectorAll('.assessment').length).toBe(50);
  });

  describe('with two changes in one call of the observer', () => {
    async function copyShows(...inView: boolean[]) {
      await signIn({
        ...EMPTY_RECORD,
        units: [unit('FIT2004', { mark: 90 })],
      });
      let report!: IntersectionObserverCallback;
      const observe = jasmine.createSpy();
      spyOn(window, 'IntersectionObserver').and.callFake(function (
        callback: IntersectionObserverCallback
      ) {
        report = callback;
        return { observe, disconnect: () => {} };
      } as never);
      const second = TestBed.createComponent(GradesComponent);
      second.detectChanges();
      await second.whenStable();
      expect(observe).toHaveBeenCalledOnceWith(
        second.nativeElement.querySelector('.wam dd')
      );
      report(
        inView.map((isIntersecting) => ({ isIntersecting })) as never,
        null!
      );
      second.detectChanges();
      return !!second.nativeElement.querySelector('.dock');
    }

    it('shows the small WAM if the big one left the screen last', async () => {
      expect(await copyShows(true, false)).toBeTrue();
    });

    it('hides the small WAM if the big one came back last', async () => {
      expect(await copyShows(false, true)).toBeFalse();
    });
  });
});

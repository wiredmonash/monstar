import { ApplicationRef, NgZone } from '@angular/core';
import {
  ComponentFixture,
  fakeAsync,
  TestBed,
  tick,
} from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, RouterLink } from '@angular/router';
import { GetUnitService } from '@features/units/get-unit.service';
import { FilterData } from '@features/units/unit.model';
import { StudentKeyService } from '@features/users/student-key.service';
import { UserService } from '@features/users/user.service';
import { Observable, of, Subject, throwError } from 'rxjs';
import { EMPTY_RECORD } from './engine/grade-record';
import {
  GradeRecord,
  RecordTask,
  RecordUnit,
} from './engine/grade-record.types';
import { GradesComponent } from './grades.component';
import { GradesService } from './grades.service';

interface UnitSearch {
  getUnitsFiltered(
    filter: FilterData
  ): Observable<{ total: number; units: object[] }>;
  getByUnitcode(code: string): Observable<object>;
}
type TaskChange = Partial<RecordTask> & { mark?: number | null };

describe('GradesComponent', () => {
  let fixture: ComponentFixture<GradesComponent>;
  let page: HTMLElement;
  let units: jasmine.SpyObj<UnitSearch>;
  const root = document.documentElement;
  const resize = (style: string) =>
    window.frameElement?.setAttribute('style', style);

  const find = (selector: string) => {
    const found = page.querySelector<HTMLElement>(selector);
    if (!found) throw new Error(`No ${selector}`);
    return found;
  };
  const input = (selector: string) => {
    const found = find(selector);
    if (found instanceof HTMLInputElement) return found;
    throw new Error(`${selector} is no input`);
  };
  const wordsOf = ({ textContent }: Element) =>
    (textContent ?? '').replace(/\s+/g, ' ').trim();
  const text = (selector: string) => wordsOf(find(selector));

  function enter(selector: string, value: string, ...events: string[]) {
    const box = find(selector);
    if (box instanceof HTMLInputElement || box instanceof HTMLSelectElement)
      box.value = value;
    for (const event of events.length ? events : ['input', 'change', 'blur'])
      box.dispatchEvent(new Event(event));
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
  const named = (selector: string, name: string) => {
    const found = Array.from(page.querySelectorAll<HTMLElement>(selector)).find(
      (other) => wordsOf(other).startsWith(name)
    );
    if (!found) throw new Error(`No ${selector} "${name}"`);
    return found;
  };
  const tile = (name: string) => named('.assessment', name);
  const openTile = (name: string) => {
    tile(name).click();
    fixture.detectChanges();
  };
  const button = (label: string) => {
    named('button', label).click();
    fixture.detectChanges();
  };
  const settle = async (ms = 0) => {
    await new Promise((done) => setTimeout(done, ms));
    fixture.detectChanges();
  };
  const noWamYet = 'Shows up once a unit has a final mark.';
  const http = () => TestBed.inject(HttpTestingController);
  const forSaves = ({ url }: { url: string }) => url.endsWith('/grades');
  const forReviews = ({ url }: { url: string }) =>
    url.includes('/reviews/user/');
  const account = (name: string, domain = 'student.monash.edu') => ({
    _id: name,
    username: name,
    email: `${name}@${domain}`,
  });
  const reviewsOf = (codes: string[]) =>
    codes.map((unitCode) => ({
      unit: { unitCode, name: 'A unit', creditPoints: 6 },
    }));

  async function signIn(data: GradeRecord, ...reviewed: string[]) {
    TestBed.inject(UserService).me().subscribe();
    http()
      .expectOne((request) => request.url.endsWith('/users/me'))
      .flush(account('b'));
    fixture.detectChanges();
    http().expectOne(forReviews).flush(reviewsOf(reviewed));
    http().expectOne(forSaves).flush({ version: 1, data });
    await settle(20);
  }
  const endSession = () => {
    TestBed.inject(UserService).clearSession();
    fixture.detectChanges();
  };
  const unit = (
    code: string,
    change: Partial<RecordUnit> = {}
  ): RecordUnit => ({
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
  const task = ({ mark = null, ...change }: TaskChange = {}): RecordTask => ({
    id: 1,
    name: '',
    weight: 0,
    marks: [mark],
    outOf: 100,
    hurdle: null,
    guess: null,
    ...change,
  });
  const finishGrowing = () =>
    find('.score')
      .getAnimations()
      .forEach((growing) => growing.finish());
  const show = (units: RecordUnit[]) => {
    TestBed.inject(GradesService).replace(
      { ...EMPTY_RECORD, units },
      'Units shown'
    );
    fixture.detectChanges();
    TestBed.inject(ApplicationRef).tick();
    finishGrowing();
  };

  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    window.scrollTo({ top: 0, behavior: 'instant' });
    units = jasmine.createSpyObj('GetUnitService', [
      'getUnitsFiltered',
      'getByUnitcode',
    ]);
    units.getByUnitcode.and.returnValue(of({}));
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
        ],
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
        {
          provide: StudentKeyService,
          useValue: {
            encrypt: async (_: string, data: unknown) => data,
            decrypt: async (_: string, data: unknown) => data,
            forget: async () => undefined,
          },
        },
      ],
    });
    fixture = TestBed.createComponent(GradesComponent);
    page = fixture.nativeElement;
    fixture.detectChanges();
    expect(find('.units').inert).toBeTrue();
    expect(page.querySelector('app-start-card')).toBeNull();
    TestBed.inject(UserService).validateSession().subscribe();
    http()
      .expectOne((request) => request.url.endsWith('/users/validate'))
      .flush({ data: account('a') });
    http().expectOne(forReviews).flush([]);
    http().expectOne(forSaves).flush({ version: 0, data: null });
    await settle();
    expect(find('.units').inert).toBeFalse();
  });

  afterEach(() => {
    fixture.destroy();
    localStorage.clear();
    sessionStorage.clear();
    root.style.overflowAnchor = '';
    resize('');
  });

  it('starts with one card, until there is a unit', async () => {
    const isShown = (selector: string) => find(selector).offsetHeight > 0;
    expect(isShown('app-start-card [role="combobox"]')).toBeTrue();
    expect(page.querySelector('header app-unit-search')).toBeNull();
    expect(isShown('.score')).toBeFalse();
    expect(isShown('.units')).toBeFalse();
    expect(text('.foot')).toBe('Malaysia (CGPA)');
    await add('FIT2004');
    expect(page.querySelector('app-start-card')).toBeNull();
    expect(isShown('header [role="combobox"]')).toBeTrue();
    expect(isShown('.score')).toBeTrue();
    expect(text('.units .summary')).toContain('FIT2004');
    expect(text('.foot')).toContain('Clear');
  });

  it('says when the WAM shows up instead of a dash', async () => {
    await add('FIT2004');
    expect(text('.wam dd')).toBe(noWamYet);
    expect(page.querySelector('.gpa')).toBeNull();
    enter('[aria-label="Final mark, FIT2004"]', '70');
    expect(text('.wam dd')).toBe('70.000');
    expect(text('.gpa dd')).toBe('3.000');
  });

  it('counts the first WAM up from zero, but none that was there before', async () => {
    const counting = () =>
      Array.from(
        page.querySelectorAll<HTMLElement>('.wam i'),
        (digit) => digit.dataset['char']
      ).join('');
    show([unit('FIT2004')]);
    enter('.final input', '70');
    expect(counting()).toBe('0.000');
    fixture.destroy();
    fixture = TestBed.createComponent(GradesComponent);
    page = fixture.nativeElement;
    const app = TestBed.inject(ApplicationRef);
    app.attachView(fixture.componentRef.hostView);
    app.tick();
    await settle();
    expect(text('.wam dd')).toBe('70.000');
    expect(counting()).toBe('');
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
    const box = input('.goal input');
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
      const box = input(selector);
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

  it('sends a finished mark at once, but not every letter of a name', async () => {
    show([unit('FIT2004', { tasks: [task({ name: 'Quiz', weight: 20 })] })]);
    click('.summary');
    openTile('Quiz');
    enter('.editor .score input', '7', 'input');
    await settle(400);
    http().expectNone(forSaves);
    enter('.editor .score input', '75', 'input');
    await settle();
    const save = http().expectOne(forSaves);
    expect(save.request.body.data.data.units[0].tasks[0].marks).toEqual([75]);
    save.flush({ version: 1 });
    await settle(20);
    expect(text('.status')).toContain('Saved to your account.');
    enter('.task-name', 'Exam', 'input');
    await settle(20);
    http().expectNone(forSaves);
    expect(text('.status')).toBe('Saving…');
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
    expect(input('.final input').placeholder).toBe('Final mark');
    click('.add');
    expect(text('.editor')).toBe(
      'NameWorth %How manyYour markOut of Hurdle Remove Worth 0%, so it does not change your mark.'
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

  it('counts no assessment before the student says what it is worth', async () => {
    const worth = (number: number) =>
      input(`[aria-label="Worth, per cent, Assessment ${number}"]`);
    await add('FIT2004');
    click('.add');
    expect(worth(1).value).toBe('');
    expect(worth(1).placeholder).toBe('?');
    enter('[aria-label="Your mark, Assessment 1"]', '78');
    expect(text('.needs small')).toBe('on average for the last 100%');
    expect(text('.wam dd')).toBe(noWamYet);
    click('.add');
    expect(worth(2).value).toBe('');
    enter('[aria-label="Worth, per cent, Assessment 2"]', '60');
    click('.add');
    expect(worth(3).value).toBe('40');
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
    const circle = input('.circle');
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
      const { value } = input(slider);
      point(slider, 'pointerdown');
      enter(slider, '60', 'input');
      expect(page.querySelector('.then')).not.toBeNull();
      point(slider, 'pointercancel');
      enter(slider, value, 'input');
      await settle();
      expect(page.querySelector('.then')).toBeNull();
      expect(input(slider).value).toBe(value);

      point(slider, 'pointerdown');
      enter(slider, '60', 'input');
      point(slider, 'pointerup');
      await settle();
      expect(page.querySelector('.then')).not.toBeNull();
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
    expect(input('.final input').value).toBe('76');
    click('[aria-label="Take back the what-if, FIT2004"]');
    expect(input('.final input').placeholder).toBe('Final mark');
    expect(document.activeElement).toBe(find('.summary'));
    expect(page.querySelector('.editor .back')).toBeNull();
    expect(text('.then b')).toBe('80.000');
    click('[aria-label="Take back the what-if, FIT3155"]');
    expect(page.querySelector('.then')).toBeNull();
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
    expect(page.querySelector('.tile')).toBeNull();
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
    expect(input(box).placeholder).toBe('Final mark');
    enter('.circle', '76', 'input');
    expect(input(box).value).toBe('76');
    enter(box, '88', 'input');
    expect(input('.circle').value).toBe('88');
    expect(text('.then b')).toBe('88.000');
    expect(text('.wam dd')).toBe(noWamYet);
    enter(box, '89', 'input');
    expect(text('.final [role="alert"]')).toBe('At most 88');
    expect(input(box).value).toBe('88');

    click('.summary');
    button('Results out?');
    const final = '.settings [aria-label="Final mark, FIT2004"]';
    expect(document.activeElement).toBe(find(final));
    enter(final, '95');
    expect(text('.wam dd')).toBe('95.000');
    expect(input(box).value).toBe('95');

    find(box).focus();
    fixture.detectChanges();
    enter(box, '', 'input');
    expect(input(box).value).toBe('');
    enter(box, '91', 'input');
    expect(text('.wam dd')).toBe('91.000');
    enter(box, '', 'input');
    find(box).blur();
    fixture.detectChanges();
    expect(input(box).value).toBe('88');
    expect(text('.wam dd')).toBe(noWamYet);
  });

  it('keeps a mark at or below its maximum', async () => {
    await add('FIT2004');
    click('.add');
    const mark = '[aria-label^="Your mark"]';
    const outOf = '[aria-label^="Out of,"]';
    enter('[aria-label^="Worth"]', '100');
    enter(outOf, '20');
    enter(mark, '15');
    enter(mark, '155', 'input');
    expect(input(mark).value).toBe('15');
    expect(text('.score [role="alert"]')).toBe('At most 20');
    enter(outOf, '12');
    expect(input(outOf).value).toBe('20');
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

  it('shows the numbers on the scale only where the grades leave room', () => {
    show([unit('FIT2004', { mark: 70 })]);
    const numbers = () =>
      Array.from(page.querySelectorAll<HTMLElement>('.from'))
        .filter(({ offsetWidth }) => offsetWidth > 0)
        .map(({ textContent }) => textContent);
    resize('width: 660px; height: 800px');
    expect(numbers()).toEqual([]);
    resize('width: 1200px; height: 800px');
    expect(numbers()).toEqual(['80', '70', '60', '50']);
  });

  it('shows smaller grades on a short scale', () => {
    show([unit('FIT2004', { mark: 70 })]);
    const height = () => find('.ruler .chip').offsetHeight;
    resize('width: 1200px; height: 800px');
    const usual = height();
    resize('width: 641px; height: 800px');
    expect(height()).toBeLessThan(usual);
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

    const outOf = input('[aria-label="Out of, Exam"]');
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
    expect(page.querySelector('article .panel')).not.toBeNull();
    expect(editing()).toEqual([]);
  });

  it('gives a tile the grade of its mark, and red for a missed hurdle', () => {
    const saved = unit('FIT2004');
    const looks = (change: TaskChange) => {
      show([{ ...saved, tasks: [task({ weight: 40, ...change })] }]);
      if (!page.querySelector('article .panel')) click('.summary');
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
    const hurdle = (id: number, change: TaskChange = {}) =>
      task({ id, name: `Task ${id}`, weight: 20, hurdle: 50, ...change });
    const line = async (...tasks: RecordTask[]) => {
      show([{ ...saved, tasks }]);
      if (!page.querySelector('article .panel')) click('.summary');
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
      expect(input('[aria-label="Your mark, Quizzes"]').value).toBe('8');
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
      expect(input('.final input').value).toBe('80');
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
    resize('width: 390px');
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
    resize('width: 390px; height: 1200px');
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
    window.scrollTo({ top: 60, behavior: 'instant' });
    await settle(50);
    const { height } = find('.score').getBoundingClientRect();
    const { top } = find('.editor').getBoundingClientRect();
    enter('[aria-label="Your mark, Exam"]', '90', 'input');
    expect(growing()).toBe(1);
    expect(find('.score').getBoundingClientRect().height).toBe(height);
    for (let i = 0; i < 4; i++) {
      await settle(100);
      const off = find('.editor').getBoundingClientRect().top - top;
      expect(Math.abs(off)).toBeLessThan(1);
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
    resize('height: 800px');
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
    resize('height: 800px');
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
    expect(input(second).value).toBe('34.5');
    enter(second, '35', 'input');
    expect(text('.worth [role="alert"]')).toBe('Only 34.5% left');
    expect(input(second).value).toBe('34.5');
    enter(second, '34.5');

    click('.add');
    await settle();
    const third = '[aria-label="Worth, per cent, Assessment 3"]';
    expect(input(third).value).toBe('');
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
    expect(page.querySelector('.undo')).toBeNull();
    expect(input('[aria-label="Your mark, Quiz"]').value).toBe('80');
    openTile('Assessment 2');
    click('[aria-label="Remove Assessment 2"]');
    expect(text('.undo span')).toBe('Assessment removed');
  });

  it('says that assessments are still there under a final mark', async () => {
    await add('FIT2004');
    click('.add');
    click('.add');
    enter('.final input', '80');
    expect(page.querySelector('.assessment')).toBeNull();
    expect(text('.hint')).toBe(
      'Your 2 assessments are still saved. Clear the final mark to see them.'
    );
    enter('.final input', '');
    expect(page.querySelectorAll('.assessment').length).toBe(2);
  });

  it('brings a new unit to the top, and the keyboard with it', async () => {
    const scroll = spyOn(Element.prototype, 'scrollIntoView');
    await add('FIT2004');
    await settle(50);
    expect(scroll).not.toHaveBeenCalled();
    finishGrowing();
    await settle(50);
    expect(scroll).toHaveBeenCalledOnceWith({ block: 'start' });
    expect(scroll.calls.mostRecent().object).toBe(find('article'));
    expect(document.activeElement).toBe(find('.summary'));
  });

  it('leads from a new unit back to the search box', async () => {
    await add('FIT2004');
    window.scrollTo({ top: root.scrollHeight, behavior: 'instant' });
    const box = find('[role="combobox"]');
    expect(box.getBoundingClientRect().top).toBeLessThan(0);
    click('.another');
    expect(document.activeElement).toBe(box);
    expect(box.getBoundingClientRect().top).toBeGreaterThan(0);
    await add('FIT3155');
    expect(page.querySelectorAll('.another').length).toBe(1);
    click('.summary');
    expect(page.querySelector('.another')).toBeNull();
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
    expect(scroll.calls.mostRecent().object).toBe(
      find(`#grade-unit-${repeated.id}`)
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
    expect(page.querySelector(`#grade-unit-${above.id} .panel`)).toBeNull();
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
    row.querySelector('input')?.focus({ preventScroll: true });
    const { top } = row.getBoundingClientRect();
    expect(find('.code').textContent).toBe('FIT2004');
    await settle(350);
    expect(find('.code').textContent).toBe('FIT2099');
    expect(row.getBoundingClientRect().top).toBeCloseTo(top, 0);
  });

  describe('at phone size', () => {
    const others = (change = {}) =>
      Array.from({ length: 12 }, () => unit('FIT2014', change));
    const topOf = (element: Element) => element.getBoundingClientRect().top;

    beforeEach(() => {
      resize('width: 390px; height: 800px');
      root.style.overflowAnchor = 'none';
      fixture.autoDetectChanges();
    });

    it('holds a unit still while its first mark or what-if brings in the scale', async () => {
      for (const typed of ['.final input', '.what-if-slider']) {
        show([unit('FIT2004'), ...others()]);
        click('.summary');
        const control = find(typed);
        control.focus({ preventScroll: true });
        const top = topOf(control);
        const scale = () => find('.axis').offsetHeight;
        expect(scale()).toBe(0);
        point(typed, 'pointerdown');
        enter(typed, '80', 'input');
        expect(scale()).toBeGreaterThan(0);
        expect(topOf(control)).toBeCloseTo(top, 0);
        point(typed, 'pointercancel');
        await settle();
        expect(scale()).toBe(0);
        expect(topOf(control)).toBeCloseTo(top, 0);
      }
    });

    it('starts the card with the WAM where the start card was', async () => {
      const start = find('app-start-card').getBoundingClientRect();
      await add('FIT2004');
      const card = find('.score');
      const [growing] = card.getAnimations();
      growing.currentTime = 0;
      expect(topOf(card)).toBeCloseTo(start.top, 0);
      expect(card.offsetHeight).toBeCloseTo(start.height, 0);
      growing.finish();
      expect(topOf(card)).toBeGreaterThan(start.top);
      expect(card.offsetHeight).toBeLessThan(start.height);
    });

    it('leaves room for the WAM above a new unit', async () => {
      await add('FIT2004');
      finishGrowing();
      await settle(50);
      find('.final input').focus({ preventScroll: true });
      enter('.final input', '80', 'input');
      expect(topOf(find('.tag.now'))).toBeGreaterThan(0);
      expect(topOf(find('article'))).toBeLessThan(window.innerHeight / 2);
    });

    it('brings back what the unit needs when an assessment closes', async () => {
      const tasks = Array.from({ length: 6 }, (_, i) =>
        task({ id: i + 1, name: `Quiz ${i + 1}!`, weight: 10 })
      );
      show([unit('FIT2004', { tasks }), ...others()]);
      click('.summary');
      openTile('Quiz 6!');
      find('.editor').scrollIntoView({ behavior: 'instant' });
      expect(topOf(find('.needs'))).toBeLessThan(0);
      click('.done');
      await settle(50);
      expect(topOf(find('.needs'))).toBeGreaterThan(0);
    });

    it('holds a box under the assessments still while the page above it changes', () => {
      const tasks = Array.from({ length: 8 }, (_, i) =>
        task({ id: i + 1, weight: 10 })
      );
      const unlisted = { name: '', creditPoints: null, mark: 80 };
      const boxes: [string, Partial<RecordUnit>][] = [
        ['.release input', { tasks }],
        ['.credit input', unlisted],
      ];
      for (const [typed, change] of boxes) {
        show([unit('FIT2004', change), ...others()]);
        named('.summary', 'FIT2004').click();
        fixture.detectChanges();
        page.querySelector<HTMLElement>('button.release')?.click();
        const box = find(typed);
        box.scrollIntoView({ block: 'center', behavior: 'instant' });
        const top = topOf(box);
        enter(typed, '6');
        expect(page.querySelector('.assessment')).toBeNull();
        expect(find('.axis').offsetHeight).toBeGreaterThan(0);
        expect(topOf(box)).toBeCloseTo(top, 0);
      }
    });

    describe('after an undo', () => {
      const undo = async (detail: number) => {
        find('.undo button').dispatchEvent(new MouseEvent('click', { detail }));
        await settle();
        finishGrowing();
        await settle(300);
        await new Promise(requestAnimationFrame);
      };

      it('shows the unit of an assessment, for a tap only if it was out of sight', async () => {
        const tasks = [task({ name: 'Quiz' })];
        const cases: [number, string, boolean][] = [
          [0, '.foot', true],
          [1, '.foot', true],
          [1, 'article .panel', false],
        ];
        for (const [detail, place, shown] of cases) {
          show([unit('FIT2004', { tasks }), ...others()]);
          click('.summary');
          openTile('Quiz');
          click('[aria-label="Remove Quiz"]');
          find(place).scrollIntoView({ behavior: 'instant' });
          expect(topOf(find('.summary'))).toBeLessThan(0);
          await undo(detail);
          expect(document.activeElement).toBe(find('.summary'));
          expect(topOf(find('.summary')) >= 0).toBe(shown);
        }
      });

      it('shows the title of a unit that a tap brings back', async () => {
        const cases: [string, boolean][] = [
          ['article .panel', true],
          ['.summary', false],
        ];
        for (const [place, moves] of cases) {
          const back = unit('FIT2004');
          show([back, ...others()]);
          click('.summary');
          find(place).scrollIntoView({ behavior: 'instant' });
          const { scrollY } = window;
          TestBed.inject(GradesService).removeUnit(back);
          fixture.detectChanges();
          await undo(1);
          expect(topOf(find('.summary'))).toBeGreaterThan(-1);
          expect(window.scrollY !== scrollY).toBe(moves);
        }
      });

      it('stays at the WAM if a tap brings all units back', async () => {
        show([unit('FIT2004', { mark: 70 }), ...others()]);
        button('Clear');
        button('Yes, clear');
        await undo(1);
        expect(document.activeElement).toBe(named('.summary', 'FIT2004'));
        expect(window.scrollY).toBe(0);
      });
    });

    it('lets the student scroll while the card at the top still grows', async () => {
      show([unit('FIT2004'), ...others({ mark: 70 })]);
      click('.summary');
      find('.final input').focus({ preventScroll: true });
      enter('.final input', '80', 'input');
      expect(find('.score').getAnimations().length).toBe(1);
      window.scrollBy({ top: 100, behavior: 'instant' });
      const { scrollY } = window;
      await settle(100);
      expect(window.scrollY).toBe(scrollY);
    });

    it('goes on holding a unit when the browser moves the page itself', async () => {
      const nextFrame = () => new Promise(requestAnimationFrame);
      show([unit('FIT2004')]);
      click('.summary');
      const box = find('.final input');
      box.focus({ preventScroll: true });
      const top = topOf(box);
      enter('.final input', '80', 'input');
      find('.score').getAnimations()[0].pause();
      window.scrollBy({ top: 4, behavior: 'instant' });
      await nextFrame();
      expect(topOf(box)).toBeCloseTo(top, 0);
      page.style.cssText = 'height: 0; overflow: clip';
      await nextFrame();
      page.style.cssText = '';
      await nextFrame();
      expect(topOf(box)).toBeCloseTo(top, 0);
    });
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

  it('adds a code, but no name, when Enter comes before the results', async () => {
    const enterAtOnce = async (typed: string) => {
      enter('[role="combobox"]', typed, 'input');
      find('[role="combobox"]').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter' })
      );
      await settle(250);
    };
    units.getUnitsFiltered.and.returnValue(
      of({ total: 1, units: [{ unitCode: 'fit2004', name: 'Algorithms' }] })
    );
    await enterAtOnce('algorithms');
    expect(text('[role="option"] span')).toBe('Algorithms');
    expect(page.querySelector('article')).toBeNull();
    await enterAtOnce('fit2004');
    expect(text('.code')).toBe('FIT2004');
  });

  it('adds a typed code when the unit search is down', async () => {
    units.getUnitsFiltered.and.returnValue(throwError(() => new Error('down')));
    await add('fit1008');
    expect(text('.code')).toContain('FIT1008');
    expect(text('.level')).toContain('counts half');
    expect(text('.fix')).toBe('Add its credit points for this unit to count.');
    enter('.credit input', '6');
    expect(input('.credit input').value).toBe('6');
  });

  it('takes the level and the credit points from the unit', async () => {
    await add('FIT1045');
    expect(page.querySelector('.level')).toBeNull();
    click('.more');
    expect(text('.level')).toBe('Level 1, counts half');
    expect(text('.credit')).toBe('6 credit points');
    expect(page.querySelector('.level input, .credit input')).toBeNull();
  });

  it('links to the reviews of a unit only if it is in our list', () => {
    const link = (name: string) => {
      show([unit('FIT2004', { name })]);
      click('.summary');
      click('.more');
      return page.querySelector('.details a')?.getAttribute('href');
    };
    expect(link('A unit')).toBe('/unit/fit2004');
    expect(link('')).toBeUndefined();
  });

  it('asks for credit points the search did not give, and counts nothing until then', async () => {
    for (const creditPoints of [undefined, null, NaN, '6']) {
      show([unit('FIT2099', { mark: 50 })]);
      units.getUnitsFiltered.and.returnValue(
        of({
          total: 1,
          units: [
            { unitCode: 'fit2004', name: 'A unit', level: 2, creditPoints },
          ],
        })
      );
      await add('FIT2004');
      enter('[aria-label="Final mark, FIT2004"]', '90');
      expect(text('.wam dd')).toBe('50.000');
      expect(text('.gpa dd')).toBe('1.000');
      expect(text('.fix')).toBe(
        'Add its credit points for this unit to count.'
      );
      expect(input('.credit input').value).toBe('');
      enter('.credit input', '6');
      expect(text('.wam dd')).toBe('70.000');
      expect(page.querySelector('.fix')).toBeNull();
      expect(text('.credit')).toBe('6 credit points');
    }
  });

  it('reads the level from the code, whatever the search says', async () => {
    units.getUnitsFiltered.and.returnValue(
      of({
        total: 1,
        units: [{ unitCode: 'fit1008', name: 'A unit', level: 'one' }],
      })
    );
    await add('FIT1008');
    expect(text('.level')).toBe('Level 1, counts half');
  });

  it('leads a student with a finished unit to where they rate it', () => {
    show([unit('FIT2004')]);
    expect(page.querySelector('.rate')).toBeNull();

    show([unit('FIT2004', { mark: 70 })]);
    const link = fixture.debugElement.query(By.css('.rate'));
    expect(link.nativeElement.getAttribute('href')).toBe('/user/a');
    expect(link.injector.get(RouterLink).state).toEqual({ rate: true });
  });

  it('asks for a level that is missing', () => {
    show([unit('FIT2004', { level: null, mark: 90 })]);
    expect(text('.fix')).toBe('Add its level for this unit to count.');
    expect(page.querySelector('.gpa')).toBeNull();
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
    enter('[aria-label^="Worth"]', '100');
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
    expect(page.querySelector('.minimum')).not.toBeNull();
    expect(places()).toEqual(before);
    enter('.minimum input', '150', 'input');
    expect(page.querySelector('.minimum small')).not.toBeNull();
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
    expect(page.querySelector('.then')).toBeNull();
  });

  it('asks before it clears, and undoes', async () => {
    await add('FIT2004');
    fixture.autoDetectChanges();
    enter('[aria-label="Final mark, FIT2004"]', '70');
    button('Clear');
    expect(text('.files')).toContain('Clear FIT2004?');
    await settle();
    expect(document.activeElement).toBe(find('.keep'));
    button('Keep it');
    await settle();
    expect(document.activeElement).toBe(find('.clear'));
    expect(text('.wam dd')).toBe('70.000');
    button('Clear');
    resize('height: 300px');
    window.scrollTo({ top: 200, behavior: 'instant' });
    button('Yes, clear');
    await settle();
    expect(window.scrollY).toBe(0);
    expect(document.activeElement).toBe(find('.undo button'));
    expect(page.querySelector('app-start-card')).not.toBeNull();
    click('.undo button');
    expect(text('.wam dd')).toBe('70.000');
    await settle();
    expect(document.activeElement).toBe(find('.summary'));
    show([unit('FIT2004'), unit('FIT2099')]);
    button('Clear');
    expect(text('.files')).toContain('Clear all 2 units?');
  });

  it('folds a removed unit away before it is gone', async () => {
    show([unit('FIT2004', { mark: 70 }), unit('FIT2099')]);
    named('.summary', 'FIT2004').click();
    fixture.detectChanges();
    const row = find('app-grade-unit:has(.remove)');
    const height = row.offsetHeight;
    click('.remove');
    expect(row.inert).toBeTrue();
    const [folding] = row.getAnimations();
    folding.pause();
    folding.currentTime = 150;
    expect(row.offsetHeight).toBeLessThan(height);
    expect(page.querySelectorAll('article').length).toBe(2);
    folding.finish();
    await settle(50);
    expect(page.querySelectorAll('article').length).toBe(1);
    expect(text('.undo span')).toBe('FIT2004 removed');
    fixture.autoDetectChanges();
    click('.undo button');
    expect(page.querySelectorAll('article').length).toBe(2);
    expect(document.activeElement).toBe(named('.summary', 'FIT2004'));
  });

  describe('with assessments in the handbook', () => {
    const handbook = {
      handbookYear: 2027,
      assessments: [
        { name: 'In-class tests', weight: 5, hurdle: null },
        { name: 'Assignment', weight: 40, hurdle: null },
        { name: 'Final exam', weight: 55, hurdle: 'threshold' },
      ],
    };
    const filled = [
      'In-class tests 5% Add mark',
      'Assignment 40% Add mark',
      'Final exam 55% at least ?% Add mark',
    ];
    const source = 'From the 2027 handbook. Check them in Moodle.';
    const tiles = () =>
      Array.from(page.querySelectorAll('.assessment'), wordsOf);
    const tiled = () => find('.line').classList.contains('blank');
    const now = () => TestBed.inject(GradesService).record().units[0];

    beforeEach(() => units.getByUnitcode.and.returnValue(of(handbook)));

    it('fills them in with the unit, in one change', async () => {
      const store = TestBed.inject(GradesService);
      const change = spyOn(store.save, 'set').and.callThrough();
      await add('FIT2014');
      expect(tiles()).toEqual(filled);
      expect(text('.tiles + .hint')).toBe(source);
      expect(change).toHaveBeenCalledTimes(1);
      expect(units.getByUnitcode).toHaveBeenCalledTimes(1);
      expect(units.getByUnitcode.calls.mostRecent().args[0]).toBe('FIT2014');
    });

    it('leaves the name and the final mark in the row until the first mark', async () => {
      await add('FIT2014');
      expect(text('.summary .name')).toBe('A unit');
      expect(tiled()).toBeFalse();
      enter('[aria-label="Final mark, FIT2014"]', '80');
      expect(tiles()).toEqual([]);
      expect(page.querySelector('.hint')).toBeNull();
      enter('[aria-label="Final mark, FIT2014"]', '');
      expect(tiles()).toEqual(filled);

      openTile('Assignment');
      enter('[aria-label="Your mark, Assignment"]', '50');
      expect(text('.summary .name')).toBe('You can still finish on 20 to 80');
      expect(tiled()).toBeTrue();
      click('.release');
      enter('.release input', '80');
      expect(text('.hint')).toContain('Your 3 assessments are still saved.');
    });

    it('waits for them before it adds the unit', async () => {
      const answer = new Subject<object>();
      units.getByUnitcode.and.returnValue(answer);
      await add('FIT2014');
      expect(page.querySelector('article')).toBeNull();
      expect(find('[role="option"] [aria-label="Adding"]')).toBeTruthy();
      await add('FIT2099');
      click('[role="option"]');
      expect(units.getByUnitcode).toHaveBeenCalledTimes(2);
      answer.next(handbook);
      fixture.detectChanges();
      expect(Array.from(page.querySelectorAll('.code'), wordsOf)).toEqual([
        'FIT2099',
      ]);
      expect(tiles()).toEqual(filled);
      expect(input('[role="combobox"]').value).toBe('');
    });

    it('adds a unit our list does not have without asking', async () => {
      units.getUnitsFiltered.and.returnValue(of({ total: 0, units: [] }));
      await add('ABC1234');
      expect(text('.code')).toBe('ABC1234');
      expect(units.getByUnitcode).not.toHaveBeenCalled();
    });

    it('fills in a unit of the list with one tap', () => {
      show([unit('FIT2014'), unit('FIT2099', { tasks: [task()] })]);
      expect(tiles()).toEqual([]);
      fixture.autoDetectChanges();
      click('.pill');
      expect(tiles()).toEqual(filled);
      expect(document.activeElement).toBe(tile('In-class tests'));
      expect(text('.tiles + .hint')).toBe(source);
      expect(units.getByUnitcode).toHaveBeenCalledTimes(1);
    });

    it('fills in nothing once the student typed something', () => {
      const answer = new Subject<object>();
      units.getByUnitcode.and.returnValue(answer);
      show([unit('FIT2014')]);
      click('.pill');
      click('.pill');
      expect(find('.pill .pi-spinner')).toBeTruthy();
      expect(units.getByUnitcode).toHaveBeenCalledTimes(1);
      enter('[aria-label="Final mark, FIT2014"]', '80');
      const typed = now();
      answer.next(handbook);
      fixture.detectChanges();
      expect(now()).toBe(typed);
      expect(typed.tasks).toEqual([]);
    });

    it('leaves a student alone who went on to another unit', () => {
      const answer = new Subject<object>();
      units.getByUnitcode.and.returnValue(answer);
      show([unit('FIT2014'), unit('FIT2099')]);
      click('.pill');
      const box = find('[aria-label="Final mark, FIT2099"]');
      box.focus();
      answer.next(handbook);
      fixture.detectChanges();
      expect(now().tasks.length).toBe(3);
      expect(page.querySelector('.panel .tiles')).toBeNull();
      expect(document.activeElement).toBe(box);
    });

    it('does not bring back what a student removed', async () => {
      await add('FIT2014');
      for (const name of ['In-class tests', 'Assignment', 'Final exam']) {
        openTile(name);
        click('.drop');
        await settle();
      }
      expect(tiles()).toEqual([]);
      click('.panel .add');
      expect(tiles()).toEqual(['Assessment 1 0% Add mark']);
      expect(page.querySelector('.tiles + .hint')).toBeNull();
      expect(units.getByUnitcode).toHaveBeenCalledTimes(1);
    });

    it('asks for the minimum of a hurdle, and does not guess it', async () => {
      await add('FIT2014');
      const minimum = '[aria-label="Hurdle minimum, per cent, Final exam"]';
      const exam = () => wordsOf(tile('Final exam'));
      const line = () => text('.needs small');
      for (const name of ['In-class tests', 'Assignment']) {
        openTile(name);
        enter(`[aria-label="Your mark, ${name}"]`, '60');
      }
      expect(line()).toBe('on Final exam, and pass the hurdle');
      openTile('Final exam');
      expect(input(minimum).value).toBe('');
      expect(input(minimum).placeholder).toBe('?');

      enter('[aria-label="Your mark, Final exam"]', '42');
      expect(exam()).toBe('Final exam 55% at least ?% 42');
      expect(text('.needs h3')).toBe(
        'You finish on 50, a P if you passed the hurdle'
      );
      enter('[aria-label="Your mark, Final exam"]', '0');
      expect(exam()).toBe('Final exam 55% missed 0');
      enter('[aria-label="Your mark, Final exam"]', '42');
      enter(minimum, '45');
      expect(exam()).toBe('Final exam 55% needed 45% 42');
      expect(line()).toBe('because of a missed hurdle');
      enter(minimum, '40');
      expect(exam()).toBe('Final exam 55% passed 42');
      expect(line()).toBe('all marks are in');
    });
  });

  describe('with reviewed units', () => {
    const waiting = 'Reviewed, no mark yet Type your final mark and it counts';
    const markOf = (code: string) => `[aria-label="Final mark, ${code}"]`;
    const list = () =>
      Array.from(page.querySelectorAll('h3, article .code'), wordsOf);
    const taken = { ...EMPTY_RECORD, units: [unit('FIT2099', { mark: 70 })] };

    const visit = () => {
      fixture.destroy();
      fixture = TestBed.createComponent(GradesComponent);
      page = fixture.nativeElement;
      fixture.autoDetectChanges();
    };
    const visitWith = async (data: GradeRecord, ...reviewed: string[]) => {
      await signIn(data, ...reviewed);
      visit();
    };
    const visitUnanswered = () => {
      TestBed.inject(UserService).me().subscribe();
      http()
        .expectOne((request) => request.url.endsWith('/users/me'))
        .flush(account('b'));
      visit();
    };

    it('lists those that are not in the list yet, and counts none', async () => {
      await visitWith(taken, 'fit2004', 'fit1008', 'fit2099');
      expect(list()).toEqual([
        waiting,
        'FIT1008',
        'FIT2004',
        'Finished',
        'FIT2099',
      ]);
      expect(input(markOf('FIT2004')).value).toBe('');
      expect(text('.wam dd')).toBe('70.000');
      expect(input('.left input').value).toBe('');
      expect(TestBed.inject(GradesService).record()).toEqual(taken);
    });

    it('shows them instead of the start card', async () => {
      await visitWith(EMPTY_RECORD, 'fit2004');
      expect(page.querySelector('app-start-card')).toBeNull();
      expect(list()).toEqual([waiting, 'FIT2004']);
      expect(text('.wam dd')).toBe(noWamYet);
      expect(text('.status')).toBe('Only you can see your marks.');
      expect(find('.clear').matches(':disabled')).toBeTrue();
    });

    it('moves one to Finished once its mark is typed, and back without it', async () => {
      await visitWith(EMPTY_RECORD, 'fit2004', 'fit1008');
      const box = input(markOf('FIT2004'));
      box.focus({ preventScroll: true });
      for (const typed of ['7', '74']) {
        enter(markOf('FIT2004'), typed, 'input');
        expect(list()).toEqual([waiting, 'FIT1008', 'FIT2004']);
        expect(document.activeElement).toBe(box);
      }
      expect(text('.wam dd')).toBe('74.000');
      box.blur();
      await settle(350);
      expect(list()).toEqual([waiting, 'FIT1008', 'Finished', 'FIT2004']);

      enter(markOf('FIT2004'), '');
      await settle(350);
      expect(list()).toEqual([waiting, 'FIT1008', 'FIT2004']);
      expect(text('.wam dd')).toBe(noWamYet);
      expect(input('.left input').value).toBe('');
    });

    it('keeps a removed one away, until an undo or a clear', async () => {
      await visitWith(EMPTY_RECORD, 'fit2004', 'fit1008');
      const remove = async () => {
        click('.remove');
        find('app-grade-unit:has(.remove)')
          .getAnimations()
          .forEach((folding) => folding.finish());
        await settle(50);
        expect(list()).toEqual([waiting, 'FIT1008']);
      };
      named('.summary', 'FIT2004').click();
      fixture.detectChanges();
      await remove();
      click('.undo button');
      expect(list()).toEqual([waiting, 'FIT1008', 'FIT2004']);
      expect(document.activeElement).toBe(named('.summary', 'FIT2004'));
      await remove();
      enter(markOf('FIT1008'), '70');
      button('Clear');
      button('Yes, clear');
      await settle();
      expect(text('.undo span')).toBe('All units cleared');
      expect(list()).toEqual([waiting, 'FIT1008', 'FIT2004']);
    });

    it('finds one in the list when it is searched for', async () => {
      await visitWith(EMPTY_RECORD, 'fit2004', 'fit1008');
      await add('FIT2004');
      expect(text('.notices span')).toBe('FIT2004 is in your list already.');
      button('Show it');
      await settle();
      expect(document.activeElement).toBe(named('.summary', 'FIT2004'));
      await add('FIT2004');
      button('Add it again');
      expect(list()).toEqual(['This semester', 'FIT2004', waiting, 'FIT1008']);
    });

    it('has room for a mark in the row on a phone', async () => {
      resize('width: 390px; height: 800px');
      await visitWith({ ...EMPTY_RECORD, units: [unit('FIT2099')] }, 'fit2004');
      expect(find(markOf('FIT2004')).offsetHeight).toBeGreaterThan(0);
      expect(find(markOf('FIT2099')).offsetHeight).toBe(0);
    });

    it('waits for the reviews once, and goes on without them if they fail', async () => {
      const answer = (reviews: object[] | null, status = 200) =>
        http()
          .expectOne(forReviews)
          .flush(reviews, { status, statusText: `${status}` });
      visitUnanswered();
      http().expectOne(forSaves).flush({ version: 1, data: taken });
      await settle(20);
      expect(page.querySelector('.units p-skeleton')).not.toBeNull();
      expect(list()).toEqual([]);
      answer(null, 500);
      await settle();
      expect(list()).toEqual(['Finished', 'FIT2099']);

      visit();
      expect(list()).toEqual([]);
      answer(reviewsOf(['fit2004']));
      await settle();
      expect(list()).toEqual([waiting, 'FIT2004', 'Finished', 'FIT2099']);

      visit();
      http().expectNone(forReviews);
      expect(list()).toEqual([waiting, 'FIT2004', 'Finished', 'FIT2099']);
    });

    it('keeps one in its place while its assessments are filled in', async () => {
      const assessments = [{ name: 'Exam', weight: 100, hurdle: null }];
      units.getByUnitcode.and.returnValue(of({ assessments }));
      await visitWith(EMPTY_RECORD, 'fit2004');
      click('.pill');
      expect(text('.assessment')).toBe('Exam 100% Add mark');
      expect(list()).toEqual([waiting, 'FIT2004', 'What you need on Exam']);
      find('[role="combobox"]').focus();
      await settle(350);
      expect(list()[0]).toContain('This semester');
      expect(text('.assessment')).toBe('Exam 100% Add mark');
    });

    it('gives up on the reviews three seconds after the marks are in', fakeAsync(() => {
      const wait = (ms: number) => {
        tick(ms);
        fixture.detectChanges();
      };
      visitUnanswered();
      const reviews = http().expectOne(forReviews);
      wait(5000);
      http().expectOne(forSaves).flush({ version: 1, data: taken });
      wait(2900);
      expect(list()).toEqual([]);
      wait(100);
      expect(list()).toEqual(['Finished', 'FIT2099']);

      reviews.flush(reviewsOf(['fit2004']));
      wait(0);
      expect(list()).toEqual(['Finished', 'FIT2099']);
      visit();
      wait(0);
      expect(list()).toEqual([waiting, 'FIT2004', 'Finished', 'FIT2099']);
    }));

    it('adds none to a page that is open already', async () => {
      await signIn(taken, 'fit2004');
      expect(list()).toEqual(['Finished', 'FIT2099']);
    });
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
    expect(input('.left input').value).toBe('1');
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

    it('says when the account was deleted on another device', async () => {
      await signIn({ ...EMPTY_RECORD, units: [unit('FIT2004')] });
      TestBed.inject(GradesService).update({ targetWam: 80 });
      TestBed.inject(GradesService).save.retry();
      await settle();
      http()
        .expectOne(forSaves)
        .flush(
          { message: 'User not found' },
          { status: 404, statusText: 'Not Found' }
        );
      await settle();
      expect(text('.notices')).toBe(
        'This account was deleted. Your marks are gone from this browser too.'
      );
      expect(text('.status')).toBe('');
      expect(page.textContent).not.toContain('FIT2004');
      expect(find('.units').inert).toBeTrue();
    });

    it('shows that they are loading, not that there are none', async () => {
      TestBed.inject(UserService).me().subscribe();
      http()
        .expectOne((request) => request.url.endsWith('/users/me'))
        .flush(account('b'));
      fixture.detectChanges();
      expect(page.querySelector('.units p-skeleton')).not.toBeNull();
      expect(getComputedStyle(find('.units')).animationDelay).toBe('0.4s');
      expect(text('.score')).not.toContain('0 finished');
      expect(page.querySelector('app-start-card')).toBeNull();
      http().expectOne(forSaves).flush({ version: 0, data: null });
      await settle(20);
      expect(page.querySelector('p-skeleton')).toBeNull();
      expect(page.querySelector('app-start-card')).not.toBeNull();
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
      await settle();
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
    expect(page.querySelector('.then')).not.toBeNull();
    show([
      unit('FIT2004', {
        guess: 80,
        tasks: [
          task({ weight: 100, mark: 70 }),
          task({ id: 2, outOf: 1, hurdle: 100 }),
        ],
      }),
    ]);
    expect(page.querySelector('.then')).toBeNull();
  });

  it('stops adding where it would stop reading', () => {
    show(Array.from({ length: 100 }, () => unit('FIT2004')));
    expect(page.querySelector('app-unit-search')).toBeNull();
    show([
      unit('FIT2004', { tasks: Array.from({ length: 49 }, () => task()) }),
    ]);
    expect(page.querySelector('app-unit-search')).not.toBeNull();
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
      const observer = jasmine.createSpyObj<IntersectionObserver>([
        'observe',
        'disconnect',
      ]);
      const watch = spyOn(window, 'IntersectionObserver').and.returnValue(
        observer
      );
      const second = TestBed.createComponent(GradesComponent);
      second.detectChanges();
      await second.whenStable();
      expect(observer.observe).toHaveBeenCalledOnceWith(
        second.nativeElement.querySelector('.wam dd')
      );
      const [report] = watch.calls.mostRecent().args;
      report(
        inView.map((isIntersecting) =>
          jasmine.createSpyObj<IntersectionObserverEntry>([], {
            isIntersecting,
          })
        ),
        observer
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

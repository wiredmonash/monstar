import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { GetUnitService } from '@features/units/get-unit.service';
import { IUnit } from '@features/units/unit.schema';
import { UserService } from '@features/users/user.service';
import { of, throwError } from 'rxjs';
import { EMPTY_RECORD, parseRecord } from './engine/grade-record';
import { GradeStore } from './grade.store';
import { GradesComponent } from './grades.component';

describe('GradesComponent', () => {
  let fixture: ComponentFixture<GradesComponent>;
  let page: HTMLElement;
  let units: jasmine.SpyObj<GetUnitService>;

  const find = <T extends HTMLElement = HTMLInputElement>(selector: string) =>
    page.querySelector<T>(selector)!;
  const text = (selector: string) =>
    find(selector).textContent!.replace(/\s+/g, ' ').trim();

  function enter(selector: string, value: string, event = 'change') {
    const input = find(selector);
    input.value = value;
    input.dispatchEvent(new Event(event));
    fixture.detectChanges();
  }

  /** Types in the unit search and presses Enter on the first match. */
  async function add(code: string) {
    enter('[role="combobox"]', code, 'input');
    await new Promise((done) => setTimeout(done, 250));
    fixture.detectChanges();
    find('[role="combobox"]').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter' })
    );
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.clear();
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
        provideRouter([]),
        { provide: GetUnitService, useValue: units },
      ],
    });
    fixture = TestBed.createComponent(GradesComponent);
    page = fixture.nativeElement;
    fixture.detectChanges();
    expect(find('.page').inert).toBeTrue();
    expect(find('.empty')).toBeNull();
    TestBed.inject(UserService)
      .validateSession()
      .subscribe({ error: () => {} });
    TestBed.inject(HttpTestingController)
      .expectOne((request) => request.url.endsWith('/users/validate'))
      .flush(null, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    expect(find('.page').inert).toBeFalse();
  });

  afterEach(() => localStorage.clear());

  it('counts a level 1 unit half', async () => {
    await add('FIT1045');
    enter('[aria-label="Final mark, FIT1045"]', '60');
    await add('FIT2004');
    enter('[aria-label="Final mark, FIT2004"]', '90');
    expect(text('.wam dd')).toBe('80.000');
    expect(text('.gpa dd')).toBe('3.000');
  });

  it('moves the WAM at once when a what-if slider moves', async () => {
    await add('FIT2004');
    enter('[aria-label="Final mark, FIT2004"]', '70');
    await add('FIT3155');
    enter('[aria-label="What if, FIT3155"]', '90', 'input');
    expect(text('.wam dd')).toBe('70.000 80.000');
    enter('[aria-label="What if, FIT3155"]', '50', 'input');
    expect(text('.wam dd')).toBe('70.000 60.000');
  });

  it('shows what the final needs, and finishes the unit with that mark', async () => {
    await add('FIT2004');
    const addTask = () => {
      find('.add').click();
      fixture.detectChanges();
    };
    addTask();
    enter('[aria-label="Weight, per cent"]', '50');
    enter('[aria-label="Mark"]', '70');
    addTask();
    expect(text('.needs ol')).toBe('HD89%D69%C49%P29%');

    enter('.task:nth-child(2) [aria-label="Mark"]', '69');
    expect(text('.grade')).toBe('D');
    expect(text('.wam dd')).toBe('70.000');
  });

  it('holds a mark inside its limits', async () => {
    await add('FIT2004');
    enter('[aria-label="Final mark, FIT2004"]', '700');
    expect(find('[aria-label="Final mark, FIT2004"]').value).toBe('100');
    enter('[aria-label="Final mark, FIT2004"]', '69.5');
    expect(find('[aria-label="Final mark, FIT2004"]').value).toBe('70');
    enter('[aria-label="Final mark, FIT2004"]', '100');
    expect(text('.wam dd')).toBe('100.000');
  });

  it('adds a typed code when the unit search is down', async () => {
    units.getUnitsFiltered.and.returnValue(throwError(() => new Error('down')));
    await add('fit1008');
    expect(text('.code')).toContain('FIT1008');
    expect(text('.code')).toContain('½');
    expect(text('.missing')).toBe('Not counted: add credit points');
  });

  it('asks for credit points the search did not give, and counts nothing until then', async () => {
    await add('FIT2099');
    enter('[aria-label="Final mark, FIT2099"]', '50');
    for (const creditPoints of [undefined, null, NaN, '6'] as unknown[]) {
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
      expect(text('.missing')).toBe('Not counted: add credit points');
      expect(page.querySelectorAll('.column').length).toBe(1);

      const field = '.settings label:nth-of-type(3) input';
      expect(find(field).value).toBe('');
      expect(find(field).getAttribute('aria-invalid')).toBe('true');
      enter(field, '6');
      expect(text('.wam dd')).toBe('70.000');
      expect(find('.missing')).toBeNull();
      expect(page.querySelectorAll('.column').length).toBe(2);
      find('.remove').click();
      fixture.detectChanges();
    }
  });

  it('asks for a level the search did not give', async () => {
    units.getUnitsFiltered.and.returnValue(
      of({
        total: 1,
        units: [
          { unitCode: 'fit2004', name: null, level: 'two', creditPoints: 6 },
        ] as unknown as IUnit[],
      })
    );
    await add('FIT2004');
    enter('[aria-label="Final mark, FIT2004"]', '90');
    expect(text('.missing')).toBe('Not counted: add level');
    expect(text('.wam dd')).toBe('–');
    enter('.settings label:nth-of-type(2) input', '2');
    expect(text('.wam dd')).toBe('90.000');
  });

  it('tells no match apart from a search that is down', async () => {
    const says = async (status: number) => {
      units.getUnitsFiltered.and.returnValue(
        throwError(() => new HttpErrorResponse({ status }))
      );
      enter('[role="combobox"]', 'zzzz' + status, 'input');
      await new Promise((done) => setTimeout(done, 250));
      fixture.detectChanges();
      return text('.panel');
    };
    expect(await says(404)).toContain('No match');
    expect(await says(500)).toContain('Unit search is down');
  });

  it('turns a missed hurdle into 45 NH', async () => {
    await add('FIT2004');
    find('.add').click();
    fixture.detectChanges();
    find('.hurdle').click();
    fixture.detectChanges();
    enter('[aria-label="Mark"]', '49');
    expect(text('.grade')).toBe('NH');
    expect(text('.wam dd')).toBe('45.000');
  });

  it('leaves an exempt unit out, and switches to the Malaysian scale', async () => {
    await add('FIT2004');
    enter('[aria-label="Final mark, FIT2004"]', '75');
    await add('FIT3155');
    enter('.settings select', 'CREDIT');
    expect(text('.wam dd')).toBe('75.000');
    find('.gpa button').click();
    fixture.detectChanges();
    expect(text('.gpa dd')).toBe('3.670');
  });

  it('can reset a slider before its unit has a what-if result', async () => {
    await add('FIT2004');
    for (const weight of ['40', '60']) {
      find('.add').click();
      fixture.detectChanges();
      enter('.task:last-child [aria-label="Weight, per cent"]', weight);
    }
    enter('.task .what-if', '80', 'input');
    find('.reset').click();
    fixture.detectChanges();
    expect(find('.reset')).toBeNull();
    expect(find('.task .what-if').classList).toContain('unset');

    // A mark takes the place of the slider, so there is nothing to reset
    enter('.task .what-if', '80', 'input');
    enter('.task [aria-label="Mark"]', '50');
    expect(find('.reset')).toBeNull();
  });

  it('clears, undoes, and imports a file', async () => {
    await add('FIT2004');
    enter('[aria-label="Final mark, FIT2004"]', '70');
    const saved = localStorage.getItem('gradeRecord')!;
    find('[title="Clear"]').click();
    fixture.detectChanges();
    expect(text('.wam dd')).toBe('–');
    find('.undo button').click();
    fixture.detectChanges();
    expect(text('.wam dd')).toBe('70.000');

    const importFile = async (content: string) => {
      const files = new DataTransfer();
      files.items.add(new File([content], 'grades.json'));
      const input = find('input[type="file"]');
      input.files = files.files;
      input.dispatchEvent(new Event('change'));
      // The page empties the input once it has read the file
      while (input.files?.length) {
        await new Promise((done) => setTimeout(done, 5));
      }
      fixture.detectChanges();
    };
    await importFile('{}');
    expect(text('.alerts')).toContain('not a MonSTAR grades file');
    expect(text('.wam dd')).toBe('70.000');
    await importFile(saved.replace('"mark":70', '"mark":88'));
    expect(text('.wam dd')).toBe('88.000');
    expect(text('.alerts')).toBe('');
  });

  it('solves for the target WAM', async () => {
    await add('FIT2004');
    enter('[aria-label="Final mark, FIT2004"]', '70');
    enter('.later input', '1');
    enter('.goal input', '75');
    expect(text('.answer')).toBe('80 average over 1 unit to come');
    enter('.goal input', '90');
    expect(text('.answer')).toBe('Out of reach. 85 at most');
  });

  it('offers a record entered signed out, and keeps it on request', async () => {
    expect(text('.empty')).toContain('or sign in to see yours');
    await add('FIT2004');
    expect(find('.claim')).toBeNull();
    TestBed.inject(UserService).me().subscribe();
    TestBed.inject(HttpTestingController)
      .expectOne((request) => request.url.endsWith('/users/me'))
      .flush({ _id: 'a' });
    fixture.detectChanges();
    find('.claim button').click();
    fixture.detectChanges();
    expect(find('.claim')).toBeNull();
    expect(localStorage.getItem('gradeRecord')).toBeNull();
    find('[title="Clear"]').click();
    fixture.detectChanges();
    expect(text('.empty')).toBe('Add a unit to start.');
  });

  it('has nothing to reset once marks replace the unit slider', () => {
    const store = TestBed.inject(GradeStore);
    store.addUnit({ code: 'FIT2004', name: '', level: 2, creditPoints: 6 });
    const [unit] = store.record().units;
    store.updateUnit({ ...unit, guess: 80 });
    fixture.detectChanges();
    expect(find('.reset')).not.toBeNull();
    const task = { name: '', outOf: 100, hurdle: null, guess: null };
    store.updateUnit({
      ...unit,
      guess: 80,
      tasks: [
        { ...task, id: 1, weight: 100, mark: 70 },
        { ...task, id: 2, weight: 0, mark: null, outOf: 1, hurdle: 100 },
      ],
    });
    fixture.detectChanges();
    expect(find('.unit .what-if')).toBeNull();
    expect(find('.reset')).toBeNull();
  });

  it('stops adding where it would stop reading', () => {
    const task = {
      name: '',
      weight: 0,
      mark: null,
      outOf: 100,
      hurdle: null,
      guess: null,
    };
    const unit = {
      code: 'FIT2004',
      name: '',
      level: 2,
      creditPoints: 6,
      tasks: [],
      mark: null,
      outcome: null,
      guess: null,
    };
    const show = (units: object[]) => {
      TestBed.inject(GradeStore).replace(
        parseRecord(JSON.stringify({ ...EMPTY_RECORD, units }))
      );
      fixture.detectChanges();
    };
    show(Array.from({ length: 200 }, () => unit));
    expect(find('app-unit-search')).toBeNull();
    show([{ ...unit, tasks: Array.from({ length: 199 }, () => task) }]);
    expect(find('app-unit-search')).not.toBeNull();
    find('.summary').click();
    fixture.detectChanges();
    for (let i = 0; i < 2; i++) {
      find('.add').click();
      fixture.detectChanges();
    }
    expect(page.querySelectorAll('.task').length).toBe(200);
  });

  describe('with two changes in one call of the observer', () => {
    /** Whether the small copy of the WAM shows after these changes. */
    async function copyShows(...inView: boolean[]) {
      await add('FIT2004');
      enter('[aria-label="Final mark, FIT2004"]', '90');
      let report!: IntersectionObserverCallback;
      spyOn(window, 'IntersectionObserver').and.callFake(function (
        callback: IntersectionObserverCallback
      ) {
        report = callback;
        return { observe: () => {}, disconnect: () => {} };
      } as never);
      const second = TestBed.createComponent(GradesComponent);
      second.detectChanges();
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

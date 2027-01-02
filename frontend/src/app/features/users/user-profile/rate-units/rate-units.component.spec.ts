import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AutoSaveService } from '@features/auto-save/auto-save.service';
import { EMPTY_RECORD } from '@features/grades/engine/grade-record';
import {
  GradeRecord,
  RecordUnit,
} from '@features/grades/engine/grade-record.types';
import { IReviewFullyPopulated } from '@features/reviews/review.schema';
import { IUser } from '@features/users/user.schema';
import { UserService } from '@features/users/user.service';
import { MessageService } from 'primeng/api';
import { RateUnitsComponent } from './rate-units.component';

describe('RateUnitsComponent', () => {
  const data = signal<GradeRecord | null>(null);
  let fixture: ComponentFixture<RateUnitsComponent>;
  let http: HttpTestingController;

  const finish = (...units: Partial<RecordUnit>[]) =>
    data.set({
      ...EMPTY_RECORD,
      units: units.map((unit) => ({
        id: crypto.randomUUID(),
        code: 'FIT1045',
        name: 'A unit',
        level: 1,
        creditPoints: 6,
        tasks: [],
        mark: 70,
        outcome: null,
        guess: null,
        ...unit,
      })),
    });
  const review = (unitCode: string, overallRating: number) =>
    ({ unit: { unitCode }, overallRating }) as IReviewFullyPopulated;

  const signIn = (quickRatings?: IUser['quickRatings']) => {
    TestBed.inject(UserService).checkSession();
    http
      .expectOne(({ url }) => url.endsWith('/users/validate'))
      .flush({ data: { _id: 'u1', quickRatings } });
  };
  const open = (reviews: IReviewFullyPopulated[] = [], showFinished = true) => {
    fixture = TestBed.createComponent(RateUnitsComponent);
    document.body.append(page());
    fixture.componentRef.setInput('reviews', reviews);
    fixture.componentRef.setInput('showFinished', showFinished);
    fixture.detectChanges();
  };

  const page = () => fixture.nativeElement as HTMLElement;
  const rows = () => Array.from(page().querySelectorAll('li:not([role])'));
  const row = (code: string) => {
    const found = rows().find(({ textContent }) => textContent?.includes(code));
    if (!found) throw new Error(`No ${code}`);
    return found;
  };
  const list = () =>
    rows().map((unit) =>
      [
        unit.querySelector('b')?.textContent,
        unit.querySelector('p, small')?.textContent?.trim(),
        unit.querySelector('input')?.ariaValueText ??
          unit.querySelector('[role=img]')?.ariaLabel,
      ].join(' | ')
    );
  const rate = (code: string, stars: number) => {
    const range = row(code).querySelector('input')!;
    range.valueAsNumber = stars;
    range.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const saved = (code: string, stars: number) => {
    const request = http.expectOne(({ url }) =>
      url.endsWith(`/reviews/${code}/quick-rating`)
    );
    expect(request.request.body).toEqual({ stars });
    request.flush({ quickRatings: [] });
    fixture.detectChanges();
  };
  const search = async (query: string) => {
    const box = page().querySelector<HTMLInputElement>('[role=combobox]')!;
    box.value = query;
    box.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await new Promise((done) => setTimeout(done, 250));
    return {
      request: http.expectOne(({ url }) => url.endsWith('/units/filter')),
      press: async (key: string) => {
        box.dispatchEvent(new KeyboardEvent('keydown', { key }));
        fixture.detectChanges();
        await fixture.whenStable();
      },
    };
  };

  beforeEach(() => {
    localStorage.clear();
    data.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        MessageService,
        { provide: AutoSaveService, useValue: { open: () => ({ data }) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists finished and rated units by level, each with its stars', () => {
    finish(
      { code: 'FIT2004', name: 'Algorithms' },
      { code: 'MAT1830', name: 'Discrete maths' },
      { code: 'FIT1045', name: 'Programming' }
    );
    signIn({ fit1045: 4, fit2099: 2.5 });
    open([review('mat1830', 3.4)]);
    expect(list()).toEqual([
      'FIT1045 | Write the full review | 4 out of 5',
      'MAT1830 | Your full review | You gave it 3.4 of 5',
      'FIT2004 | Algorithms | Not rated',
      'FIT2099 | Write the full review | 2.5 out of 5',
    ]);
  });

  it('saves the stars on a row, and takes them away again', () => {
    finish({ code: 'FIT1045', name: 'Programming' }, { code: 'FIT2004' });
    signIn();
    open();
    rate('FIT1045', 3.5);
    saved('fit1045', 3.5);
    expect(list()).toEqual([
      'FIT1045 | Write the full review | 3.5 out of 5',
      'FIT2004 | A unit | Not rated',
    ]);
    expect(row('FIT1045').querySelector('a')?.getAttribute('href')).toBe(
      '/unit/fit1045/review'
    );

    row('FIT1045').querySelector('button')?.click();
    saved('fit1045', 0);
    expect(list()[0]).toBe('FIT1045 | Programming | Not rated');
  });

  it('fills the stars like the review card, and frees them with the review', () => {
    finish({ code: 'FIT1045' });
    signIn();
    open([review('fit1045', 3.4)]);
    const stars = Array.from(page().querySelectorAll('[role=img] i')).map(
      (star) => star.className.replace('bi bi-star', '')
    );
    expect(stars).toEqual(['-fill', '-fill', '-fill', '-half', '']);
    expect(page().querySelector('li input')).toBeNull();

    fixture.componentRef.setInput('reviews', []);
    fixture.detectChanges();
    expect(list()).toEqual(['FIT1045 | A unit | Not rated']);
  });

  it('has one row per unit the student took to the end', () => {
    finish(
      { code: 'FIT1045', mark: 40 },
      { code: 'FIT1045', mark: 65 },
      { code: 'FIT2004', mark: null, outcome: 'NH' },
      { code: 'FIT3045', mark: null, outcome: 'PGO' },
      { code: 'FIT2100', mark: null },
      { code: 'FIT2102', mark: null, guess: 80 },
      { code: 'FIT1008', mark: null, outcome: 'CREDIT' },
      { code: 'FIT1058', mark: null, outcome: 'WDN' },
      { code: 'FIT1059', mark: null, outcome: 'WN' },
      { code: 'ABC1234', name: '' }
    );
    signIn();
    open();
    expect(list().map((unit) => unit.slice(0, 7))).toEqual([
      'FIT1045',
      'FIT2004',
      'FIT3045',
    ]);
  });

  it('leaves the finished units out when the marks came too late', () => {
    finish({ code: 'FIT1045' }, { code: 'FIT2004' });
    signIn({ fit1045: 4 });
    open([], false);
    expect(list()).toEqual(['FIT1045 | Write the full review | 4 out of 5']);
  });

  it('puts a unit from the search on top, ready for its stars', async () => {
    finish({ code: 'FIT1045', name: 'Programming' }, { code: 'FIT2004' });
    signIn();
    open();
    const pick = async (unitCode: string, name: string) => {
      const { request, press } = await search(unitCode);
      request.flush({ total: 1, units: [{ unitCode, name }] });
      fixture.detectChanges();
      await press('Enter');
      expect(document.activeElement).toBe(rows()[0].querySelector('input'));
    };
    await pick('nur1110', 'Nursing');
    await pick('fit2004', 'Algorithms');
    expect(list()).toEqual([
      'FIT2004 | A unit | Not rated',
      'NUR1110 | Nursing | Not rated',
      'FIT1045 | Programming | Not rated',
    ]);
  });

  it('offers no unit that MonSTAR does not have', async () => {
    signIn();
    open();
    const { request, press } = await search('FIT9999');
    request.flush(null, { status: 404, statusText: 'Not found' });
    fixture.detectChanges();
    await press('Enter');
    expect(page().querySelector('[role=status]')?.textContent?.trim()).toBe(
      'No match.'
    );
    expect(list()).toEqual([]);
  });

  it('scrolls to the list for a student who comes from the calculator', async () => {
    const scroll = spyOn(Element.prototype, 'scrollIntoView');
    signIn();
    open();
    await fixture.whenStable();
    expect(scroll).not.toHaveBeenCalled();

    TestBed.inject(Location).replaceState('/user/ann', '', { rate: true });
    open();
    await fixture.whenStable();
    expect(scroll.calls.mostRecent().object).toBe(page());
  });
});

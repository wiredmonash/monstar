import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, Subject, throwError } from 'rxjs';
import { GetUnitService } from '../../get-unit.service';
import { IUnitDeeplyPopulated } from '../../unit.schema';
import { TakeTwoComponent } from './take-two.component';

type Answer = Observable<Partial<IUnitDeeplyPopulated>>;

describe('TakeTwoComponent', () => {
  const older = (
    unitCode: string,
    reviews: number,
    avgOverallRating = 0,
    quickRatings: number[] = []
  ): Answer =>
    of({
      unitCode,
      name: `Unit ${unitCode}`,
      reviews: Array(reviews).fill({}),
      avgOverallRating,
      quickRatings,
    });

  const draw = async (answers: Record<string, Answer>) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: GetUnitService,
          useValue: { getByUnitcode: (code: string) => answers[code] },
        },
      ],
    });
    const fixture = TestBed.createComponent(TakeTwoComponent);
    fixture.componentRef.setInput('unit', {
      unitCode: 'fit3234',
      name: 'Data structures and algorithms 2',
    });
    fixture.componentRef.setInput('older', Object.keys(answers));
    fixture.autoDetectChanges();
    await fixture.whenStable();
    const page: HTMLElement = fixture.nativeElement;
    const texts = (selector: string) =>
      Array.from(page.querySelectorAll(selector), (element) =>
        element.textContent?.replace(/\s+/g, ' ').trim()
      );
    return { page, texts };
  };

  it('offers the reviews of the older unit', async () => {
    const { page, texts } = await draw({ fit2004: older('fit2004', 9, 4) });

    expect(texts('h2')).toEqual(['FIT3234 took over from FIT2004']);
    expect(texts('dd > *')).toEqual([
      'FIT2004',
      'Unit fit2004',
      '4.0 from 9 reviews',
      'FIT3234',
      'Data structures and algorithms 2',
      'No reviews yet',
    ]);
    expect(texts('h2 + p')).toEqual([
      'Nobody has reviewed it yet, but FIT2004 has 9 reviews.',
    ]);
    expect(texts('.read')).toEqual(['Read the reviews of FIT2004']);
    expect(page.querySelector('.read')?.getAttribute('href')).toBe(
      '/unit/fit2004'
    );
  });

  it('lists several older units with a link each', async () => {
    const { page, texts } = await draw({
      fit1008: older('fit1008', 1, 4.4),
      fit1054: older('fit1054', 0),
    });

    expect(texts('h2')).toEqual(['FIT3234 took over from FIT1008 and FIT1054']);
    expect(texts('.one-of-several > *')).toEqual([
      'FIT1008',
      '4.4 from 1 review',
      'FIT1054',
      'No reviews',
    ]);
    expect(texts('h2 + p')).toEqual([
      'Nobody has reviewed it yet, but the older units have 1 review.',
    ]);
    expect(
      Array.from(page.querySelectorAll('a'), (link) =>
        link.getAttribute('href')
      )
    ).toEqual(['/unit/fit1008', '/unit/fit1054']);
  });

  it('tells the ratings of the older units from their reviews', async () => {
    const { texts } = await draw({
      fit1008: older('fit1008', 1, 5, [4, 3]),
      fit1054: older('fit1054', 0, 0, [2]),
    });

    expect(texts('.one-of-several > span')).toEqual([
      '4.0 from 3 ratings, 1 review',
      '2.0 from 1 rating',
    ]);
    expect(texts('h2 + p')).toEqual([
      'Nobody has reviewed it yet, but the older units have 1 review.',
    ]);
  });

  it('says so when nobody reviewed the older unit either', async () => {
    const { texts } = await draw({ bex5200: older('bex5200', 0, 0, [4]) });

    expect(texts('h2 + p')).toEqual([
      'Nobody has reviewed either of them yet.',
    ]);
    expect(texts('.read')).toEqual([]);
  });

  it('keeps the links while the older unit loads, and if it cannot', async () => {
    const loading = await draw({ fit2004: new Subject() });
    expect(loading.texts('dl a')).toEqual(['FIT2004']);
    expect(loading.texts('h2 + *')).toEqual([]);

    TestBed.resetTestingModule();
    const failed = await draw({ fit2004: throwError(() => new Error('500')) });
    expect(failed.texts('dl a')).toEqual(['FIT2004']);
    expect(failed.texts('h2 + *')).toEqual([]);
  });
});

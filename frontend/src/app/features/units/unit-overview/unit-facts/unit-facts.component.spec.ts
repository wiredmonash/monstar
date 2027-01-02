import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ViewportService } from '@shared/viewport.service';
import { IUnitDeeplyPopulated } from '../../unit.schema';
import { UnitFactsComponent } from './unit-facts.component';

describe('UnitFactsComponent', () => {
  const draw = (fields: Partial<IUnitDeeplyPopulated> = {}) => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    TestBed.inject(ViewportService).type.set('desktop');
    const fixture = TestBed.createComponent(UnitFactsComponent);
    fixture.componentRef.setInput('unit', {
      unitCode: 'fit2094',
      creditPoints: 6,
      handbookYear: 2027,
      assessments: [
        { name: 'Essay', type: 'written', weight: 40, hurdle: null },
        { name: 'Plan', type: 'written', weight: 0, hurdle: 'competency' },
        { name: 'Exam', type: 'examination', weight: 60, hurdle: null },
      ],
      requisites: {
        prerequisites: [{ NumReq: 1, units: ['FIT1045', 'FIT1048'] }],
      },
      knownPrerequisites: ['fit1045'],
      ...fields,
    });
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    const texts = (selector: string) =>
      Array.from(page.querySelectorAll(selector), (element) =>
        element.textContent?.replace(/\s+/g, ' ').trim()
      );
    return { fixture, page, texts };
  };

  it('draws every task as wide as its marks, and lists them all', () => {
    const { page, texts } = draw();

    expect(
      Array.from(
        page.querySelectorAll<HTMLElement>('.bar > div'),
        ({ className, style }) => `${className} ${style.flexGrow}`
      )
    ).toEqual(['exam 60', 'writing 40']);
    expect(texts('li span')).toEqual(['Exam', 'Essay', 'Plan hurdle']);
    expect(texts('li b')).toEqual(['60%', '40%', '0%']);
  });

  it('links the units that have a page, and the handbook', () => {
    const { page, texts } = draw();

    expect(texts('dd')).toEqual([
      'Not taught in 2027',
      'One of FIT1045 FIT1048',
    ]);
    expect(
      Array.from(page.querySelectorAll('a'), (link) =>
        link.getAttribute('href')
      )
    ).toEqual([
      '/unit/fit1045',
      'https://handbook.monash.edu/2027/units/fit2094',
    ]);
  });

  it('folds everything but the marks on a phone', () => {
    const { fixture, page } = draw();
    const isOpen = () => page.querySelector('details')?.open;
    const { type } = TestBed.inject(ViewportService);

    expect(isOpen()).toBeTrue();
    type.set('mobile');
    fixture.detectChanges();
    expect(isOpen()).toBeFalse();
  });

  it('shows no marks when the handbook has none', () => {
    const { texts } = draw({ assessments: [] });

    expect(texts('h2')).toEqual([]);
    expect(texts('dt')).toEqual(['Runs in', 'Prerequisites']);
  });
});

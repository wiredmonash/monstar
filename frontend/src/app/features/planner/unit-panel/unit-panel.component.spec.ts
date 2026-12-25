import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { catalogueOf, rawUnit } from '../engine/testing';
import { PlannerStore } from '../planner.store';
import { UnitPanelComponent } from './unit-panel.component';

describe('UnitPanelComponent', () => {
  let fixture: ComponentFixture<UnitPanelComponent>;
  let fetchSpy: jasmine.Spy;
  /** Codes whose written rules were asked for */
  const asked = () =>
    fetchSpy.calls
      .allArgs()
      .map(([url]) => /planner\/(\w+)\/written-rules$/.exec(url)?.[1])
      .filter(Boolean);

  beforeEach(() => {
    localStorage.removeItem('monstar.planner');
    fetchSpy = spyOn(window, 'fetch').and.returnValue(
      new Promise(() => undefined)
    );
    TestBed.configureTestingModule({
      imports: [UnitPanelComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        PlannerStore,
      ],
    });
    TestBed.inject(PlannerStore).catalogue.set(
      catalogueOf(
        rawUnit('AAA1001'),
        rawUnit('AAA2001', { written: true }),
        rawUnit('AAA2002', {
          prerequisites: [{ need: 1, units: ['AAA1001'], loosened: true }],
        })
      )
    );
    fixture = TestBed.createComponent(UnitPanelComponent);
  });

  afterEach(() => localStorage.removeItem('monstar.planner'));

  const show = async (code: string) => {
    fixture.componentRef.setInput('code', code);
    fixture.detectChanges();
    // Past the reply, which only takes microtasks
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };
  const rulesIn = (panel: HTMLElement) =>
    Array.from(panel.querySelectorAll('.written'), (rule) => rule.textContent);

  it('shows written rules as text, with a link to the handbook', async () => {
    const rule = 'WAM of 70 <img src=x onerror=alert(1)>';
    fetchSpy.and.resolveTo({ ok: true, json: async () => [rule, 'Ask first'] });

    const panel = await show('AAA2001');

    expect(asked()).toEqual(['AAA2001']);
    expect(rulesIn(panel)).toEqual([rule, 'Ask first']);
    expect(panel.querySelector('img')).toBeNull();
    expect(panel.querySelector('h3 a')!.getAttribute('href')).toBe(
      'https://handbook.monash.edu/2027/units/AAA2001'
    );
  });

  it('keeps the link when the text does not load', async () => {
    fetchSpy.and.resolveTo({ ok: false, status: 500 });

    const panel = await show('AAA2001');

    expect(rulesIn(panel)).toEqual([]);
    expect(panel.querySelector('h3 a')).not.toBeNull();
  });

  it('asks for nothing and shows nothing for a unit without them', async () => {
    const panel = await show('AAA1001');

    expect(asked()).toEqual([]);
    expect(panel.textContent).not.toContain('Written rules');
  });

  it('says that a loosened group is the least the handbook asks for', async () => {
    expect((await show('AAA2002')).textContent).toMatch(/at least\s+1 of/);
  });
});

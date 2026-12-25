import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { addUnit, emptyPlan } from './engine/edit';
import { catalogueOf, rawUnit } from './engine/testing';
import { PlannerComponent } from './planner.component';

describe('PlannerComponent', () => {
  let fixture: ComponentFixture<PlannerComponent>;

  beforeEach(() => {
    localStorage.removeItem('monstar.planner');
    spyOn(window, 'fetch').and.returnValue(new Promise(() => undefined));
    TestBed.configureTestingModule({
      imports: [PlannerComponent, NoopAnimationsModule],
      providers: [provideRouter([])],
    });
    fixture = TestBed.createComponent(PlannerComponent);
    fixture.componentInstance.store.catalogue.set(
      catalogueOf(
        rawUnit('AAA1001'),
        rawUnit('AAA1002', { permission: true }),
        rawUnit('AAA1003', {
          prerequisites: [{ need: 1, units: ['AAA9999'] }],
        }),
        rawUnit('AAA2001', {
          prerequisites: [{ need: 1, units: ['AAA1001'] }],
        }),
        rawUnit('AAA2002', { written: true }),
        rawUnit('AAA2003', {
          prerequisites: [{ need: 1, units: ['AAA1001'], loosened: true }],
        })
      )
    );
  });

  afterEach(() => localStorage.removeItem('monstar.planner'));

  /** What the page says about AAA1001 in 2027S1 with one more unit */
  const verdict = (code?: string, place?: string) => {
    let plan = addUnit(emptyPlan(2027), 'AAA1001', '2027S1');
    if (code) plan = addUnit(plan, code, place);
    fixture.componentInstance.store.update(() => plan);
    fixture.detectChanges();
    const summary: HTMLElement =
      fixture.nativeElement.querySelector('.summary');
    return {
      green: !!summary.querySelector('.ok'),
      text: summary.textContent!.replace(/\s+/g, ' ').trim(),
    };
  };

  it('is green only when nothing is broken, unsure or unplaced', () => {
    expect(verdict().green).toBeTrue();
    expect(verdict('AAA2001', '2027S2').green).toBeTrue();
    expect(verdict('AAA2001', 'waiting').green).toBeFalse();

    const broken = verdict('AAA2001', '2027S1');
    expect(broken.green).toBeFalse();
    expect(broken.text).toContain('1 problem');

    // Needs permission, a prerequisite that has left the handbook, a rule that
    // is only text, and a rule that is stricter than the data
    for (const code of ['AAA1002', 'AAA1003', 'AAA2002', 'AAA2003']) {
      const unsure = verdict(code, '2027S2');
      expect(unsure.green).toBeFalse();
      expect(unsure.text).toContain('1 to check');
    }
  });

  it('says which rules it does not check', () => {
    expect(verdict().text).toContain('Fits the rules we have');
    const note = fixture.nativeElement.querySelector('.note').textContent;
    expect(note).toContain('course requirements');
    expect(note).toContain('minimum WAM');
  });
});

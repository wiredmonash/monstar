import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { StudentSaves } from '@features/saves/student-saves.service';
import { EMPTY_RECORD, GradeRecord, parseRecord } from '../engine/grade-record';
import { GradesSummaryComponent } from './grades-summary.component';

describe('GradesSummaryComponent', () => {
  const data = signal<GradeRecord | null>(null);
  const moved = signal(false);
  let undoMove: jasmine.Spy;

  const unit = {
    id: 1,
    code: 'FIT2004',
    name: '',
    level: 2,
    creditPoints: 6,
    tasks: [],
    mark: 71,
    outcome: null,
    guess: null,
  };
  const save = (units: object[]) =>
    data.set(parseRecord(JSON.stringify({ ...EMPTY_RECORD, units })));

  function render() {
    const fixture = TestBed.createComponent(GradesSummaryComponent);
    fixture.detectChanges();
    const link = (fixture.nativeElement as HTMLElement).querySelector('a')!;
    return {
      href: link.getAttribute('href'),
      text: link.textContent!.replace(/\s+/g, ' ').trim(),
    };
  }

  beforeEach(() => {
    data.set(null);
    moved.set(false);
    undoMove = jasmine.createSpy('undoMove');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: StudentSaves,
          useValue: { open: () => ({ data, moved, undoMove }) },
        },
      ],
    });
  });

  it('links to the calculator while no marks are known', () => {
    expect(render()).toEqual({ href: '/grades', text: 'Grade Calculator' });
  });

  it('shows the scores without the what-ifs, and who can see them', () => {
    save([unit, { ...unit, id: 2, mark: null, guess: 95 }]);
    const { text } = render();
    expect(text).toContain('WAM 71.000');
    expect(text).toContain('GPA 3.000');
    expect(text).toContain('Only you can see this');
  });

  it('shows no score of marks that came from this browser, but an undo', () => {
    save([unit]);
    moved.set(true);
    const fixture = TestBed.createComponent(GradesSummaryComponent);
    fixture.detectChanges();
    const card = fixture.nativeElement as HTMLElement;
    expect(card.textContent).toContain('Not yours?');
    expect(card.textContent).not.toContain('71');
    card.querySelector('button')!.click();
    expect(undoMove).toHaveBeenCalledTimes(1);
  });
});

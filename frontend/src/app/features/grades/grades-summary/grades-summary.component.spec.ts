import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AccountSyncService } from '@features/account-sync/account-sync.service';
import { EMPTY_RECORD, GradeRecord, parseRecord } from '../engine/grade-record';
import { GradesSummaryComponent } from './grades-summary.component';

describe('GradesSummaryComponent', () => {
  const data = signal<GradeRecord | null>(null);

  const unit = {
    id: crypto.randomUUID(),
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
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AccountSyncService, useValue: { open: () => ({ data }) } },
      ],
    });
  });

  it('links to the calculator while no marks are known', () => {
    expect(render()).toEqual({ href: '/grades', text: 'Grade Calculator' });
  });

  it('shows the scores without the what-ifs, and who can see them', () => {
    save([unit, { ...unit, id: crypto.randomUUID(), mark: null, guess: 95 }]);
    const { text } = render();
    expect(text).toContain('WAM 71.000');
    expect(text).toContain('GPA 3.000');
    expect(text).toContain('Only you can see this');
  });
});

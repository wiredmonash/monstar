import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { IUser } from '@features/users/user.schema';
import { UserService } from '@features/users/user.service';
import { BehaviorSubject } from 'rxjs';
import { GradeStore } from '../grade.store';
import { GradesSummaryComponent } from './grades-summary.component';

describe('GradesSummaryComponent', () => {
  const currentUser$ = new BehaviorSubject<IUser | null>(null);
  const sessionAnswered$ = new BehaviorSubject(true);
  const signIn = (id: string | null) =>
    currentUser$.next(id === null ? null : ({ _id: id } as IUser));

  beforeEach(() => {
    localStorage.clear();
    signIn('a');
    configure();
  });
  afterEach(() => localStorage.clear());

  function configure() {
    TestBed.configureTestingModule({
      imports: [GradesSummaryComponent],
      providers: [
        provideRouter([]),
        { provide: UserService, useValue: { currentUser$, sessionAnswered$ } },
      ],
    });
  }

  function render() {
    const fixture = TestBed.createComponent(GradesSummaryComponent);
    fixture.detectChanges();
    const link = (fixture.nativeElement as HTMLElement).querySelector('a')!;
    return {
      href: link.getAttribute('href'),
      text: link.textContent!.replace(/\s+/g, ' ').trim(),
    };
  }

  it('links to an empty calculator', () => {
    expect(render()).toEqual({ href: '/grades', text: 'Grade Calculator' });
  });

  it('shows the scores this device holds, without the what-ifs', () => {
    const store = TestBed.inject(GradeStore);
    const unit = { code: 'FIT2004', name: '', level: 2, creditPoints: 6 };
    store.addUnit(unit);
    store.updateUnit({ ...store.record().units[0], guess: 95 });
    store.addUnit(unit);
    store.updateUnit({ ...store.record().units[0], mark: 71 });
    expect(render().text).toBe('WAM 71.000GPA 3.000');

    signIn('b');
    expect(render().text).toBe('Grade Calculator');
    signIn('a');
    expect(render().text).toBe('WAM 71.000GPA 3.000');
  });

  it('shows no scores until the session check has ended', () => {
    const store = TestBed.inject(GradeStore);
    store.addUnit({ code: 'FIT2004', name: '', level: 2, creditPoints: 6 });
    store.updateUnit({ ...store.record().units[0], mark: 71 });

    TestBed.resetTestingModule();
    configure();
    sessionAnswered$.next(false);
    expect(render().text).toBe('Grade Calculator');
    sessionAnswered$.next(true);
    expect(render().text).toBe('WAM 71.000GPA 3.000');
  });

  it('does not show scores entered signed out until the account edits them', () => {
    signIn(null);
    const store = TestBed.inject(GradeStore);
    store.addUnit({ code: 'FIT2004', name: '', level: 2, creditPoints: 6 });
    store.updateUnit({ ...store.record().units[0], mark: 71 });
    signIn('a');
    expect(render().text).toBe('Grade Calculator');
    store.updateUnit({ ...store.record().units[0], mark: 72 });
    expect(render().text).toBe('WAM 72.000GPA 3.000');
  });
});

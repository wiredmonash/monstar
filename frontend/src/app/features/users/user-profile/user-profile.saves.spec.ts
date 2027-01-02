import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { fakeAsync, flush, TestBed, tick } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { GradesSummaryComponent } from '@features/grades/grades-summary/grades-summary.component';
import { ReviewService } from '@features/reviews/review.service';
import { AutoSaveService } from '@features/auto-save/auto-save.service';
import { MessageService } from 'primeng/api';
import { firstValueFrom, of, Subject, throwError } from 'rxjs';
import { IUser } from '../user.schema';
import { UserService } from '../user.service';
import { UserProfileComponent } from './user-profile.component';

describe('UserProfileComponent and unsaved marks', () => {
  const setUp = () => {
    const saves = jasmine.createSpyObj<AutoSaveService>('AutoSaveService', {
      flush: Promise.resolve(true),
      forget: undefined,
    });
    const users = jasmine.createSpyObj<UserService>(
      'UserService',
      {
        getId: 'ann',
        logout: of({ message: '' }),
        deleteAccount: of({ message: '' }),
      },
      {
        currentUser$: of(null),
        currentUserValue: null,
        sessionAnswered$: of(true),
      }
    );
    const messages = jasmine.createSpyObj('MessageService', ['add']);
    const navigate = jasmine.createSpy('navigate');
    TestBed.configureTestingModule({
      providers: [
        { provide: AutoSaveService, useValue: saves },
        { provide: UserService, useValue: users },
        { provide: MessageService, useValue: messages },
        { provide: ReviewService, useValue: {} },
        { provide: Router, useValue: { navigate } },
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(convertToParamMap({})) },
        },
      ],
    });
    const profile = TestBed.runInInjectionContext(
      () => new UserProfileComponent()
    );
    return { saves, users, messages, navigate, profile };
  };

  it('saves first, then signs out and clears this browser', async () => {
    const { saves, users, profile } = setUp();
    await profile.logout();
    expect(saves.flush).toHaveBeenCalledBefore(users.logout);
    expect(saves.forget).toHaveBeenCalledOnceWith('ann');
  });

  it('clears this browser if the session turns out to be over', async () => {
    const { saves, users, profile } = setUp();
    users.logout.and.returnValue(throwError(() => new Error('401')));
    await profile.logout();
    expect(saves.forget).toHaveBeenCalledOnceWith('ann');
  });

  it('goes home only once this browser has forgotten the student', fakeAsync(() => {
    const { saves, navigate, profile } = setUp();
    for (const leave of [
      () => void profile.logout(),
      () => profile.deleteAccount(),
    ]) {
      const forgotten = new Subject<void>();
      saves.forget.and.returnValue(firstValueFrom(forgotten));
      navigate.calls.reset();

      leave();
      tick();
      expect(navigate).not.toHaveBeenCalled();

      forgotten.next();
      tick();
      expect(navigate).toHaveBeenCalledOnceWith(['/']);
    }
  }));

  it('asks before it signs out with unsaved changes', async () => {
    jasmine.clock().install();
    const { saves, users, messages, profile } = setUp();
    saves.flush.and.resolveTo(false);
    await profile.logout();
    expect(users.logout).not.toHaveBeenCalled();
    expect(saves.forget).not.toHaveBeenCalled();
    expect(messages.add).toHaveBeenCalledTimes(1);

    jasmine.clock().tick(1000);
    await profile.logout();
    expect(users.logout).toHaveBeenCalledTimes(1);
    expect(saves.forget).toHaveBeenCalledOnceWith('ann');
    jasmine.clock().uninstall();
  });

  it('does not take a double click for a yes', async () => {
    const { saves, users, profile } = setUp();
    saves.flush.and.resolveTo(false);
    await Promise.all([profile.logout(), profile.logout()]);
    await profile.logout();
    expect(users.logout).not.toHaveBeenCalled();
    expect(saves.forget).not.toHaveBeenCalled();
  });

  it('leaves an account alone that signed in while it was saving', async () => {
    const { saves, users, profile } = setUp();
    users.getId.and.returnValues('ann', 'bob');
    await profile.logout();
    expect(users.logout).not.toHaveBeenCalled();
    expect(saves.forget).not.toHaveBeenCalled();
  });

  it('leaves it alone too when told to lose the changes', async () => {
    jasmine.clock().install();
    const { saves, users, profile } = setUp();
    saves.flush.and.resolveTo(false);
    await profile.logout();
    jasmine.clock().tick(1000);
    users.getId.and.returnValues('ann', 'bob');
    await profile.logout();
    expect(users.logout).not.toHaveBeenCalled();
    expect(saves.forget).toHaveBeenCalledOnceWith('ann');
    jasmine.clock().uninstall();
  });

  it('clears this browser only once the account is deleted', () => {
    const { saves, users, profile } = setUp();
    users.deleteAccount.and.returnValue(throwError(() => new Error()));
    profile.deleteAccount();
    expect(saves.forget).not.toHaveBeenCalled();

    users.deleteAccount.and.returnValue(of({ message: '' }));
    profile.deleteAccount();
    expect(saves.forget).toHaveBeenCalledOnceWith('ann');
  });
});

describe('UserProfileComponent logout button', () => {
  const ann = { _id: 'ann', username: 'ann', profileImg: '' } as IUser;

  const setUp = () => {
    const saved = new Subject<boolean>();
    const loggedOut = new Subject<{ message: string }>();
    TestBed.configureTestingModule({
      imports: [UserProfileComponent, NoopAnimationsModule],
      providers: [
        {
          provide: AutoSaveService,
          useValue: {
            open: () => ({ status: signal('unreached') }),
            flush: () => firstValueFrom(saved),
            forget: () => undefined,
          },
        },
        {
          provide: UserService,
          useValue: {
            currentUser$: of(ann),
            currentUserValue: ann,
            sessionAnswered$: of(true),
            getId: () => ann._id,
            logout: () => loggedOut,
          },
        },
        {
          provide: ReviewService,
          useValue: { getReviewsByUser: () => of([]) },
        },
        { provide: Router, useValue: { navigate: () => undefined } },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ username: ann.username })),
          },
        },
      ],
    }).overrideComponent(UserProfileComponent, {
      remove: { imports: [GradesSummaryComponent] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const fixture = TestBed.createComponent(UserProfileComponent);
    const says = () => {
      tick();
      fixture.detectChanges();
      return button().textContent.trim();
    };
    const button = () =>
      fixture.nativeElement.querySelector('app-logout-button button');
    fixture.detectChanges();
    fixture.detectChanges();
    return { saved, loggedOut, button, says };
  };

  it('says what it is doing until the page is gone', fakeAsync(() => {
    const { saved, loggedOut, button, says } = setUp();
    expect(says()).toBe('Logout');
    button().click();
    expect(says()).toBe('Saving your marks…');
    saved.next(true);
    expect(says()).toBe('Logging out…');
    loggedOut.next({ message: '' });
    loggedOut.complete();
    expect(says()).toBe('Logging out…');
  }));

  it('can be pressed again when the marks are not saved', fakeAsync(() => {
    const { saved, button, says } = setUp();
    button().click();
    saved.next(false);
    tick(1000);
    expect(says()).toBe('Logout');
    button().click();
    saved.next(false);
    expect(says()).toBe('Logging out…');
  }));

  it('takes a held Enter for one press', () => {
    const { button } = setUp();
    const buttons = button().closest('.logout-row').querySelectorAll('button');
    expect(buttons.length).toBe(2);
    for (const { key, repeat, ignored } of [
      { key: 'Enter', repeat: false, ignored: false },
      { key: 'Enter', repeat: true, ignored: true },
      { key: 'Tab', repeat: true, ignored: false },
    ])
      for (const pressed of buttons) {
        const press = new KeyboardEvent('keydown', {
          key,
          repeat,
          cancelable: true,
          bubbles: true,
        });
        pressed.dispatchEvent(press);
        expect(press.defaultPrevented).toBe(ignored);
      }
  });

  it('can be pressed again when the server fails', fakeAsync(() => {
    const { saved, loggedOut, button, says } = setUp();
    button().click();
    saved.next(true);
    tick();
    loggedOut.error(new Error('500'));
    expect(says()).toBe('Logout');
    flush();
  }));
});

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { ReviewService } from '@features/reviews/review.service';
import { AutoSaveService } from '@features/auto-save/auto-save.service';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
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
      { currentUser$: of(null), currentUserValue: null }
    );
    const messages = jasmine.createSpyObj('MessageService', ['add']);
    TestBed.configureTestingModule({
      providers: [
        { provide: AutoSaveService, useValue: saves },
        { provide: UserService, useValue: users },
        { provide: MessageService, useValue: messages },
        { provide: ReviewService, useValue: {} },
        { provide: Router, useValue: { navigate: () => undefined } },
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(convertToParamMap({})) },
        },
      ],
    });
    const profile = TestBed.runInInjectionContext(
      () => new UserProfileComponent()
    );
    return { saves, users, messages, profile };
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

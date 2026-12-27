import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { IUser } from '@features/users/user.schema';
import { UserService } from '@features/users/user.service';
import { MessageService } from 'primeng/api';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';
import { Notification } from '../notification.model';
import { NotificationService } from '../notification.service';
import { NotificationsPopupComponent } from './notifications-popup.component';

describe('NotificationsPopupComponent', () => {
  const user = {
    _id: 'u1',
    reviews: ['r1'],
    likedReviews: [] as string[],
  } as IUser;
  const like = {
    _id: 'n1',
    data: {
      message: 'anika liked your review on FIT2004',
      user: { username: 'anika', profileImg: 'data:,' },
    },
  } as Notification;
  const failed = () => throwError(() => new Error('500'));

  let currentUser$: BehaviorSubject<IUser | null>;
  let api: { getByUser: jasmine.Spy; deleteById: jasmine.Spy };
  let toast: jasmine.Spy;
  let fixture: ComponentFixture<NotificationsPopupComponent>;

  const page = () => fixture.nativeElement as HTMLElement;
  const click = (selector: string) => {
    page().querySelector<HTMLElement>(selector)!.click();
    fixture.detectChanges();
  };

  const open = (list: Observable<Notification[]>) => {
    api.getByUser.and.returnValue(list);
    fixture = TestBed.createComponent(NotificationsPopupComponent);
    fixture.detectChanges();
    click('.bell');
  };

  beforeEach(() => {
    currentUser$ = new BehaviorSubject<IUser | null>(user);
    api = {
      getByUser: jasmine.createSpy('getByUser'),
      deleteById: jasmine.createSpy('deleteById'),
    };
    TestBed.configureTestingModule({
      imports: [NotificationsPopupComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: UserService, useValue: { currentUser$ } },
        { provide: NotificationService, useValue: api },
      ],
    });
    toast = spyOn(TestBed.inject(MessageService), 'add');
  });

  it('does not reload when the same user likes a review', () => {
    open(of([like]));
    currentUser$.next({ ...user, likedReviews: ['r1'] });

    expect(api.getByUser).toHaveBeenCalledTimes(1);
  });

  it('loads again when the user deletes a review', () => {
    open(of([like]));
    api.getByUser.and.returnValue(of([]));
    currentUser$.next({ ...user, reviews: [] });
    fixture.detectChanges();

    expect(page().querySelector('app-notification-card')).toBeNull();
  });

  it('loads again for another user', () => {
    open(of([like]));
    currentUser$.next(null);
    currentUser$.next({ ...user, _id: 'u2' });

    expect(api.getByUser.calls.allArgs()).toEqual([['u1'], ['u2']]);
  });

  it('shows a toast and what is left when dismissing one fails', () => {
    open(of([like]));
    api.deleteById.and.returnValue(failed());
    click('.dismiss');

    expect(toast).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ severity: 'error' })
    );
    expect(api.getByUser).toHaveBeenCalledTimes(2);
    expect(page().querySelector('app-notification-card')).not.toBeNull();
  });

  it('drops one the server no longer has, without a toast', () => {
    const gone = () => throwError(() => new HttpErrorResponse({ status: 404 }));
    open(of([like]));
    api.deleteById.and.returnValue(gone());
    click('.dismiss');

    expect(toast).not.toHaveBeenCalled();
    expect(page().querySelector('app-notification-card')).toBeNull();
  });

  it('never shows one user the notifications of another', () => {
    open(of([like]));
    api.getByUser.and.returnValue(failed());
    currentUser$.next({ ...user, _id: 'u2' });
    fixture.detectChanges();

    expect(page().querySelector('app-notification-card')).toBeNull();
  });

  it('shows a toast when clearing all fails', () => {
    open(of([like]));
    api.deleteById.and.returnValue(failed());
    click('.clear');

    expect(toast).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ severity: 'error' })
    );
  });

  it('does not claim there is nothing new when loading fails', () => {
    open(failed());

    expect(page().querySelector('.empty')?.textContent).toContain(
      'Notifications could not be loaded.'
    );
    expect(toast).not.toHaveBeenCalled();
  });
});

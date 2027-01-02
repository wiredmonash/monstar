import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { IUser } from '@features/users/user.schema';
import { UserService } from '@features/users/user.service';
import { environment } from 'environments/environment';
import { MessageService } from 'primeng/api';
import { Notification } from '../notification.model';
import { NotificationsPopupComponent } from './notifications-popup.component';

describe('NotificationsPopupComponent clear all', () => {
  let popup: NotificationsPopupComponent;
  let httpMock: HttpTestingController;
  const v2 = environment.apiV2Url;
  const loaded = [{ _id: 'n1' }, { _id: 'n2' }] as Notification[];

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        MessageService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    TestBed.inject(UserService).validateSession().subscribe();
    httpMock
      .expectOne(`${v2}/users/validate`)
      .flush({ message: 'Authenticated', data: { _id: 'u1' } as IUser });

    popup = TestBed.createComponent(
      NotificationsPopupComponent
    ).componentInstance;
    popup.ngOnInit();
    httpMock.expectOne(`${v2}/notifications/user/u1`).flush(loaded);
  });

  afterEach(() => httpMock.verify());

  it('sends every id in one request and empties the list', () => {
    popup.clearAll();
    const clear = httpMock.expectOne(`${v2}/notifications/clear`);
    expect(clear.request.body).toEqual({ ids: ['n1', 'n2'] });
    clear.flush({});

    expect(popup.notifications).toEqual([]);
  });

  it('reloads the list when clearing fails', () => {
    popup.clearAll();
    httpMock
      .expectOne(`${v2}/notifications/clear`)
      .flush(null, { status: 500, statusText: 'Server Error' });
    httpMock.expectOne(`${v2}/notifications/user/u1`).flush([loaded[1]]);

    expect(popup.notifications).toEqual([loaded[1]]);
  });
});

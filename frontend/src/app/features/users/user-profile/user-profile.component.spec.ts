import { AsyncPipe } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { unsentKey } from '@features/auto-save/auto-save';
import { AutoSaveService } from '@features/auto-save/auto-save.service';
import { EMPTY_RECORD } from '@features/grades/engine/grade-record';
import { GRADES } from '@features/grades/grades-save.helper';
import { environment } from 'environments/environment';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { authInterceptor } from '../auth.interceptor';
import { StudentKeyService } from '../student-key.service';
import { IUser } from '../user.schema';
import { UserService } from '../user.service';
import { UserProfileComponent } from './user-profile.component';

describe('UserProfileComponent logout', () => {
  let component: UserProfileComponent;
  let httpMock: HttpTestingController;
  let userService: UserService;
  let navigate: jasmine.Spy;
  let toast: jasmine.Spy;
  const users = `${environment.apiV2Url}/users`;
  const unauthorized = { status: 401, statusText: 'Unauthorized' };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        {
          provide: StudentKeyService,
          useValue: {
            encrypt: async (_: string, data: unknown) => data,
            decrypt: async (_: string, data: unknown) => data,
            forget: async () => undefined,
          },
        },
      ],
    }).overrideComponent(UserProfileComponent, {
      set: { template: '', imports: [] },
    });
    const fixture = TestBed.createComponent(UserProfileComponent);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    userService = TestBed.inject(UserService);
    navigate = spyOn(TestBed.inject(Router), 'navigate');
    toast = spyOn(fixture.debugElement.injector.get(MessageService), 'add');

    userService.validateSession().subscribe();
    httpMock
      .expectOne(`${users}/validate`)
      .flush({ message: 'Authenticated', data: { _id: 'u1' } as IUser });
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('refreshes and logs out when the access cookie has expired', fakeAsync(() => {
    component.logout();
    tick();
    httpMock.expectOne(`${users}/logout`).flush(null, unauthorized);
    httpMock.expectOne(`${users}/refresh`).flush({});
    httpMock.expectOne(`${users}/logout`).flush({ message: 'Logged out' });
    tick();

    expect(userService.currentUserValue).toBeNull();
    expect(navigate).toHaveBeenCalledOnceWith(['/']);
    expect(toast).not.toHaveBeenCalled();
  }));

  it('asks the server to log out every device', fakeAsync(() => {
    component.logout(true);
    tick();
    const req = httpMock.expectOne(`${users}/logout`);
    expect(req.request.body).toEqual({ everywhere: true });
    req.flush({ message: 'Logged out' });
    tick();

    expect(userService.currentUserValue).toBeNull();
  }));

  it('leaves the page signed out when the whole session has expired', fakeAsync(() => {
    component.logout();
    tick();
    httpMock.expectOne(`${users}/logout`).flush(null, unauthorized);
    httpMock
      .expectOne(`${users}/refresh`)
      .flush(null, { status: 403, statusText: 'Forbidden' });
    tick();

    expect(userService.currentUserValue).toBeNull();
    expect(navigate).toHaveBeenCalledOnceWith(['/']);
  }));

  it('keeps an unsaved mark for the next sign-in when the session has expired', fakeAsync(() => {
    const marks = TestBed.inject(AutoSaveService).open(GRADES);
    const save = `${users}/u1/grades`;
    httpMock.expectOne(save).flush({ version: 1, data: EMPTY_RECORD });
    tick();
    marks.set({ ...EMPTY_RECORD, targetWam: 80 });

    component.logout();
    tick();
    httpMock.expectOne(save).flush(null, unauthorized);
    httpMock
      .expectOne(`${users}/refresh`)
      .flush(null, { status: 403, statusText: 'Forbidden' });
    tick();

    expect(localStorage.getItem(unsentKey('grades', 'u1'))).toContain('80');
    expect(navigate).toHaveBeenCalledOnceWith(['/']);
  }));

  it('says so and stays signed in when logout fails', async () => {
    await component.logout();
    httpMock
      .expectOne(`${users}/logout`)
      .flush(null, { status: 500, statusText: 'Server Error' });

    expect(userService.currentUserValue).not.toBeNull();
    expect(navigate).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ severity: 'error' })
    );
  });
});

describe('UserProfileComponent page', () => {
  it('deletes the account it shows, not one from another tab', () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(convertToParamMap({ username: 'ann' })) },
        },
        {
          provide: AutoSaveService,
          useValue: { open: () => ({ status: signal('unreached') }) },
        },
      ],
    }).overrideComponent(UserProfileComponent, {
      set: { imports: [AsyncPipe], schemas: [NO_ERRORS_SCHEMA] },
    });
    const httpMock = TestBed.inject(HttpTestingController);
    const userService = TestBed.inject(UserService);
    const users = `${environment.apiV2Url}/users`;
    userService.checkSession();
    httpMock.expectOne(`${users}/validate`).flush({
      message: 'Authenticated',
      data: { _id: 'u1', username: 'ann' } as IUser,
    });
    const fixture = TestBed.createComponent(UserProfileComponent);
    fixture.detectChanges();
    httpMock.expectOne((req) => req.url.includes('reviews')).flush([]);
    fixture.detectChanges();

    spyOn(userService, 'getId').and.returnValue('u2');
    fixture.debugElement
      .query(By.css('app-profile-panel'))
      .triggerEventHandler('deleteAccountPressed');
    httpMock.expectOne(`${users}/delete/u1`);
    httpMock.verify();
  });
});

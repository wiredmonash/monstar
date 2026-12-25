import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { environment } from 'environments/environment';
import { MessageService } from 'primeng/api';
import { authInterceptor } from '../auth.interceptor';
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
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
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

  afterEach(() => httpMock.verify());

  it('refreshes and logs out when the access cookie has expired', () => {
    component.logout();
    httpMock.expectOne(`${users}/logout`).flush(null, unauthorized);
    httpMock.expectOne(`${users}/refresh`).flush({});
    httpMock.expectOne(`${users}/logout`).flush({ message: 'Logged out' });

    expect(userService.currentUserValue).toBeNull();
    expect(navigate).toHaveBeenCalledOnceWith(['/']);
    expect(toast).not.toHaveBeenCalled();
  });

  it('asks the server to log out every device', () => {
    component.logout(true);
    const req = httpMock.expectOne(`${users}/logout`);
    expect(req.request.body).toEqual({ everywhere: true });
    req.flush({ message: 'Logged out' });

    expect(userService.currentUserValue).toBeNull();
  });

  it('leaves the page signed out when the whole session has expired', () => {
    component.logout();
    httpMock.expectOne(`${users}/logout`).flush(null, unauthorized);
    httpMock
      .expectOne(`${users}/refresh`)
      .flush(null, { status: 403, statusText: 'Forbidden' });

    expect(userService.currentUserValue).toBeNull();
    expect(navigate).toHaveBeenCalledOnceWith(['/']);
  });

  it('says so and stays signed in when logout fails', () => {
    component.logout();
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

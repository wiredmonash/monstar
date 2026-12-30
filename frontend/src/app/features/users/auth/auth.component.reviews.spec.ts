import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthGoogleButtonComponent } from './auth-google-button/auth-google-button.component';
import { GoogleAuthButtonService } from './auth-google-button/google-auth-button.service';
import { AuthComponent } from './auth.component';

@Component({
  selector: 'app-auth-google-button',
  standalone: true,
  template: '',
})
class GoogleButtonStub {}

describe('AuthComponent popular reviews', () => {
  const requestsAt = (width: number) => {
    spyOnProperty(window, 'innerWidth').and.returnValue(width);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: GoogleAuthButtonService, useValue: {} },
      ],
    }).overrideComponent(AuthComponent, {
      remove: { imports: [AuthGoogleButtonComponent] },
      add: { imports: [GoogleButtonStub] },
    });
    TestBed.createComponent(AuthComponent).detectChanges();
    return TestBed.inject(HttpTestingController).match((req) =>
      req.url.endsWith('/reviews/popular')
    ).length;
  };

  it('loads them when the panel shows', () => {
    expect(requestsAt(1130)).toBe(1);
  });

  it('does not load them on a screen too narrow for the panel', () => {
    expect(requestsAt(1129)).toBe(0);
  });
});

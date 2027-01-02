import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { UserService } from '@features/users/user.service';
import { BehaviorSubject } from 'rxjs';
import { PicnicRugComponent } from './picnic-rug.component';

describe('PicnicRugComponent', () => {
  it('leads to Free time and mentions the sign-in only when signed out', () => {
    const currentUser$ = new BehaviorSubject<object | null>(null);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: UserService, useValue: { currentUser$ } },
      ],
    });
    const fixture = TestBed.createComponent(PicnicRugComponent);
    const page: HTMLElement = fixture.nativeElement;

    fixture.detectChanges();
    expect(page.querySelector('a')?.getAttribute('href')).toBe('/free-time');
    expect(page.textContent).toContain('Needs a Monash sign-in.');

    currentUser$.next({});
    fixture.detectChanges();
    expect(page.textContent).not.toContain('sign-in');
  });
});

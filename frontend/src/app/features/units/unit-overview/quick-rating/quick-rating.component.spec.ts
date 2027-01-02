import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { IUser } from '@features/users/user.schema';
import { UserService } from '@features/users/user.service';
import { MessageService } from 'primeng/api';
import { QuickRatingComponent } from './quick-rating.component';

describe('QuickRatingComponent', () => {
  let fixture: ComponentFixture<QuickRatingComponent>;
  let http: HttpTestingController;
  let counted: number[][];
  let toasts: (string | undefined)[];

  const page = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) =>
    page().querySelector(selector)?.textContent?.trim();

  const open = () => {
    fixture = TestBed.createComponent(QuickRatingComponent);
    fixture.componentRef.setInput('unitCode', 'fit2004');
    fixture.componentInstance.rated.subscribe((ratings) =>
      counted.push(ratings)
    );
    fixture.detectChanges();
  };

  const answer = (quickRatings?: IUser['quickRatings'] | null) => {
    TestBed.inject(UserService).checkSession();
    http
      .expectOne(({ url }) => url.endsWith('/users/validate'))
      .flush({
        data: quickRatings === null ? null : { _id: 'u1', quickRatings },
      });
  };

  const tapStars = (stars: number) => {
    const row = page().querySelector('.stars')!;
    const { left, width } = row.getBoundingClientRect();
    const clientX = left + (width * (stars - 0.25)) / 5;
    row.dispatchEvent(new MouseEvent('click', { clientX, bubbles: true }));
    fixture.detectChanges();
  };

  const sent = () =>
    http.match(({ url }) => url.endsWith('/reviews/fit2004/quick-rating'));
  const onlyRequest = (stars: number) => {
    const requests = sent();
    expect(requests.map(({ request }) => request.body)).toEqual([{ stars }]);
    return requests[0];
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: '**', children: [] }]),
        MessageService,
      ],
    });
    http = TestBed.inject(HttpTestingController);
    counted = [];
    toasts = [];
    TestBed.inject(MessageService).messageObserver.subscribe((message) => {
      const { summary, detail } = [message].flat()[0];
      toasts.push(`${summary}: ${detail}`);
    });
  });

  it('saves a tap at once and still knows it next time', () => {
    open();
    answer();
    expect(text('h2')).toBe('Done this unit?');

    tapStars(3.5);
    expect(text('h2')).toBe('You gave it 3.5');
    expect(page().querySelector('p a')?.getAttribute('href')).toBe(
      '/unit/fit2004/review'
    );
    onlyRequest(3.5).flush({ quickRatings: [2, 3.5] });
    expect(counted).toEqual([[2, 3.5]]);

    open();
    expect(text('h2')).toBe('You gave it 3.5');
    expect(sent()).toEqual([]);
  });

  it('sends quick taps one after another, so that the last one counts', () => {
    open();
    answer();
    tapStars(2);
    tapStars(5);

    onlyRequest(2).flush({ quickRatings: [2] });
    fixture.detectChanges();
    expect(text('h2')).toBe('You gave it 5');
    onlyRequest(5).flush({ quickRatings: [5] });
    fixture.detectChanges();
    expect(text('h2')).toBe('You gave it 5');
    expect(sent()).toEqual([]);
  });

  it('puts the saved stars back and says so when saving fails', () => {
    open();
    answer({ fit2004: 3 });
    const fail = (status: number) => {
      tapStars(5);
      onlyRequest(5).flush(null, { status, statusText: 'Error' });
      fixture.detectChanges();
    };

    fail(500);
    expect(text('h2')).toBe('You gave it 3');
    expect(page().querySelectorAll('.bi-star-fill').length).toBe(3);
    fail(409);
    expect(toasts).toEqual([
      'Rating not saved: Something went wrong. Please try again',
      'Rating not saved: You have already reviewed this unit',
    ]);
    expect(counted).toEqual([]);
  });

  it('takes the stars away again, and leaves the keyboard on them', () => {
    open();
    answer({ fit2004: 3 });
    fixture.detectChanges();
    document.body.append(page());
    page().querySelector('button')?.click();
    fixture.detectChanges();

    expect(text('h2')).toBe('Done this unit?');
    expect(document.activeElement).toBe(page().querySelector('input'));
    onlyRequest(0).flush({ quickRatings: [] });
    fixture.detectChanges();
    expect(text('h2')).toBe('Done this unit?');
    expect(counted).toEqual([[]]);
  });

  it('sends a signed-out visitor to sign in, and saves once they are back', async () => {
    const location = TestBed.inject(Location);
    const router = TestBed.inject(Router);
    open();
    answer(null);
    expect(text('p')).toBe('Others only see the average.');

    tapStars(4);
    expect(text('p')).toBe('Sign in to save your rating');
    expect(sent()).toEqual([]);
    page().querySelector('a')?.click();
    await fixture.whenStable();
    expect(location.path()).toBe('/auth');
    expect(location.getState()).toEqual(
      jasmine.objectContaining({ returnTo: '/unit/fit2004', stars: 4 })
    );

    fixture.destroy();
    answer();
    await router.navigateByUrl('/unit/fit2004', { state: { stars: 4 } });
    open();
    expect(text('h2')).toBe('You gave it 4');
    onlyRequest(4).flush({ quickRatings: [4] });

    open();
    expect(text('h2')).toBe('You gave it 4');
    expect(sent()).toEqual([]);
    expect(location.path()).toBe('/unit/fit2004');
  });

  it('waits until it knows who is signed in', () => {
    open();
    tapStars(4);
    expect(sent()).toEqual([]);
    expect(text('p')).not.toContain('Sign in');

    answer({ fit2004: 1 });
    fixture.detectChanges();
    expect(text('h2')).toBe('You gave it 4');
    onlyRequest(4);
  });

  it('finishes saving when the visitor leaves in between', () => {
    open();
    answer();
    tapStars(2);
    tapStars(4);
    fixture.destroy();
    onlyRequest(2).flush({ quickRatings: [2] });
    onlyRequest(4).flush({ quickRatings: [4] });

    expect(counted).toEqual([]);
    open();
    expect(text('h2')).toBe('You gave it 4');
  });
});

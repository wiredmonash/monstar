import {
  DeferBlockBehavior,
  DeferBlockState,
  TestBed,
} from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { UserService } from '@features/users/user.service';
import { BehaviorSubject } from 'rxjs';
import { PicnicRugComponent } from './picnic-rug.component';

describe('PicnicRugComponent', () => {
  function render() {
    const currentUser$ = new BehaviorSubject<object | null>(null);
    TestBed.configureTestingModule({
      deferBlockBehavior: DeferBlockBehavior.Manual,
      providers: [
        provideRouter([]),
        { provide: UserService, useValue: { currentUser$ } },
      ],
    });
    const fixture = TestBed.createComponent(PicnicRugComponent);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    return { currentUser$, fixture, page };
  }

  it('leads to Free time and mentions the sign-in only when signed out', () => {
    const { currentUser$, fixture, page } = render();
    expect(page.querySelector('a')?.getAttribute('href')).toBe('/free-time');
    expect(page.textContent).toContain('Needs a Monash sign-in.');

    currentUser$.next({});
    fixture.detectChanges();
    expect(page.textContent).not.toContain('sign-in');
  });

  it('lets the snacks fall once the rug is in view', async () => {
    const { fixture, page } = render();
    const falling = () =>
      Array.from(
        page.querySelectorAll('.snacks img'),
        (snack) => getComputedStyle(snack).animationPlayState
      );
    expect(falling()).toEqual(['paused', 'paused', 'paused', 'paused']);

    const [inView] = await fixture.getDeferBlocks();
    await inView.render(DeferBlockState.Complete);
    expect(falling()).toEqual(['running', 'running', 'running', 'running']);
  });
});

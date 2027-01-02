import { AsyncPipe, DOCUMENT, Location } from '@angular/common';
import {
  Component,
  HostListener,
  inject,
  OnDestroy,
  OnInit,
  Renderer2,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ReviewCardComponent } from '@features/reviews/review-card/review-card.component';
import { ReviewService } from '@features/reviews/review.service';
import { StudentKeyService } from '../student-key.service';
import { UserService } from '../user.service';
import { IReviewFullyPopulated } from '@features/reviews/review.schema';
import { MessageService } from 'primeng/api';
import { DividerModule } from 'primeng/divider';
import { SkeletonModule } from 'primeng/skeleton';
import { ToastModule } from 'primeng/toast';
import { filter, firstValueFrom, map } from 'rxjs';
import { AuthGoogleButtonComponent } from './auth-google-button/auth-google-button.component';
import { GoogleAuthButtonService } from './auth-google-button/google-auth-button.service';

interface State {
  reviews: IReviewFullyPopulated[];
}

const PAGES = [
  { path: '/grades', name: 'Grades' },
  { path: '/free-time', name: 'Free time' },
];

@Component({
  selector: 'app-auth',
  standalone: true,
  imports: [
    AuthGoogleButtonComponent,
    DividerModule,
    ReviewCardComponent,
    AsyncPipe,
    SkeletonModule,
    RouterLink,
    ToastModule,
  ],
  providers: [MessageService],
  templateUrl: './auth.component.html',
  styleUrl: './auth.component.scss',
})
export class AuthComponent implements OnInit, OnDestroy {
  private userService = inject(UserService);
  private messageService = inject(MessageService);
  private renderer = inject(Renderer2);
  private document = inject(DOCUMENT);
  private router = inject(Router);
  private location = inject(Location);
  private readonly studentKey = inject(StudentKeyService);

  showLeftPanel = window.innerWidth >= 1130;
  protected readonly locked = signal(!!this.userService.getId());
  private readonly signingIn = inject(GoogleAuthButtonService).signingIn;

  private get from(): { returnTo?: unknown } {
    return this.location.getState() ?? {};
  }

  protected get forPage() {
    const { returnTo } = this.from;
    if (typeof returnTo !== 'string') return undefined;
    return PAGES.find(({ path }) => returnTo.startsWith(path))?.name;
  }

  async ngOnInit() {
    this.renderer.addClass(this.document.body, 'no-scroll');
    await firstValueFrom(
      this.userService.sessionAnswered$.pipe(
        filter((answered) => answered !== undefined)
      )
    );
    const userId = this.userService.getId();
    this.locked.set(!!userId && !(await this.studentKey.has(userId)));
  }

  ngOnDestroy(): void {
    this.renderer.removeClass(this.document.body, 'no-scroll');
  }

  @HostListener('window:resize')
  onResize() {
    this.showLeftPanel = window.innerWidth >= 1130;
  }

  private reviewService = inject(ReviewService);

  state$ = this.reviewService.getMostLiked().pipe(
    map((reviews: IReviewFullyPopulated[]) => {
      const state: State = {
        reviews: [],
      };
      if (!reviews || reviews.length == 0) {
        return state;
      }
      state.reviews = reviews;
      return state;
    })
  );

  onGoogleCredential(idToken: string) {
    if (this.signingIn()) return;
    this.signingIn.set(true);
    this.userService.googleAuthenticate(idToken).subscribe({
      next: () => {
        if (!this.router.url.startsWith('/auth')) {
          this.signingIn.set(false);
          return;
        }
        const { returnTo, ...state } = this.from;
        const page =
          typeof returnTo === 'string' && returnTo ? returnTo : '/list';
        void this.router
          .navigateByUrl(page, { replaceUrl: true, state })
          .finally(() => this.signingIn.set(false));
      },
      error: () => {
        this.signingIn.set(false);
        this.messageService.add({
          severity: 'error',
          summary: 'Error signing in',
          detail: 'Use your Monash email and try again',
        });
      },
    });
  }
}

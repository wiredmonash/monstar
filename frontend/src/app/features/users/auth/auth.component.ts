import { AsyncPipe, DOCUMENT, Location } from '@angular/common';
import {
  Component,
  HostListener,
  inject,
  OnDestroy,
  OnInit,
  Renderer2,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ReviewCardComponent } from '@features/reviews/review-card/review-card.component';
import { ReviewService } from '@features/reviews/review.service';
import { UserService } from '../user.service';
import { IReviewFullyPopulated } from '@features/reviews/review.schema';
import { MessageService } from 'primeng/api';
import { DividerModule } from 'primeng/divider';
import { SkeletonModule } from 'primeng/skeleton';
import { ToastModule } from 'primeng/toast';
import { map } from 'rxjs';
import { AuthGoogleButtonComponent } from './auth-google-button/auth-google-button.component';

interface State {
  reviews: IReviewFullyPopulated[];
}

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

  showLeftPanel = window.innerWidth >= 1130;

  ngOnInit(): void {
    this.renderer.addClass(this.document.body, 'no-scroll');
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
    this.userService.googleAuthenticate(idToken).subscribe({
      next: () => {
        // A page that needs an account sends visitors here and wants them back
        const { returnTo, ...state } = (this.location.getState() ?? {}) as {
          returnTo?: string;
        };
        if (returnTo)
          this.router.navigateByUrl(returnTo, { replaceUrl: true, state });
        else this.router.navigate(['/list']);
      },
      error: () =>
        this.messageService.add({
          severity: 'error',
          summary: 'Error signing in',
          detail: 'Use your Monash email and try again',
        }),
    });
  }

  onGuestLinkClick() {
    return this.router.navigate(['/list']);
  }
}

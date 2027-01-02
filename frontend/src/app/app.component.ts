import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnInit,
  viewChild,
} from '@angular/core';
import {
  ActivatedRoute,
  NavigationEnd,
  Router,
  RouterOutlet,
} from '@angular/router';
import { MessageService, PrimeNGConfig } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import { ClickBurstComponent } from '@layout/click-burst/click-burst.component';
import { FooterComponent } from '@layout/footer/footer.component';
import { NavbarComponent } from '@layout/navbar/navbar.component';
import { BASE_URL } from '@shared/constants';
import { SeoService } from '@shared/seo.service';
import { distinctUntilChanged, filter, map, skip } from 'rxjs';

// Vercel Analytics
import { inject as injectAnalytics } from '@vercel/analytics';
import type { BeforeSendEvent } from '@vercel/analytics';

// Profile URLs carry usernames, which default to a student's authcate, so
// replace them before the page view leaves the browser.
export const maskPrivateUrl = (event: BeforeSendEvent): BeforeSendEvent => ({
  ...event,
  url: event.url
    .replace(/#.*/, '')
    .replace(/\/user\/[^/?]+/g, '/user/[username]')
    .replace(/\/review\/[^/?]+/g, '/review/[id]')
    .replace(/\/free-time\/[^/?]+/, '/free-time/[group]'),
});

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    RouterOutlet,
    NavbarComponent,
    FooterComponent,
    ClickBurstComponent,
    ToastModule,
  ],
  providers: [MessageService],
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss'], // Fixed the typo from 'styleUrl' to 'styleUrls'
})
export class AppComponent implements OnInit {
  showFooter: boolean = true;
  private main = viewChild.required<ElementRef<HTMLElement>>('main');

  constructor(
    private primengConfig: PrimeNGConfig,
    private router: Router,
    private route: ActivatedRoute,
    private changeDetector: ChangeDetectorRef,
    seo: SeoService
  ) {
    injectAnalytics({ beforeSend: maskPrivateUrl });
    if (!document.querySelector('link[rel="canonical"]'))
      seo.setCanonical(BASE_URL + '/');
  }

  ngOnInit(): void {
    // Routes opt out of the footer with `data: { hideFooter: true }`
    this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => {
        this.showFooter = !this.route.firstChild?.snapshot.data['hideFooter'];
        this.changeDetector.detectChanges();
      });

    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        map((event) => event.urlAfterRedirects.split(/[?#]/)[0]),
        distinctUntilChanged(),
        skip(1)
      )
      .subscribe(() =>
        this.main().nativeElement.focus({ preventScroll: true })
      );

    // Enable PrimeNG ripple effect globally
    this.primengConfig.ripple = true;
  }
}

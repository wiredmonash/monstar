import { Component, HostListener, OnInit } from '@angular/core';
import {
  ActivatedRoute,
  NavigationEnd,
  Router,
  RouterOutlet,
} from '@angular/router';
import { MessageService, PrimeNGConfig } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import { FooterComponent } from '@components/footer/footer.component';
import { NavbarComponent } from '@components/navbar/navbar.component';
import { filter } from 'rxjs';

// Vercel Analytics
import { inject as injectAnalytics } from '@vercel/analytics';
import type { BeforeSendEvent } from '@vercel/analytics';

// Profile URLs carry usernames, which default to a student's authcate, so
// replace them before the page view leaves the browser.
export const maskProfileUrl = (event: BeforeSendEvent): BeforeSendEvent => ({
  ...event,
  url: event.url.replace(/\/user\/[^/?#]+/g, '/user/[username]'),
});

// Eight pink dots fly out from the pointer and fade on every mouse or touch click.
export const clickBurst = (event: MouseEvent): void => {
  // detail is 0 for keyboard clicks, which have no pointer position
  if (event.detail === 0) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * 2 * Math.PI;
    const dot = document.createElement('span');
    dot.className = 'click-burst-dot';
    dot.style.left = `${event.clientX}px`;
    dot.style.top = `${event.clientY}px`;
    document.body.appendChild(dot);
    dot.animate(
      [
        { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
        {
          transform: `translate(calc(-50% + ${Math.cos(angle) * 28}px), calc(-50% + ${Math.sin(angle) * 28}px)) scale(0)`,
          // scale(0) already hides the dot; fading all the way made it too faint mid-flight
          opacity: 0.5,
        },
      ],
      { duration: 450, easing: 'ease-out' }
    ).onfinish = () => dot.remove();
  }
};

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, NavbarComponent, FooterComponent, ToastModule],
  providers: [MessageService],
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss'], // Fixed the typo from 'styleUrl' to 'styleUrls'
})
export class AppComponent implements OnInit {
  title = 'frontend';
  showFooter: boolean = true;

  constructor(
    private primengConfig: PrimeNGConfig,
    private router: Router,
    private route: ActivatedRoute
  ) {
    // Inject Vercel Analytics
    injectAnalytics({ beforeSend: maskProfileUrl });
  }

  ngOnInit(): void {
    // Routes opt out of the footer with `data: { hideFooter: true }`
    this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => {
        this.showFooter = !this.route.firstChild?.snapshot.data['hideFooter'];
      });

    // Enable PrimeNG ripple effect globally
    this.primengConfig.ripple = true;
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    clickBurst(event);
  }
}

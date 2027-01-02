import { Location } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  HostListener,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { UserService } from '@features/users/user.service';
import { DEFAULT_PROFILE_IMG } from '@shared/constants';
import { MessageService } from 'primeng/api';
import { RippleModule } from 'primeng/ripple';
import { ToastModule } from 'primeng/toast';
import { TooltipModule } from 'primeng/tooltip';
import { filter, map, startWith } from 'rxjs/operators';
import { NotificationsPopupComponent } from '@features/notifications/notifications-popup/notifications-popup.component';

interface RailLink {
  label: string;
  icon: string;
  route: string;
  startsGroup?: boolean;
}

@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [
    RouterLink,
    RippleModule,
    ToastModule,
    TooltipModule,
    NotificationsPopupComponent,
  ],
  providers: [MessageService],
  templateUrl: './navbar.component.html',
  styleUrl: './navbar.component.scss',
  host: { '(document:keydown.escape)': 'closeSidebar()' },
})
export class NavbarComponent {
  sidebarExpanded = signal(false);
  private hamburger = viewChild.required<ElementRef<HTMLElement>>('hamburger');
  private railToggle =
    viewChild.required<ElementRef<HTMLElement>>('railToggle');

  readonly railLinks: RailLink[] = [
    { label: 'Home', icon: 'pi pi-home', route: '/' },
    { label: 'Units', icon: 'pi pi-graduation-cap', route: '/list' },
    { label: 'Electives', icon: 'pi pi-objects-column', route: '/electives' },
    { label: 'Grades', icon: 'pi pi-calculator', route: '/grades' },
    {
      label: 'Jobs & teams',
      icon: 'pi pi-briefcase',
      route: '/jobs',
      startsGroup: true,
    },
    { label: 'Free time', icon: 'pi pi-clock', route: '/free-time' },
    { label: 'Student perks', icon: 'pi pi-gift', route: '/perks' },
    {
      label: 'Changelog',
      icon: 'pi pi-megaphone',
      route: '/changelog',
      startsGroup: true,
    },
    { label: 'Contributions', icon: 'pi pi-heart', route: '/about' },
    { label: 'Ts & Cs', icon: 'pi pi-shield', route: '/terms-and-conditions' },
  ];

  readonly pageLinks = [
    {
      label: 'Units',
      route: '/list',
      pages: ['list', 'unit', 'map', 'new-units'],
    },
    { label: 'Electives', route: '/electives', pages: ['electives'] },
    { label: 'Grades', route: '/grades', pages: ['grades'] },
    { label: 'Jobs & teams', route: '/jobs', pages: ['jobs'] },
    { label: 'Free time', route: '/free-time', pages: ['free-time'] },
  ];

  private userService = inject(UserService);
  private router = inject(Router);
  private injector = inject(Injector);

  private page = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
      startWith(inject(Location).path()),
      map((url) => url.replace('/', '').split(/[/?#]/)[0])
    ),
    { requireSync: true }
  );
  isHome = computed(() => this.page() === '');
  currentRoute = computed(
    () =>
      this.pageLinks.find(({ pages }) => pages.includes(this.page()))?.route ??
      `/${this.page()}`
  );

  user = toSignal(this.userService.currentUser$);
  sessionChecked = toSignal(
    this.userService.sessionAnswered$.pipe(
      map((answered) => answered !== undefined)
    )
  );
  readonly defaultProfileImg = DEFAULT_PROFILE_IMG;

  // Toggles the sidebar rail on CTRL+S
  @HostListener('document:keydown.control.s', ['$event'])
  handleKeyboardEvent(event: Event) {
    event.preventDefault();
    if (this.sidebarExpanded()) this.closeSidebar();
    else this.sidebarExpanded.set(true);
  }

  closeSidebar(): void {
    if (!this.sidebarExpanded()) return;
    this.sidebarExpanded.set(false);
    this.afterRender(() => {
      const focused = document.activeElement;
      if (focused === document.body || focused?.closest('.sidebar-rail'))
        this.hamburger().nativeElement.focus();
    });
  }

  toggleSidebar(): void {
    if (this.sidebarExpanded()) return this.closeSidebar();
    this.sidebarExpanded.set(true);
    this.afterRender(() => this.railToggle().nativeElement.focus());
  }

  private afterRender(callback: () => void) {
    afterNextRender(callback, { injector: this.injector });
  }

  /**
   * Collapses the rail and scrolls to top when a page is picked from it
   */
  leaveRail() {
    this.closeSidebar();
    // The router only resets scroll when the URL changes
    window.scrollTo(0, 0);
  }
}

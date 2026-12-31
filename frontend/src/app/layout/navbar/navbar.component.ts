import { AsyncPipe } from '@angular/common';
import {
  afterNextRender,
  Component,
  ElementRef,
  HostListener,
  inject,
  Injector,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { UserService } from '@features/users/user.service';
import { IUser } from '@features/users/user.schema';
import { MessageService } from 'primeng/api';
import { AvatarModule } from 'primeng/avatar';
import { RippleModule } from 'primeng/ripple';
import { StyleClassModule } from 'primeng/styleclass';
import { ToastModule } from 'primeng/toast';
import { TooltipModule } from 'primeng/tooltip';
import { Observable } from 'rxjs';
import { filter, map } from 'rxjs/operators';
import { NotificationsPopupComponent } from '@features/notifications/notifications-popup/notifications-popup.component';

export interface State {
  isAuthenticated: boolean;
  user: IUser | null;
}

interface RailLink {
  label: string;
  icon: string;
  route: string;
}

@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [
    RouterLink,
    RippleModule,
    StyleClassModule,
    AvatarModule,
    ToastModule,
    TooltipModule,
    NotificationsPopupComponent,
    AsyncPipe,
  ],
  providers: [MessageService],
  templateUrl: './navbar.component.html',
  styleUrl: './navbar.component.scss',
})
export class NavbarComponent implements OnInit {
  sidebarExpanded = signal(false);
  private hamburger = viewChild.required<ElementRef<HTMLElement>>('hamburger');
  private railToggle =
    viewChild.required<ElementRef<HTMLElement>>('railToggle');

  readonly railLinks: RailLink[] = [
    { label: 'Home', icon: 'pi pi-home', route: '/' },
    { label: 'Units', icon: 'pi pi-graduation-cap', route: '/list' },
    { label: 'Student Roles', icon: 'pi pi-briefcase', route: '/jobs' },
    { label: 'Grades', icon: 'pi pi-calculator', route: '/grades' },
    { label: 'Changelog', icon: 'pi pi-sitemap', route: '/changelog' },
    { label: 'Contributions', icon: 'pi pi-info-circle', route: '/about' },
    { label: 'Ts & Cs', icon: 'pi pi-shield', route: '/terms-and-conditions' },
  ];

  username: string | undefined = '';

  navbarColor: string = 'var(--fg-dark-color)';
  titleColor: string = 'var(--primary-color)';
  hamburgColor: string = 'white';
  profileColor: string = 'white';

  private messageService = inject(MessageService);
  private userService = inject(UserService);
  private router = inject(Router);
  private injector = inject(Injector);

  state$: Observable<State> = this.userService.currentUser$.pipe(
    map((user: IUser | null) => {
      const state: State = {
        isAuthenticated: false,
        user: null,
      };
      if (!user) return state;

      state.isAuthenticated = user ? true : false;
      state.user = user;
      return state;
    })
  );

  constructor() {
    this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => {
        this.updateNavbarColor();
      });
  }

  ngOnInit(): void {
    this.updateNavbarColor();
  }

  private updateNavbarColor(): void {
    this.navbarColor =
      this.router.url === '/' ? 'var(--primary-color)' : 'var(--fg-dark-color)';
    this.titleColor =
      this.router.url === '/' ? 'black' : 'var(--primary-color)';
    this.hamburgColor = this.router.url === '/' ? 'black' : 'white';
    this.profileColor = this.router.url === '/' ? 'black' : 'white';
  }

  clickedProfileIcon() {
    const user = this.userService.currentUserValue;
    if (!user) {
      this.router.navigate(['/auth']);
      return;
    }
    return this.router.navigate(['/user/' + user.username]);
  }

  // Toggles the sidebar rail on CTRL+S
  @HostListener('document:keydown.control.s', ['$event'])
  handleKeyboardEvent(event: Event) {
    event.preventDefault();
    if (this.sidebarExpanded()) this.closeSidebar();
    else this.sidebarExpanded.set(true); // Leaves the focus where someone types
  }

  @HostListener('document:keydown.escape')
  closeSidebar(): void {
    if (!this.sidebarExpanded()) return;
    this.sidebarExpanded.set(false);
    // Phones hide the closed rail, and the focus with it
    this.afterRender(() => {
      const focused = document.activeElement;
      if (focused === document.body || focused?.closest('.sidebar-rail'))
        // Does nothing on desktop, where the hamburger is hidden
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
   * Method to create a toast
   *
   * This method creates a toast with the provided event data.
   *
   * @param event The event data for the toast
   * @event messageService The message service will display the toast.
   */
  handleToastEvent(event: {
    severity: string;
    summary: string;
    detail: string;
  }) {
    this.messageService.add({
      severity: event.severity,
      summary: event.summary,
      detail: event.detail,
    });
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

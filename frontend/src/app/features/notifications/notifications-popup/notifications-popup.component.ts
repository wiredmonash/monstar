import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  Input,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { MessageService } from 'primeng/api';
import {
  catchError,
  distinctUntilChanged,
  forkJoin,
  of,
  Subscription,
  throwError,
} from 'rxjs';
import { Notification } from '../notification.model';
import { IUser } from '@features/users/user.schema';
import { NotificationService } from '../notification.service';
import { UserService } from '@features/users/user.service';
import { NotificationCardComponent } from '../notification-card/notification-card.component';

@Component({
  selector: 'app-notifications-popup',
  standalone: true,
  imports: [NotificationCardComponent],
  templateUrl: './notifications-popup.component.html',
  styleUrl: './notifications-popup.component.scss',
})
export class NotificationsPopupComponent {
  @Input()
  profileColor!: string;

  user: IUser | null = null;
  notifications: Notification[] = [];
  open = false;
  loadFailed = false;

  private userSubscription: Subscription = new Subscription();

  constructor(
    private notificationService: NotificationService,
    private userService: UserService,
    private messageService: MessageService,
    private host: ElementRef<HTMLElement>,
    private changeDetector: ChangeDetectorRef
  ) {}

  // A click outside the bell and panel, or Escape, closes the panel
  @HostListener('document:click', ['$event.target'])
  onDocumentClick(target: Node) {
    if (!this.host.nativeElement.contains(target)) this.open = false;
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.open && this.find('.panel')?.contains(document.activeElement))
      this.find('.bell')?.focus();
    this.open = false;
  }

  private find(selector: string) {
    return this.host.nativeElement.querySelector<HTMLElement>(selector);
  }

  /** Moves the focus on, as the pressed button goes away with its notification */
  private keepFocus(index = 0) {
    this.changeDetector.detectChanges();
    const left =
      this.host.nativeElement.querySelectorAll<HTMLElement>('.dismiss');
    const next = left[Math.min(index, left.length - 1)];
    (next ?? this.find('.panel'))?.focus();
  }

  ngOnInit(): void {
    this.userSubscription = this.userService.currentUser$
      .pipe(
        // A like changes the user too, but not whose notifications these are
        distinctUntilChanged((a, b) => a?._id === b?._id)
      )
      .subscribe({
        next: (currentUser: IUser | null) => {
          this.user = currentUser;
          this.notifications = [];

          // Gets user notifications if user not null
          if (this.user?._id) {
            this.getUserNotifications(this.user._id);
          }
        },
      });
  }

  ngOnDestroy(): void {
    if (this.userSubscription) {
      this.userSubscription.unsubscribe();
    }
  }

  getUserNotifications(userID: string) {
    this.notificationService.getByUser(userID).subscribe(
      (notifications: Notification[]) => {
        this.notifications = notifications;
        this.loadFailed = false;
      },
      () => (this.loadFailed = true)
    );
  }

  removeNotification(notification: Notification) {
    this.deleteById(notification._id).subscribe({
      next: () => {
        const index = this.notifications.indexOf(notification);
        this.notifications = this.notifications.filter(
          (n) => n._id !== notification._id
        );
        this.keepFocus(index);
      },
      error: () => this.onRemoveFailed(),
    });
  }

  clearAll() {
    forkJoin(this.notifications.map((n) => this.deleteById(n._id))).subscribe({
      next: () => {
        this.notifications = [];
        this.keepFocus();
      },
      error: () => this.onRemoveFailed(),
    });
  }

  private deleteById(id: string) {
    return this.notificationService.deleteById(id).pipe(
      // Already gone, such as after an un-like, is as good as deleted
      catchError((error: HttpErrorResponse) =>
        error.status === 404 ? of(null) : throwError(() => error)
      )
    );
  }

  private onRemoveFailed() {
    this.messageService.add({
      severity: 'error',
      summary: 'Notifications not cleared',
      detail: 'Something went wrong. Please try again',
    });
    // Reload so the list shows what is really left
    if (this.user?._id) this.getUserNotifications(this.user._id);
  }
}

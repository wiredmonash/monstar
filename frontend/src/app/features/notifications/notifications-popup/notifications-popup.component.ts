import { Component, ElementRef, HostListener, Input } from '@angular/core';
import { forkJoin, Subscription } from 'rxjs';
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

  private userSubscription: Subscription = new Subscription();

  constructor(
    private notificationService: NotificationService,
    private userService: UserService,
    private host: ElementRef<HTMLElement>
  ) {}

  // A click outside the bell and panel, or Escape, closes the panel
  @HostListener('document:click', ['$event.target'])
  onDocumentClick(target: Node) {
    if (!this.host.nativeElement.contains(target)) this.open = false;
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    this.open = false;
  }

  ngOnInit(): void {
    this.userSubscription = this.userService.currentUser$.subscribe({
      next: (currentUser: IUser | null) => {
        this.user = currentUser;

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

  getUserNotifications(userID: any) {
    this.notificationService.getByUser(userID).subscribe(
      (notifications: Notification[]) => {
        this.notifications = notifications;
      },
      () => {}
    );
  }

  removeNotification(notification: Notification) {
    this.notificationService.deleteById(notification._id).subscribe({
      next: () => {
        this.notifications = this.notifications.filter(
          (n) => n._id !== notification._id
        );
      },
      error: () => {},
    });
  }

  clearAll() {
    forkJoin(
      this.notifications.map((n) => this.notificationService.deleteById(n._id))
    ).subscribe({
      // Reload on failure so the list shows what is really left
      next: () => (this.notifications = []),
      error: () => this.user?._id && this.getUserNotifications(this.user._id),
    });
  }
}

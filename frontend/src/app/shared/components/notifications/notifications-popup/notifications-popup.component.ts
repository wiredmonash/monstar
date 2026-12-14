import { Component, ElementRef, HostListener, Input } from '@angular/core';
import { forkJoin, Subscription } from 'rxjs';
import { Notification } from '../../../models/notification.model';
import { IUser } from '../../../models/v2/user.schema';
import { NotificationService } from '../../../services/api/notification.service';
import { UserService } from '../../../services/api/user.service';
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

  // & |==== User Data ====|
  user: IUser | null = null;
  notifications: Notification[] = [];
  open = false;

  // & |==== Subscriptions ====|
  private userSubscription: Subscription = new Subscription();

  /**
   * ! Constructor
   *
   * @param notificationService The Notification service
   * @param userService The User service
   */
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

  /**
   * * Runs on Init
   *
   * Subscribes to the current user observable to get user notifications
   */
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

  /**
   * * Runs on destroy
   */
  ngOnDestroy(): void {
    if (this.userSubscription) {
      this.userSubscription.unsubscribe();
    }
  }

  /**
   *  ! |======================================================================|
   *  ! | NOTIFICATION HANDLERS                                                     |
   *  ! |======================================================================|
   */

  /**
   * * Gets the user's notifications
   *
   * Called to get the user's notifications. Will call the backend API to get the user's
   * notifications and store them in the notifications array.
   *
   * @subscribes notificationService.getByUser(userID)
   */
  getUserNotifications(userID: any) {
    this.notificationService.getByUser(userID).subscribe(
      (notifications: Notification[]) => {
        this.notifications = notifications;
      },
      () => {}
    );
  }

  removeNotification(notification: Notification) {
    // call the api service to mark the notification as read, and then remove it from notifications[]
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

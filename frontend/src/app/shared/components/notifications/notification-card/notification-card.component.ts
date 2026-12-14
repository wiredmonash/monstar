import { Component, EventEmitter, Input, Output } from '@angular/core';
import { Router } from '@angular/router';
import { Notification } from '../../../models/notification.model';

// Largest unit first: seconds in each, and its Intl name
const UNITS: [number, Intl.RelativeTimeFormatUnit][] = [
  [604800, 'week'],
  [86400, 'day'],
  [3600, 'hour'],
  [60, 'minute'],
];

@Component({
  selector: 'app-notification-card',
  standalone: true,
  templateUrl: './notification-card.component.html',
  styleUrl: './notification-card.component.scss',
})
export class NotificationCardComponent {
  @Input()
  notification!: Notification;

  @Output()
  btnClick = new EventEmitter();

  @Output()
  visit = new EventEmitter<void>();

  fallbackImg =
    'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSWwfGUCDwrZZK12xVpCOqngxSpn0BDpq6ewQ&s';

  constructor(private router: Router) {}

  /**
   * Splits "anika liked your review on FIT2004" into the name to bold, the
   * words between, and the unit code to show as a chip. A message of another
   * shape comes back whole as text.
   */
  get parts() {
    let text = this.notification.data.message;
    const name = this.notification.data.user?.username;
    const code = text.match(/ ([A-Z]{3}\d{4})$/)?.[1];
    const hasName = !!name && text.startsWith(name + ' ');
    if (hasName) text = text.slice(name.length + 1);
    if (code) text = text.slice(0, -code.length - 1);
    return { name: hasName ? name : '', text, code };
  }

  timeAgo(timestamp: string, now = Date.now()) {
    const seconds = (now - new Date(timestamp).getTime()) / 1000;
    const format = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
    for (const [size, unit] of UNITS) {
      if (seconds >= size)
        return format.format(-Math.floor(seconds / size), unit);
    }
    return 'just now';
  }

  goToUnitPage() {
    // Navigate to unit page, passing the unit code as a parameter
    this.router.navigate([this.notification.navigateTo]);
    this.visit.emit();
  }

  removeNotification() {
    this.btnClick.emit(this.notification);
  }
}

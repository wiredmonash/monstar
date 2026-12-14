import { Notification } from '../../../models/notification.model';
import { NotificationCardComponent } from './notification-card.component';

describe('NotificationCardComponent', () => {
  const card = (message: string, username = 'anika') => {
    const component = new NotificationCardComponent(null!);
    component.notification = {
      data: { message, user: { username, profileImg: '' } },
    } as Notification;
    return component;
  };

  it('splits a like message into name, words and unit code', () => {
    expect(card('anika liked your review on FIT2004').parts).toEqual({
      name: 'anika',
      text: 'liked your review on',
      code: 'FIT2004',
    });
  });

  it('keeps a message of another shape whole', () => {
    expect(card('Welcome to MonSTAR').parts).toEqual({
      name: '',
      text: 'Welcome to MonSTAR',
      code: undefined,
    });
  });

  it('words the age of a notification', () => {
    const now = Date.parse('2026-12-15T12:00:00Z');
    const ago = (iso: string) => card('').timeAgo(iso, now);

    expect(ago('2026-12-15T11:59:40Z')).toBe('just now');
    expect(ago('2026-12-15T11:48:00Z')).toBe('12 minutes ago');
    expect(ago('2026-12-15T10:00:00Z')).toBe('2 hours ago');
    expect(ago('2026-12-14T11:00:00Z')).toBe('yesterday');
    expect(ago('2026-11-30T12:00:00Z')).toBe('2 weeks ago');
  });
});

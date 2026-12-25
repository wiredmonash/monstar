import { HttpInterceptorFn } from '@angular/common/http';
import { inject, NgZone } from '@angular/core';
import { Observable } from 'rxjs';

const LOCK = 'session-cookies';

/** How long a sign-in waits for other session requests before it goes ahead. */
export const MAX_SESSION_WAIT = 10_000;

const CHANGES_SESSION =
  /\/users\/(google\/authenticate|refresh|logout|delete\/[^/]+)$/;

/**
 * Runs the requests that change the session one after another, across all tabs.
 *
 * Tabs share their cookies. If one tab refreshed the tokens of one account
 * while another signed in with a second, the refresh could answer last and
 * leave the second tab with the wrong cookies.
 *
 * The browser frees the lock when a tab closes. A frozen tab may keep it, so
 * after a while the next request takes it. Browsers without the Web Locks API
 * (before 2022, or pages without HTTPS) send the request straight away.
 */
export const sessionLockInterceptor: HttpInterceptorFn = (req, next) => {
  const zone = inject(NgZone);
  const locks: LockManager | undefined = navigator.locks;
  if (!locks || !CHANGES_SESSION.test(req.url)) return next(req);

  return new Observable((subscriber) => {
    const waiting = new AbortController();
    const timer = setTimeout(() => waiting.abort(), MAX_SESSION_WAIT);
    let started = false;

    // The lock is held until the returned promise resolves
    const send = () =>
      new Promise<void>((free) => {
        started = true;
        clearTimeout(timer);
        subscriber.add(free);
        if (subscriber.closed) return;
        // The browser calls this outside Angular, which would miss the answer
        zone.run(() => next(req).subscribe(subscriber));
      });
    subscriber.add(() => {
      clearTimeout(timer);
      waiting.abort();
    });

    const isWaiting = () => !started && !subscriber.closed;
    locks
      .request(LOCK, { signal: waiting.signal }, send)
      .catch(() =>
        isWaiting() ? locks.request(LOCK, { steal: true }, send) : undefined
      )
      .catch(() => (isWaiting() ? send() : undefined));
  });
};

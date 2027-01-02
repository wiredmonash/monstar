import { HttpInterceptorFn } from '@angular/common/http';
import { inject, NgZone } from '@angular/core';
import { Observable } from 'rxjs';

const LOCK = 'session-cookies';

export const MAX_SESSION_WAIT = 10_000;

const CHANGES_SESSION =
  /\/users\/(google\/authenticate|refresh|logout|delete\/[^/]+)$/;

export const sessionLockInterceptor: HttpInterceptorFn = (req, next) => {
  const zone = inject(NgZone);
  const locks: LockManager | undefined = navigator.locks;
  if (!locks || !CHANGES_SESSION.test(req.url)) return next(req);

  return new Observable((subscriber) => {
    const waiting = new AbortController();
    const timer = setTimeout(() => waiting.abort(), MAX_SESSION_WAIT);
    let started = false;

    const send = () =>
      new Promise<void>((free) => {
        started = true;
        clearTimeout(timer);
        subscriber.add(free);
        if (subscriber.closed) return;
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

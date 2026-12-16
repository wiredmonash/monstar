import { DOCUMENT } from '@angular/common';
import { inject } from '@angular/core';
import { NavigationError, Router } from '@angular/router';

// How Chrome and Firefox, then Safari, report a script that failed to download
const MISSING_SCRIPT =
  /dynamically imported module|importing a module script failed/i;

/**
 * Loads the page from the server when its script is gone.
 *
 * A deploy removes the old build's files, so a tab opened before it can't
 * download a page it hasn't visited yet.
 */
export function navigationErrorHandler({ error, url }: NavigationError) {
  // A fresh load that fails too would reload forever
  if (!inject(Router).navigated) return;
  if (MISSING_SCRIPT.test(String(error))) inject(DOCUMENT).location.assign(url);
}

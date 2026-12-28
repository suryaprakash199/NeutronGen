import { Router } from '@angular/router';

/**
 * In-page "Back" link: return to the previous page inside the app (like the browser's Back),
 * or to a fallback list when the page was opened directly (new tab, bookmark, notification email).
 */
export function goBack(router: Router, fallback: unknown[]): void {
  const navId = (window.history.state as { navigationId?: number } | null)?.navigationId ?? 1;
  if (navId > 1) window.history.back();
  else router.navigate(fallback);
}

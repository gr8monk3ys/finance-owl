/**
 * Pages whose backend does not exist (#55, see #197), kept until the owner decides to
 * rebuild or remove them. Every entry point (sidebar, settings, dashboard) reads this
 * list and hides them. When a backend comes back, delete its entry here.
 */
const UNAVAILABLE_ROUTES = [
  '/bills/negotiate',
  '/credit',
  '/financial-health',
  '/settings/notifications',
];

/** False when `href` is, or sits under, a page whose backend no longer exists. */
export function isRouteAvailable(href: string): boolean {
  const [path = ''] = href.split(/[?#]/);
  return !UNAVAILABLE_ROUTES.some((route) => path === route || path.startsWith(`${route}/`));
}

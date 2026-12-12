/**
 * The security headers on every response from the app's server.
 *
 * nginx sends them in staging and production (`docker/nginx.conf`), and
 * `vite preview` sends them when the e2e tests run (`vite.config.ts`), so the
 * tests run under the real policy. `securityHeaders.test.ts` checks that every
 * nginx location sends exactly these. The reasons are in docs/decisions.md.
 *
 * On Cloudflare, they come from a `_headers` file that
 * `scripts/hosting-files.mjs` writes from this one.
 */

/**
 * Content Security Policy: where the page may load anything from. Only its
 * own server, with one exception, and nothing may show it in a frame.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "media-src 'self'",
  "connect-src 'self'",
  // Tone.js runs its timing clock in a Web Worker made from a blob: URL.
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  // Nothing may show the app in a frame (clickjacking).
  "frame-ancestors 'none'",
].join("; ");

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "Content-Security-Policy": CONTENT_SECURITY_POLICY,
  // The same as frame-ancestors 'none', for browsers that predate it.
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  // A window this page opens can't reach back into it, and the reverse.
  "Cross-Origin-Opener-Policy": "same-origin",
  // Features the app never uses, switched off.
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

/**
 * Headers that something in front of nginx adds today. Cloudflare serves the
 * files itself, so there they're sent along with the ones above.
 */
export const HOSTING_HEADERS: Readonly<Record<string, string>> = {
  // Other sites aren't told which page a visitor came from.
  "Referrer-Policy": "same-origin",
  // Keeps the site out of search results.
  "X-Robots-Tag": "noindex, nofollow",
};

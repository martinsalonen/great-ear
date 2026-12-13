/**
 * The security headers on every response from the app's server.
 *
 * Cloudflare sends them in staging and production, from a `_headers` file that
 * `scripts/hosting-files.mjs` writes from this one. `vite preview` sends them
 * when the e2e tests run (`vite.config.ts`), so the tests run under the real
 * policy.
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
 * Headers only the deployed site sends, along with the ones above. The e2e
 * tests run without them.
 */
export const HOSTING_HEADERS: Readonly<Record<string, string>> = {
  // Other sites aren't told which page a visitor came from.
  "Referrer-Policy": "same-origin",
};

/**
 * Headers only staging sends: they keep the test copy out of search results,
 * so a search finds the live site instead.
 */
export const STAGING_HEADERS: Readonly<Record<string, string>> = {
  "X-Robots-Tag": "noindex, nofollow",
};

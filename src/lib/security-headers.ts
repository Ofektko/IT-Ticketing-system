/**
 * HTTP security headers. Static ones are set for every response in next.config.ts;
 * the Content-Security-Policy carries a fresh nonce per request, so the proxy sets it.
 * Check the result with `curl -I` or securityheaders.com / Mozilla HTTP Observatory.
 */

/** Same headers on every response (pages, API routes, files). */
export const STATIC_SECURITY_HEADERS = [
  // Browsers only ever talk to the site over HTTPS (2 years). Ignored on http://localhost.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  // Don't guess file types: an "image" that is really HTML stays an image.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // No embedding in other sites (clickjacking). CSP frame-ancestors says the same for new browsers.
  { key: "X-Frame-Options", value: "DENY" },
  // Never leak a full URL (e.g. the secret tracking link /t/<token>) to another site.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The site needs none of these browser features.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
];

/** CSP for one HTML response. Only scripts carrying this nonce (and what they load) may run. */
export function contentSecurityPolicy(nonce: string, isDev = process.env.NODE_ENV === "development") {
  return [
    "default-src 'self'",
    // 'unsafe-eval' only in `next dev` (React debugging); never in production.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // Inline style attributes (server-rendered) need 'unsafe-inline'; styles can't run code.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${isDev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}


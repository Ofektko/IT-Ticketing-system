import type { CookieOptionsWithName } from "@supabase/ssr";

/**
 * Login session cookie. httpOnly: page scripts can't read it (an injected script can't
 * steal the session); only the server talks to Supabase, so nothing in the browser needs it.
 * secure: sent over HTTPS only on Vercel (local `npm start` runs on plain http://localhost).
 */
export const SESSION_COOKIE: CookieOptionsWithName = {
  path: "/",
  sameSite: "lax",
  httpOnly: true,
  secure: process.env.VERCEL === "1",
};

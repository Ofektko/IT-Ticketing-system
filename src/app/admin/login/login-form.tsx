"use client";

import { useActionState } from "react";
import { signIn } from "./actions";

export function LoginForm({ initialError }: { initialError?: string }) {
  const [state, action, pending] = useActionState(signIn, { error: initialError });
  return (
    <form action={action} className="space-y-4" key={state.email ?? ""}>
      {state.error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{state.error}</p>
      )}
      <div>
        <label htmlFor="email" className="label">מייל</label>
        <input id="email" name="email" type="email" dir="ltr" className="field" autoComplete="username" defaultValue={state.email} required />
      </div>
      <div>
        <label htmlFor="password" className="label">סיסמה</label>
        <input id="password" name="password" type="password" dir="ltr" className="field" autoComplete="current-password" required />
      </div>
      <button className="btn w-full" disabled={pending}>{pending ? "מתחבר…" : "כניסה"}</button>
    </form>
  );
}

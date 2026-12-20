"use client";

import { useEffect } from "react";

/** Shown instead of a blank page if something fails (e.g. the database is briefly unreachable). */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-3 px-4 py-16 text-center">
      <p className="text-4xl">🛠️</p>
      <h1 className="text-2xl font-bold">משהו השתבש לרגע</h1>
      <p className="text-slate-600">
        המערכת לא הצליחה לטעון את הדף. אפשר לנסות שוב בעוד רגע. אם התקלה דחופה ולא מסתדרת – פנו טלפונית לצוות ה-IT.
      </p>
      <button onClick={reset} className="btn">ניסיון חוזר</button>
      {error.digest && <p className="text-xs text-slate-400" dir="ltr">קוד שגיאה: {error.digest}</p>}
    </main>
  );
}

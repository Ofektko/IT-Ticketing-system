import { requireStaff } from "@/lib/auth";
import { changeEmail, changePassword } from "./actions";

export const metadata = { title: "שינוי סיסמה" };

export default async function PasswordPage({ searchParams }: PageProps<"/admin/password">) {
  const staff = await requireStaff();
  const { error, ok, email_error, email_ok } = await searchParams;
  const isManager = staff.role === "manager";

  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-2xl font-bold">{isManager ? "סיסמה ומייל כניסה" : "שינוי סיסמה"}</h1>
      <p className="text-sm text-slate-600">
        משתמש: <span dir="ltr" className="font-medium">{staff.email}</span>
      </p>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-200">{String(error)}</p>}
      {ok && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800 ring-1 ring-green-200">✓ הסיסמה עודכנה</p>}

      <form action={changePassword} className="card space-y-4">
        <div>
          <label className="label" htmlFor="current">סיסמה נוכחית</label>
          <input id="current" name="current" type="password" dir="ltr" className="field" autoComplete="current-password" required />
        </div>
        <div>
          <label className="label" htmlFor="next">סיסמה חדשה</label>
          <input id="next" name="next" type="password" dir="ltr" className="field" autoComplete="new-password" minLength={10} required />
          <p className="mt-1 text-xs text-slate-500">לפחות 10 תווים. מומלץ משפט קצר שקל לזכור.</p>
        </div>
        <div>
          <label className="label" htmlFor="confirm">אימות סיסמה חדשה</label>
          <input id="confirm" name="confirm" type="password" dir="ltr" className="field" autoComplete="new-password" minLength={10} required />
        </div>
        <button className="btn w-full">עדכון סיסמה</button>
      </form>

      {isManager && (
        <section id="email" className="scroll-mt-24 space-y-3 pt-4">
          <h2 className="text-lg font-bold">שינוי מייל כניסה</h2>
          <p className="text-sm text-slate-600">
            הכתובת שבה מתחברים לאתר. הסיסמה וההרשאות נשארות כמו שהן. הודעה על השינוי תישלח לכתובת הישנה ולחדשה.
          </p>
          {email_error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-200">{String(email_error)}</p>}
          {email_ok && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800 ring-1 ring-green-200">✓ מייל הכניסה עודכן. מעכשיו מתחברים עם הכתובת החדשה.</p>}
          <form action={changeEmail} className="card space-y-4">
            <div>
              <label className="label" htmlFor="new-email">מייל כניסה חדש</label>
              <input id="new-email" name="email" type="email" dir="ltr" className="field" autoComplete="email" maxLength={200} required />
            </div>
            <div>
              <label className="label" htmlFor="email-current">סיסמה נוכחית (לאימות)</label>
              <input id="email-current" name="current" type="password" dir="ltr" className="field" autoComplete="current-password" required />
            </div>
            <button className="btn w-full">עדכון מייל</button>
          </form>
        </section>
      )}
    </div>
  );
}

import { requireStaff } from "@/lib/auth";
import { changePassword } from "./actions";

export const metadata = { title: "שינוי סיסמה" };

export default async function PasswordPage({ searchParams }: PageProps<"/admin/password">) {
  const staff = await requireStaff();
  const { error, ok } = await searchParams;

  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-2xl font-bold">שינוי סיסמה</h1>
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
    </div>
  );
}

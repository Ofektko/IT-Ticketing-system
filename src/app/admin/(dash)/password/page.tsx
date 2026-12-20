import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { changeEmail, changePassword, resetTechPassword } from "./actions";

export const metadata = { title: "שינוי סיסמה" };

export default async function PasswordPage({ searchParams }: PageProps<"/admin/password">) {
  const staff = await requireStaff();
  // Technicians' passwords are managed by the manager only.
  if (staff.role !== "manager") redirect("/admin");
  const { error, ok, email_error, email_ok, tech_error, tech_ok } = await searchParams;
  const { data: techs } = await createAdminClient()
    .from("technicians").select("id, full_name, email").eq("role", "tech").eq("active", true).order("full_name");

  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-2xl font-bold">סיסמאות ומייל כניסה</h1>
      <p className="text-sm text-slate-600">
        משתמש: <span dir="ltr" className="font-medium">{staff.email}</span>
      </p>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-200">{String(error)}</p>}
      {ok && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800 ring-1 ring-green-200">✓ הסיסמה עודכנה</p>}

      <h2 className="text-lg font-bold">הסיסמה שלך</h2>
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

      <section id="tech" className="scroll-mt-24 space-y-3 pt-4">
        <h2 className="text-lg font-bold">איפוס סיסמה למשתמש הטכנאים</h2>
        <p className="text-sm text-slate-600">
          הטכנאים לא יכולים לשנות את הסיסמה בעצמם. כאן קובעים להם סיסמה חדשה. למשתמש נשלחת הודעה שהסיסמה אופסה, בלי הסיסמה עצמה.
        </p>
        {tech_error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-200">{String(tech_error)}</p>}
        {tech_ok && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800 ring-1 ring-green-200">✓ הסיסמה של {String(tech_ok)} אופסה.</p>}
        {(techs ?? []).length === 0 ? (
          <p className="card text-sm text-slate-600">אין משתמשי טכנאים פעילים.</p>
        ) : (
          <form action={resetTechPassword} className="card space-y-4">
            <div>
              <label className="label" htmlFor="tech-user">משתמש</label>
              <select id="tech-user" name="user_id" className="field" required defaultValue={techs!.length === 1 ? techs![0].id : ""}>
                {techs!.length > 1 && <option value="" disabled>בחרו משתמש…</option>}
                {techs!.map((t) => (
                  <option key={t.id} value={t.id}>{t.full_name} ({t.email})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="tech-next">סיסמה חדשה</label>
              <input id="tech-next" name="next" type="password" dir="ltr" className="field" autoComplete="new-password" minLength={10} required />
              <p className="mt-1 text-xs text-slate-500">לפחות 10 תווים.</p>
            </div>
            <div>
              <label className="label" htmlFor="tech-confirm">אימות סיסמה חדשה</label>
              <input id="tech-confirm" name="confirm" type="password" dir="ltr" className="field" autoComplete="new-password" minLength={10} required />
            </div>
            <div>
              <label className="label" htmlFor="tech-current">הסיסמה שלך (לאימות)</label>
              <input id="tech-current" name="current" type="password" dir="ltr" className="field" autoComplete="current-password" required />
            </div>
            <button className="btn w-full">איפוס סיסמה</button>
          </form>
        )}
      </section>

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
    </div>
  );
}

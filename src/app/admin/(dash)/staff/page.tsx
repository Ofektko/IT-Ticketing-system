import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { CATEGORIES, CATEGORY_KEYS } from "@/lib/constants";
import { ConfirmButton } from "@/components/confirm-button";
import { changeStaffRole, createStaff, createTeam, deleteTeam, setStaffActive, updateRouting, updateStaff, updateTeam } from "./actions";

export const metadata = { title: "משתמשים וצוותים" };

const ROLE_LABEL = { manager: "מנהל", tech: "טכנאי" } as const;

export default async function StaffAdminPage({ searchParams }: PageProps<"/admin/staff">) {
  const me = await requireStaff();
  if (me.role !== "manager") redirect("/admin");
  const { error, ok } = await searchParams;

  const supabase = await createClient();
  const [{ data: users }, { data: teams }, { data: routing }] = await Promise.all([
    supabase
      .from("technicians")
      .select("id, full_name, email, team, role, active")
      .order("active", { ascending: false })
      .order("full_name"),
    supabase.from("teams").select("slug, name, notify_email").order("slug"),
    supabase.from("category_routing").select("category, team"),
  ]);
  const routeOf = (c: string) => routing?.find((r) => r.category === c)?.team ?? "";
  const routedCount = (slug: string) => routing?.filter((r) => r.team === slug).length ?? 0;
  const usersCount = (slug: string) => users?.filter((u) => u.team === slug).length ?? 0;

  const teamOptions = (
    <>
      <option value="-">ללא צוות (רואה את כל הצוותים)</option>
      {teams?.map((t) => <option key={t.slug} value={t.slug}>צוות {t.name}</option>)}
    </>
  );

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold">משתמשים וצוותים</h1>
        <p className="text-sm text-slate-600">
          כניסות למערכת, הצוותים והניתוב האוטומטי של סוגי פניות. שמות ב&quot;גורם מטפל&quot; ופרטי קשר לצוותים –
          ב<Link href="/admin/handlers" className="font-medium text-violet-700 underline">הגדרות</Link>.
        </p>
      </div>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-200">{String(error)}</p>}
      {ok && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800 ring-1 ring-green-200">✓ {String(ok)}</p>}

      {/* ---------- Logins ---------- */}
      <section id="users" className="scroll-mt-24 space-y-3">
        <div>
          <h2 className="text-lg font-bold">משתמשי כניסה</h2>
          <p className="text-sm text-slate-600">
            <b>צוות</b> קובע איזה תור נפתח כברירת מחדל. <b>מנהל</b> רואה גם דירוגים, נתונים ומסך זה.
            <b> השבתה</b> חוסמת את הכניסה מיד; ההיסטוריה נשמרת. איפוס סיסמה לטכנאים –
            ב<Link href="/admin/password#tech" className="font-medium text-violet-700 underline">סיסמאות</Link>.
          </p>
        </div>

        <ul className="card divide-y divide-slate-100 p-0">
          {users?.map((u) => (
            <li key={u.id} className={`space-y-2 px-4 py-3 ${u.active ? "" : "opacity-60"}`}>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span dir="ltr" className="font-medium">{u.email}</span>
                <span className={`badge ${u.role === "manager" ? "bg-amber-300 text-amber-950" : "bg-slate-100 text-slate-700"}`}>
                  {ROLE_LABEL[u.role as keyof typeof ROLE_LABEL]}
                </span>
                {!u.active && <span className="badge bg-red-100 text-red-800">מושבת</span>}
                {u.id === me.id && <span className="text-xs text-slate-500">(את/ה)</span>}
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <form action={updateStaff.bind(null, u.id)} className="flex min-w-64 flex-1 flex-wrap items-end gap-2">
                  <input
                    name="full_name"
                    defaultValue={u.full_name}
                    aria-label={`שם תצוגה: ${u.full_name}`}
                    required
                    minLength={2}
                    maxLength={80}
                    className="field min-w-40 flex-1 py-1.5"
                  />
                  <select name="team" defaultValue={u.team ?? "-"} aria-label={`צוות: ${u.full_name}`} className="field w-auto py-1.5">
                    {teamOptions}
                  </select>
                  <button className="btn-secondary px-3 py-1.5 text-sm">שמירה</button>
                </form>
                {u.id !== me.id && (
                  <form action={setStaffActive.bind(null, u.id, !u.active)}>
                    {u.active ? (
                      <ConfirmButton
                        message={`להשבית את ${u.full_name}?\nהכניסה תיחסם מיד. אפשר להפעיל מחדש בכל רגע.`}
                        className="btn-secondary border-red-200 py-1.5 text-sm text-red-700 hover:bg-red-50"
                      >
                        השבתה
                      </ConfirmButton>
                    ) : (
                      <button className="btn-secondary py-1.5 text-sm">הפעלה מחדש</button>
                    )}
                  </form>
                )}
              </div>
              {u.id !== me.id && u.active && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-slate-600 hover:text-slate-900">שינוי הרשאה</summary>
                  <form action={changeStaffRole.bind(null, u.id)} className="mt-2 flex flex-wrap items-end gap-2">
                    <select name="role" defaultValue={u.role} aria-label={`הרשאה: ${u.full_name}`} className="field w-auto py-1.5">
                      <option value="tech">טכנאי</option>
                      <option value="manager">מנהל</option>
                    </select>
                    <input
                      name="current"
                      type="password"
                      dir="ltr"
                      required
                      autoComplete="current-password"
                      placeholder="הסיסמה שלך (לאימות)"
                      aria-label="הסיסמה שלך (לאימות)"
                      className="field w-56 py-1.5"
                    />
                    <button className="btn-secondary px-3 py-1.5 text-sm">עדכון הרשאה</button>
                  </form>
                </details>
              )}
            </li>
          ))}
          {!users?.length && <li className="px-4 py-6 text-center text-slate-500">אין משתמשים</li>}
        </ul>

        <details className="card" open={!users?.length}>
          <summary className="cursor-pointer font-semibold">+ משתמש חדש</summary>
          <form action={createStaff} className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="new-email">מייל כניסה</label>
              <input id="new-email" name="email" type="email" dir="ltr" required maxLength={200} autoComplete="off" className="field" />
            </div>
            <div>
              <label className="label" htmlFor="new-name">שם תצוגה</label>
              <input id="new-name" name="full_name" required minLength={2} maxLength={80} className="field" />
              <p className="mt-1 text-xs text-slate-500">למשתמש משותף: למשל &quot;משתמש טכנאים&quot;.</p>
            </div>
            <div>
              <label className="label" htmlFor="new-team">צוות</label>
              <select id="new-team" name="team" defaultValue="-" className="field">{teamOptions}</select>
            </div>
            <div>
              <label className="label" htmlFor="new-role">הרשאה</label>
              <select id="new-role" name="role" defaultValue="tech" className="field">
                <option value="tech">טכנאי</option>
                <option value="manager">מנהל</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="new-password">סיסמה ראשונית</label>
              <input id="new-password" name="password" type="password" dir="ltr" required minLength={10} maxLength={72} autoComplete="new-password" className="field" />
              <p className="mt-1 text-xs text-slate-500">לפחות 10 תווים. לא נשלחת במייל.</p>
            </div>
            <div>
              <label className="label" htmlFor="new-current">הסיסמה שלך (לאימות)</label>
              <input id="new-current" name="current" type="password" dir="ltr" required autoComplete="current-password" className="field" />
            </div>
            <button className="btn sm:col-span-2">יצירת משתמש</button>
          </form>
        </details>
      </section>

      {/* ---------- Teams ---------- */}
      <section id="teams" className="scroll-mt-24 space-y-3">
        <div>
          <h2 className="text-lg font-bold">צוותים</h2>
          <p className="text-sm text-slate-600">
            <b>מיילים להתראה</b> – מקבלים מייל על כל פנייה חדשה או מועברת לצוות (כמה כתובות – מופרדות בפסיק).
            מחיקה אפשרית רק לצוות שאין לו פניות, משתמשים או סוגי פניות מנותבים.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {teams?.map((t) => (
            <div key={t.slug} className="card space-y-3">
              <form action={updateTeam.bind(null, t.slug)} className="space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-semibold">צוות {t.name}</h3>
                  <span dir="ltr" className="text-xs text-slate-500">{t.slug}</span>
                </div>
                <p className="text-xs text-slate-500">
                  {routedCount(t.slug)} סוגי פניות מנותבים · {usersCount(t.slug)} משתמשים
                </p>
                <div>
                  <label className="label" htmlFor={`name-${t.slug}`}>שם הצוות</label>
                  <input id={`name-${t.slug}`} name="name" defaultValue={t.name} required maxLength={40} className="field" />
                </div>
                <div>
                  <label className="label" htmlFor={`notify-${t.slug}`}>מיילים להתראה</label>
                  <input id={`notify-${t.slug}`} name="notify_email" defaultValue={t.notify_email ?? ""} dir="ltr" maxLength={500} className="field" />
                </div>
                <button className="btn w-full">שמירה</button>
              </form>
              {routedCount(t.slug) === 0 && usersCount(t.slug) === 0 && (
                <form action={deleteTeam.bind(null, t.slug)}>
                  <ConfirmButton
                    message={`למחוק את צוות ${t.name}?`}
                    className="btn-secondary w-full border-red-200 py-1.5 text-sm text-red-700 hover:bg-red-50"
                  >
                    מחיקת הצוות
                  </ConfirmButton>
                </form>
              )}
            </div>
          ))}
        </div>
        <details className="card">
          <summary className="cursor-pointer font-semibold">+ צוות חדש</summary>
          <form action={createTeam} className="mt-4 grid gap-3 sm:grid-cols-3 sm:items-end">
            <div>
              <label className="label" htmlFor="team-name">שם הצוות</label>
              <input id="team-name" name="name" required maxLength={40} className="field" />
            </div>
            <div>
              <label className="label" htmlFor="team-slug">מזהה באנגלית</label>
              <input id="team-slug" name="slug" required dir="ltr" pattern="[a-z][a-z0-9\-]{1,19}" maxLength={20} placeholder="e.g. storm" className="field" />
            </div>
            <div>
              <label className="label" htmlFor="team-notify">מיילים להתראה</label>
              <input id="team-notify" name="notify_email" dir="ltr" maxLength={500} className="field" />
            </div>
            <p className="text-xs text-slate-500 sm:col-span-3">המזהה קבוע ולא ניתן לשינוי אחר כך (אותיות קטנות באנגלית, ספרות ומקף). השם ניתן לשינוי.</p>
            <button className="btn sm:col-span-3">הוספת צוות</button>
          </form>
        </details>
      </section>

      {/* ---------- Routing ---------- */}
      <section id="routing" className="scroll-mt-24 space-y-3">
        <div>
          <h2 className="text-lg font-bold">ניתוב פניות</h2>
          <p className="text-sm text-slate-600">
            לאיזה צוות נכנסת כל פנייה חדשה לפי סוג הבקשה. שינוי חל על פניות חדשות בלבד; פניות פתוחות מעבירים ידנית מדף הפנייה.
          </p>
        </div>
        <form action={updateRouting} className="card space-y-4">
          <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {CATEGORY_KEYS.map((c) => (
              <label key={c} className="flex items-center justify-between gap-3 border-b border-slate-100 py-1.5 text-sm">
                <span>{CATEGORIES[c]}</span>
                <select name={`cat_${c}`} defaultValue={routeOf(c)} required className="field w-36 shrink-0 py-1.5">
                  {!routeOf(c) && <option value="" disabled>בחרו…</option>}
                  {teams?.map((t) => <option key={t.slug} value={t.slug}>{t.name}</option>)}
                </select>
              </label>
            ))}
          </div>
          <button className="btn w-full">שמירת ניתוב</button>
        </form>
        <p className="text-xs text-slate-500">
          צוותים כרגע: {teams?.map((t) => `${t.name} (${routedCount(t.slug)})`).join(" · ")}
          {teams?.some((t) => routedCount(t.slug) === 0) && " – לצוות בלי סוגי פניות לא ייכנסו פניות חדשות אוטומטית."}
        </p>
      </section>
    </div>
  );
}

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { ConfirmButton } from "@/components/confirm-button";
import { SLA_CLASS_KEYS, SLA_CLASSES, slaTargetsFromRows } from "@/lib/sla";
import { formatWorkHours } from "@/lib/duration";
import { addHandler, deleteHandler, renameHandler, sendTestEmail, setHandlerActive, updateMoveApprover, updateSlaTargets, updateTeamContact } from "./actions";

export const metadata = { title: "הגדרות" };

export default async function SettingsPage({ searchParams }: PageProps<"/admin/handlers">) {
  const staff = await requireStaff();
  if (staff.role !== "manager") redirect("/admin");
  const { error, ok } = await searchParams;

  const supabase = await createClient();
  const [{ data: handlers }, { data: teams }, { data: settings }, { data: usageRows }, { data: slaRows }] = await Promise.all([
    supabase.from("handlers").select("id, full_name, active").order("active", { ascending: false }).order("full_name"),
    supabase.from("teams").select("slug, name, contact_civil_phone, contact_red_phone, contact_voip, contact_note").order("slug"),
    supabase.from("org_settings").select("key, value"),
    supabase.rpc("usage_stats"),
    supabase.from("sla_targets").select("urgency, hours"),
  ]);
  const slaTargets = slaTargetsFromRows(slaRows);
  const usage = (usageRows as { db_bytes: number; storage_bytes: number; files: number; tickets: number }[] | null)?.[0];
  const retentionDays = Math.max(30, Number(process.env.ATTACHMENT_RETENTION_DAYS) || 180);
  const mailFrom = process.env.SMTP_HOST ? process.env.MAIL_FROM || process.env.SMTP_USER : "";
  const setting = (k: string) => settings?.find((s) => s.key === k)?.value ?? "";

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <h1 className="text-2xl font-bold">הגדרות</h1>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-200">{String(error)}</p>}
      {ok && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800 ring-1 ring-green-200">✓ {String(ok)}</p>}

      {usage && (
        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-bold">ניצול המכסה החינמית</h2>
            <p className="text-sm text-slate-600">
              {usage.tickets.toLocaleString("he-IL")} פניות במערכת. קבצים מצורפים נמחקים אוטומטית {retentionDays} ימים
              אחרי סגירת הפנייה – הפניות עצמן והסטטיסטיקה נשמרות לתמיד.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Meter label="מסד נתונים" used={usage.db_bytes} limit={500 * 1024 ** 2} />
            <Meter label={`קבצים מצורפים (${usage.files})`} used={usage.storage_bytes} limit={1024 ** 3} />
          </div>
        </section>
      )}

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-bold">בדיקת שליחת מיילים</h2>
          <p className="text-sm text-slate-600">
            {mailFrom ? <>המיילים יוצאים מ-<span dir="ltr">{mailFrom}</span>. </> : <>שרת הדואר לא מוגדר – מיילים לא נשלחים. </>}
            כל מייל שנשלח (או נכשל) מתועד גם בהיסטוריה של הפנייה.
          </p>
        </div>
        <form action={sendTestEmail} className="card flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex-1 text-sm font-medium">
            שליחת מייל בדיקה אל
            <input name="to" type="email" dir="ltr" required maxLength={200} defaultValue={staff.email} className="field mt-1" />
          </label>
          <button className="btn">שליחה</button>
        </form>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-bold">יעדי SLA</h2>
          <p className="text-sm text-slate-600">
            תוך כמה שעות עבודה (א׳–ה׳ 09:00–17:00) פנייה צריכה להיסגר, מרגע הפתיחה. תקלה משביתה = פנייה בדחיפות
            קריטית; כל השאר שגרתיות. זמן ההמתנה לתגובת הלקוח לא נספר.
            פנייה פתוחה שעברה את היעד מסומנת &quot;נדרש טיפול בדחיפות&quot; בתור, ו-75% מהיעד מסומן &quot;קרובה ליעד&quot;.
            8 שעות = יום עבודה, חגים לא מנוכים.
          </p>
          <p className="text-sm text-slate-600">
            זמן טיפול (באנליטיקה) נמדד מהרגע שהפנייה נלקחה לטיפול, כלומר יצאה מ&quot;חדשה&quot; או שויך לה גורם מטפל, ועד הסגירה.
            החציון הוא הזמן שחצי מהפניות טופלו מהר ממנו, ולכן פנייה חריגה אחת לא משפיעה עליו.
            פתיחה מחדש נספרת לפי תאריך הפתיחה מחדש, ומשויכת לגורם המטפל ולצוות שסגרו את הפנייה.
          </p>
        </div>
        <form action={updateSlaTargets} className="card grid gap-3 sm:grid-cols-2 sm:items-end">
          {SLA_CLASS_KEYS.map((u) => (
            <div key={u}>
              <label className="label" htmlFor={`sla-${u}`}>{SLA_CLASSES[u]}</label>
              <input
                id={`sla-${u}`}
                name={u}
                type="number"
                min={0.5}
                max={400}
                step={0.5}
                required
                defaultValue={slaTargets[u]}
                className="field"
                dir="ltr"
                aria-describedby={`sla-${u}-hint`}
              />
              <p id={`sla-${u}-hint`} className="mt-1 text-xs text-slate-500">{formatWorkHours(slaTargets[u])}</p>
            </div>
          ))}
          <button className="btn sm:col-span-2">שמירה</button>
        </form>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-bold">פרטי קשר לצוותים</h2>
          <p className="text-sm text-slate-600">מוצגים לפונה בדף המעקב, לצוות שמטפל כרגע בפנייה. שדה ריק לא יוצג.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {teams?.map((t) => (
            <form key={t.slug} action={updateTeamContact.bind(null, t.slug)} className="card space-y-3">
              <h3 className="font-semibold">צוות {t.name}</h3>
              <div>
                <label className="label" htmlFor={`civil-${t.slug}`}>טלפון אזרחי</label>
                <input id={`civil-${t.slug}`} name="contact_civil_phone" defaultValue={t.contact_civil_phone ?? ""} className="field" dir="ltr" inputMode="tel" maxLength={40} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label" htmlFor={`red-${t.slug}`}>טלפון אדום</label>
                  <input id={`red-${t.slug}`} name="contact_red_phone" defaultValue={t.contact_red_phone ?? ""} className="field" dir="ltr" inputMode="tel" maxLength={40} />
                </div>
                <div>
                  <label className="label" htmlFor={`voip-${t.slug}`}>VoIP</label>
                  <input id={`voip-${t.slug}`} name="contact_voip" defaultValue={t.contact_voip ?? ""} className="field" dir="ltr" inputMode="tel" maxLength={40} />
                </div>
              </div>
              <div>
                <label className="label" htmlFor={`note-${t.slug}`}>שעות זמינות</label>
                <input id={`note-${t.slug}`} name="contact_note" defaultValue={t.contact_note ?? ""} className="field" maxLength={200} />
              </div>
              <button className="btn w-full">שמירה</button>
            </form>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-bold">אישור העברת עמדות</h2>
          <p className="text-sm text-slate-600">
            מוצג לפונה בחלון קופץ כשהוא בוחר &quot;בקשה להעברת עמדות&quot;. הפונה חייב לאשר שקיבל אישור ולצרף אותו.
          </p>
        </div>
        <form action={updateMoveApprover} className="card grid gap-3 sm:grid-cols-3 sm:items-end">
          <div>
            <label className="label" htmlFor="move_approver_title">תפקיד / גורם</label>
            <input id="move_approver_title" name="move_approver_title" defaultValue={setting("move_approver_title")} className="field" maxLength={60} />
          </div>
          <div>
            <label className="label" htmlFor="move_approver_name">שם</label>
            <input id="move_approver_name" name="move_approver_name" defaultValue={setting("move_approver_name")} className="field" maxLength={60} />
          </div>
          <div>
            <label className="label" htmlFor="move_approver_phone">טלפון</label>
            <input id="move_approver_phone" name="move_approver_phone" defaultValue={setting("move_approver_phone")} className="field" dir="ltr" inputMode="tel" maxLength={40} />
          </div>
          <button className="btn sm:col-span-3">שמירה</button>
        </form>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-bold">גורמים מטפלים</h2>
          <p className="text-sm text-slate-600">
            השמות ברשימת &quot;גורם מטפל&quot;. לשינוי שם – עורכים ולוחצים ✓.
            <b> הסתרה</b> – השם לא יופיע לבחירה אבל יישאר בפניות שטופלו (מומלץ למי שעזב).
            <b> מחיקה</b> – הסרה לצמיתות, גם מהפניות ומהסטטיסטיקה (מתאים לשם שנוסף בטעות).
          </p>
        </div>
        <form action={addHandler} className="card flex items-end gap-3">
          <div className="flex-1">
            <label className="label" htmlFor="full_name">שם מלא</label>
            <input id="full_name" name="full_name" required minLength={2} maxLength={80} className="field" />
          </div>
          <button className="btn">הוספה</button>
        </form>
        <ul className="card divide-y divide-slate-100 p-0">
          {handlers?.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
              <form action={renameHandler.bind(null, h.id)} className="flex min-w-48 flex-1 items-center gap-2">
                <input
                  name="full_name"
                  defaultValue={h.full_name}
                  aria-label={`שם: ${h.full_name}`}
                  required
                  minLength={2}
                  maxLength={80}
                  className={`field py-1.5 ${h.active ? "" : "text-slate-400 line-through"}`}
                />
                <button className="btn-secondary px-3 py-1.5 text-sm" title="שמירת שם">✓</button>
              </form>
              <form action={setHandlerActive.bind(null, h.id, !h.active)}>
                <button className="btn-secondary py-1.5 text-sm">{h.active ? "הסתרה" : "החזרה"}</button>
              </form>
              <form action={deleteHandler.bind(null, h.id)}>
                <ConfirmButton
                  message={`למחוק לצמיתות את "${h.full_name}"?\nפניות שמשויכות לשם יישארו ללא גורם מטפל, גם בסטטיסטיקה.`}
                  className="btn-secondary border-red-200 py-1.5 text-sm text-red-700 hover:bg-red-50"
                >
                  מחיקה
                </ConfirmButton>
              </form>
            </li>
          ))}
          {!handlers?.length && <li className="px-4 py-6 text-center text-slate-500">אין עדיין שמות ברשימה</li>}
        </ul>
      </section>
    </div>
  );
}

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = Math.min(100, (used / limit) * 100);
  const mb = (b: number) => (b / 1024 ** 2).toLocaleString("he-IL", { maximumFractionDigits: 1 });
  const color = pct > 80 ? "bg-red-500" : pct > 60 ? "bg-amber-500" : "bg-green-500";
  return (
    <div className="card space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">{label}</span>
        <span className="text-sm text-slate-600" dir="ltr">{mb(used)} / {mb(limit)} MB</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.max(pct, 1)}%` }} />
      </div>
      <p className="text-xs text-slate-500">{pct.toFixed(1)}% מהמכסה החינמית</p>
    </div>
  );
}

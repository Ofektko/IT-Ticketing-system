import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { addHandler, setHandlerActive, updateTeamContact } from "./actions";

export const metadata = { title: "הגדרות" };

export default async function SettingsPage({ searchParams }: PageProps<"/admin/handlers">) {
  const staff = await requireStaff();
  if (staff.role !== "manager") redirect("/admin");
  const { error, ok } = await searchParams;

  const supabase = await createClient();
  const [{ data: handlers }, { data: teams }] = await Promise.all([
    supabase.from("handlers").select("id, full_name, active").order("active", { ascending: false }).order("full_name"),
    supabase.from("teams").select("slug, name, contact_phone, contact_email, contact_note").order("slug"),
  ]);

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <h1 className="text-2xl font-bold">הגדרות</h1>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-200">{String(error)}</p>}
      {ok && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800 ring-1 ring-green-200">✓ {String(ok)}</p>}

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
                <label className="label" htmlFor={`phone-${t.slug}`}>טלפון</label>
                <input id={`phone-${t.slug}`} name="contact_phone" defaultValue={t.contact_phone ?? ""} className="field" dir="ltr" inputMode="tel" maxLength={40} />
              </div>
              <div>
                <label className="label" htmlFor={`email-${t.slug}`}>מייל</label>
                <input id={`email-${t.slug}`} name="contact_email" type="email" defaultValue={t.contact_email ?? ""} className="field" dir="ltr" maxLength={120} />
              </div>
              <div>
                <label className="label" htmlFor={`note-${t.slug}`}>הערה (למשל שעות זמינות)</label>
                <input id={`note-${t.slug}`} name="contact_note" defaultValue={t.contact_note ?? ""} className="field" maxLength={200} />
              </div>
              <button className="btn w-full">שמירה</button>
            </form>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-bold">גורמים מטפלים</h2>
          <p className="text-sm text-slate-600">
            השמות ברשימת &quot;גורם מטפל&quot;. שם מוסתר לא יופיע לבחירה, אבל יישאר בפניות שכבר טופלו (לצורך הסטטיסטיקה).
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
            <li key={h.id} className="flex items-center justify-between px-5 py-2.5">
              <span className={h.active ? "" : "text-slate-400 line-through"}>{h.full_name}</span>
              <form action={setHandlerActive.bind(null, h.id, !h.active)}>
                <button className="btn-secondary py-1 text-sm">{h.active ? "הסתרה" : "החזרה לרשימה"}</button>
              </form>
            </li>
          ))}
          {!handlers?.length && <li className="px-4 py-6 text-center text-slate-500">אין עדיין שמות ברשימה</li>}
        </ul>
      </section>
    </div>
  );
}

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { addHandler, setHandlerActive } from "./actions";

export const metadata = { title: "גורמים מטפלים" };

export default async function HandlersPage({ searchParams }: PageProps<"/admin/handlers">) {
  const staff = await requireStaff();
  if (staff.role !== "manager") redirect("/admin");
  const { error } = await searchParams;

  const supabase = await createClient();
  const { data: handlers } = await supabase
    .from("handlers")
    .select("id, full_name, active")
    .order("active", { ascending: false })
    .order("full_name");

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">גורמים מטפלים</h1>
      <p className="text-sm text-slate-600">
        השמות שמופיעים ברשימת &quot;גורם מטפל&quot; בפניות. שם שמוסתר לא יופיע לבחירה,
        אבל יישאר בפניות שכבר טופלו (לצורך הסטטיסטיקה).
      </p>
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{String(error)}</p>}

      <form action={addHandler} className="card flex items-end gap-3">
        <div className="flex-1">
          <label className="label" htmlFor="full_name">שם מלא</label>
          <input id="full_name" name="full_name" required minLength={2} maxLength={80} className="field" />
        </div>
        <button className="btn">הוספה</button>
      </form>

      <ul className="card divide-y p-0">
        {handlers?.map((h) => (
          <li key={h.id} className="flex items-center justify-between px-4 py-2.5">
            <span className={h.active ? "" : "text-slate-400 line-through"}>{h.full_name}</span>
            <form action={setHandlerActive.bind(null, h.id, !h.active)}>
              <button className="btn-secondary py-1 text-sm">{h.active ? "הסתרה" : "החזרה לרשימה"}</button>
            </form>
          </li>
        ))}
        {!handlers?.length && <li className="px-4 py-6 text-center text-slate-500">אין עדיין שמות ברשימה</li>}
      </ul>
    </div>
  );
}

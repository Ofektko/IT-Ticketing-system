import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { ORG } from "@/lib/org";
import { signOut } from "../login/actions";

export default async function DashLayout({ children }: LayoutProps<"/admin">) {
  const staff = await requireStaff();
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="bg-gradient-to-l from-blue-600 to-indigo-600 text-white shadow-md">
        <div className="mx-auto flex max-w-[110rem] items-center justify-between gap-4 px-4 py-3">
          <Link href="/admin" className="flex items-center gap-2 font-bold">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/30">🛠️</span>
            {ORG.shortName}
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-blue-100">{staff.full_name}</span>
            <Link href="/admin/password" className="rounded-lg px-2 py-1 font-semibold hover:bg-white/15" title="שינוי סיסמה">🔑 סיסמה</Link>
            {staff.role === "manager" && (
              <>
                <Link href="/admin/handlers" className="rounded-lg px-2 py-1 font-semibold hover:bg-white/15">⚙️ הגדרות</Link>
                <span className="badge bg-amber-300 text-amber-950">מנהל</span>
              </>
            )}
            <form action={signOut}>
              <button className="rounded-xl bg-white/15 px-3 py-1.5 font-medium ring-1 ring-white/30 transition hover:bg-white/25">יציאה</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[110rem] flex-1 px-4 py-6">{children}</main>
    </div>
  );
}

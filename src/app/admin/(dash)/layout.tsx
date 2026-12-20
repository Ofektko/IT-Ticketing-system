import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { ORG } from "@/lib/org";
import { signOut } from "../login/actions";
import { ThemeToggle } from "@/components/theme-toggle";

export default async function DashLayout({ children }: LayoutProps<"/admin">) {
  const staff = await requireStaff();
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b border-white/70 bg-surface/70 shadow-[0_6px_24px_-16px_rgb(124_58_237/0.35)] backdrop-blur-xl dark:border-white/10">
        <div className="mx-auto flex max-w-[110rem] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
          <Link href="/admin" className="flex items-center gap-2 font-bold">
            <span className="bg-brand-soft flex h-9 w-9 items-center justify-center rounded-xl shadow-md shadow-violet-500/30">🛠️</span>
            <span className="text-brand text-lg font-extrabold">{ORG.shortName}</span>
          </Link>
          <div className="flex flex-wrap items-center gap-1 text-sm sm:gap-3">
            <span className="hidden text-slate-500 md:inline">{staff.full_name}</span>
            {staff.role === "manager" && (
              <Link href="/admin/password" className="rounded-lg px-2 py-1 font-semibold hover:bg-violet-50 text-slate-700" title="סיסמאות ומייל כניסה">🔑 סיסמה</Link>
            )}
            {staff.role === "manager" && (
              <>
                <Link href="/admin/analytics" className="rounded-lg px-2 py-1 font-semibold hover:bg-violet-50 text-slate-700">📊 נתונים</Link>
                <Link href="/admin/staff" className="rounded-lg px-2 py-1 font-semibold hover:bg-violet-50 text-slate-700">👥 משתמשים</Link>
                <Link href="/admin/handlers" className="rounded-lg px-2 py-1 font-semibold hover:bg-violet-50 text-slate-700">⚙️ הגדרות</Link>
                <span className="badge hidden bg-amber-300 text-amber-950 sm:inline-flex">מנהל</span>
              </>
            )}
            <ThemeToggle className="h-9 w-9" />
            <form action={signOut}>
              <button className="rounded-xl bg-surface/80 px-3 py-1.5 font-medium text-slate-700 ring-1 ring-slate-200 transition hover:bg-violet-50">יציאה</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[110rem] flex-1 px-4 py-6">{children}</main>
    </div>
  );
}

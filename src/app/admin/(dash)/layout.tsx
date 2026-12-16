import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { ORG } from "@/lib/org";
import { signOut } from "../login/actions";

export default async function DashLayout({ children }: LayoutProps<"/admin">) {
  const staff = await requireStaff();
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[110rem] items-center justify-between gap-4 px-4 py-3">
          <Link href="/admin" className="flex items-center gap-2 font-bold">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">🛠️</span>
            {ORG.shortName}
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-slate-600">{staff.full_name}</span>
            {staff.role === "manager" && (
              <>
                <Link href="/admin/handlers" className="text-blue-700 hover:underline">גורמים מטפלים</Link>
                <span className="badge bg-amber-100 text-amber-800">מנהל</span>
              </>
            )}
            <form action={signOut}>
              <button className="btn-secondary py-1.5">יציאה</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[110rem] flex-1 px-4 py-6">{children}</main>
    </div>
  );
}

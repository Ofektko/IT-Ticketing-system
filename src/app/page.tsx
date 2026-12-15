import Link from "next/link";
import { TicketForm } from "./ticket-form";
import { ORG } from "@/lib/org";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10">
      <header className="mb-6 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-2xl text-white">🛠️</div>
        <h1 className="text-2xl font-bold">{ORG.title}</h1>
        <p className="mt-1 text-slate-600">{ORG.subtitle}</p>
      </header>

      <div role="note" className="mb-6 rounded-xl border-2 border-red-300 bg-red-50 p-4 text-center font-semibold text-red-800">
        ⚠️ חל איסור לשתף מידע מסווג בדף זה
      </div>

      <div className="card">
        <TicketForm floors={ORG.floors} />
      </div>

      <p className="mt-6 text-center text-xs text-slate-500">
        בסיום תקבלו מספר פנייה וקישור למעקב אחר הטיפול.
        <span className="mx-2">·</span>
        <Link href="/admin" className="underline hover:text-slate-700">כניסת טכנאים</Link>
      </p>
    </main>
  );
}

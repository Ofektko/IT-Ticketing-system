import Link from "next/link";
import { TicketForm } from "./ticket-form";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10">
      <header className="mb-8 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-2xl text-white">🛠️</div>
        <h1 className="text-2xl font-bold">פתיחת קריאת שירות – מחשוב</h1>
        <p className="mt-2 text-sm text-slate-600">
          מלאו את הטופס ונחזור אליכם בהקדם. בסיום תקבלו מספר קריאה וקישור למעקב אחר הטיפול.
        </p>
      </header>
      <div className="card">
        <TicketForm />
      </div>
      <p className="mt-6 text-center text-xs text-slate-500">
        תקלה קריטית שמשביתה עבודה? סמנו דחיפות &quot;קריטית&quot; ונטפל בה בעדיפות עליונה.
        <span className="mx-2">·</span>
        <Link href="/admin" className="underline hover:text-slate-700">כניסת טכנאים</Link>
      </p>
    </main>
  );
}

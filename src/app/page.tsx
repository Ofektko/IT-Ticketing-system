import { connection } from "next/server";
import { TicketForm } from "./ticket-form";
import { ORG } from "@/lib/org";
import { getMoveApprover } from "@/lib/settings";
import { ThemeToggle } from "@/components/theme-toggle";

export default async function Home() {
  await connection(); // read the current approver on every visit, not at build time
  const moveApprover = await getMoveApprover();
  return (
    <div className="relative flex-1">
      <main className="mx-auto w-full max-w-2xl px-4 pt-6 pb-12 sm:pt-10">
        <header className="mb-6 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="bg-brand-soft flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-3xl shadow-lg shadow-violet-500/30">
              🛠️
            </div>
            <div>
              <h1 className="text-brand text-2xl leading-tight font-extrabold text-balance sm:text-3xl">{ORG.title}</h1>
              <p className="mt-0.5 text-slate-600">{ORG.subtitle}</p>
            </div>
          </div>
          <ThemeToggle />
        </header>

        <div className="card p-5 sm:p-8">
          <div
            role="note"
            className="mb-6 flex items-center gap-3 rounded-2xl bg-orange-50 px-4 py-3 font-semibold text-orange-800 ring-1 ring-orange-200"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-100 text-lg">⚠️</span>
            חל איסור לשתף מידע מסווג בדף זה
          </div>

          <TicketForm floors={ORG.floors} moveApprover={moveApprover} />
        </div>

        <p className="mt-6 text-center text-sm text-slate-500">
          בסיום תקבלו מספר פנייה וקישור למעקב אחר הטיפול.
        </p>
      </main>
    </div>
  );
}

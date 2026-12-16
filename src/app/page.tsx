import { connection } from "next/server";
import { TicketForm } from "./ticket-form";
import { ORG } from "@/lib/org";
import { getMoveApprover } from "@/lib/settings";

export default async function Home() {
  await connection(); // read the current approver on every visit, not at build time
  const moveApprover = await getMoveApprover();
  return (
    <div className="relative flex-1 overflow-hidden">
      {/* soft background band behind the header */}
      <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-72 bg-gradient-to-b from-blue-600 to-indigo-600" />

      <main className="mx-auto w-full max-w-2xl px-4 pt-8 pb-12 sm:pt-12">
        <header className="mb-6 text-center text-white">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 text-3xl ring-1 ring-white/30 backdrop-blur">
            🛠️
          </div>
          <h1 className="text-2xl leading-tight font-bold text-balance sm:text-3xl">{ORG.title}</h1>
          <p className="mt-1 text-blue-100">{ORG.subtitle}</p>
        </header>

        <div className="rounded-3xl bg-white p-5 shadow-xl ring-1 shadow-slate-900/5 ring-slate-900/5 sm:p-8">
          <div
            role="note"
            className="mb-6 flex items-center gap-3 rounded-2xl bg-red-50 px-4 py-3 font-semibold text-red-800 ring-1 ring-red-200"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-100 text-lg">⚠️</span>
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

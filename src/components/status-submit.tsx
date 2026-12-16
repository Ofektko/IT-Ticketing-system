"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The ticket form's submit button. When the technician picks "resolved" it turns into a
 * green "close ticket" button, with a reminder to add any note first (the requester is
 * e-mailed the moment the ticket closes).
 */
export function StatusSubmit({ current }: { current: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [status, setStatus] = useState(current);

  useEffect(() => {
    const select = ref.current?.form?.elements.namedItem("status");
    if (!(select instanceof HTMLSelectElement)) return;
    const sync = () => setStatus(select.value);
    select.addEventListener("change", sync);
    return () => select.removeEventListener("change", sync);
  }, []);

  const closing = status === "resolved" && current !== "resolved";

  return (
    <div className="space-y-2">
      {closing && (
        <p className="rounded-lg bg-green-50 p-2.5 text-xs leading-relaxed text-green-900 ring-1 ring-green-200">
          אם ברצונך להוסיף הערה, נא להוסיף אותה ב
          <a href="#comment" className="font-semibold underline">תיבת ההערות</a> לפני לחיצה על כפתור זה.
        </p>
      )}
      <button
        ref={ref}
        className={`btn w-full ${closing ? "bg-green-600 hover:bg-green-700" : ""}`}
      >
        {closing ? "✓ סגירת הפנייה" : "שמירה"}
      </button>
    </div>
  );
}

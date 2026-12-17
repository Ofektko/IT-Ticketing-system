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
  const [handler, setHandler] = useState<string | null>(null);

  useEffect(() => {
    const form = ref.current?.form;
    const select = form?.elements.namedItem("status");
    const who = form?.elements.namedItem("handler_id");
    if (!(select instanceof HTMLSelectElement) || !(who instanceof HTMLSelectElement)) return;
    const sync = () => {
      setStatus(select.value);
      setHandler(who.value);
    };
    sync();
    form!.addEventListener("change", sync);
    return () => form!.removeEventListener("change", sync);
  }, []);

  const closing = status === "resolved" && current !== "resolved";
  const noHandler = closing && handler === "";

  return (
    <div className="space-y-2">
      {noHandler && (
        <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-xs font-semibold leading-relaxed text-red-800 ring-1 ring-red-200">
          לא ניתן לסגור פנייה ללא גורם מטפל – יש לבחור גורם מטפל.
        </p>
      )}
      {closing && !noHandler && (
        <p className="rounded-lg bg-green-50 p-2.5 text-xs leading-relaxed text-green-900 ring-1 ring-green-200">
          אם ברצונך להוסיף הערה, נא להוסיף אותה ב
          <a href="#comment" className="font-semibold underline">תיבת ההערות</a> לפני לחיצה על כפתור זה.
        </p>
      )}
      <button
        ref={ref}
        disabled={noHandler}
        className={`disabled:cursor-not-allowed disabled:opacity-50 btn w-full ${closing ? "bg-green-600 hover:bg-green-700" : ""}`}
      >
        {closing ? "✓ סגירת הפנייה" : "שמירה"}
      </button>
    </div>
  );
}

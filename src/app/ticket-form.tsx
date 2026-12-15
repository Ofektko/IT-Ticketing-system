"use client";

import { useActionState, useEffect, useRef } from "react";
import { submitTicket, type SubmitState } from "./actions";
import { CATEGORIES, URGENCIES } from "@/lib/constants";

const REMEMBERED = ["requester_name", "requester_email", "requester_phone", "department", "location"];
const STORAGE_KEY = "helpdesk:requester";

export function TicketForm() {
  const [state, action, pending] = useActionState<SubmitState, FormData>(submitTicket, {});
  const formRef = useRef<HTMLFormElement>(null);
  const v = state.values ?? {};
  const e = state.errors ?? {};

  // Pre-fill personal details from the last submission on this computer.
  useEffect(() => {
    if (state.values) return;
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
      for (const name of REMEMBERED) {
        const el = formRef.current?.elements.namedItem(name) as HTMLInputElement | null;
        if (el && !el.value && saved[name]) el.value = saved[name];
      }
    } catch {}
  }, [state.values]);

  function remember(form: HTMLFormElement) {
    const data = Object.fromEntries(
      REMEMBERED.map((n) => [n, (form.elements.namedItem(n) as HTMLInputElement)?.value ?? ""]),
    );
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }

  return (
    <form
      ref={formRef}
      key={JSON.stringify(v)}
      action={action}
      onSubmit={(ev) => remember(ev.currentTarget)}
      className="space-y-6"
      noValidate
    >
      {state.message && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {state.message}
          {state.errors && " אם צירפתם קובץ – יש לצרף אותו שוב."}
        </div>
      )}

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-base font-semibold text-slate-800">פרטי הפונה</legend>
        <Field label="שם מלא *" name="requester_name" error={e.requester_name}>
          <input id="requester_name" name="requester_name" defaultValue={v.requester_name} className="field" autoComplete="name" required />
        </Field>
        <Field label="טלפון / שלוחה" name="requester_phone" error={e.requester_phone}>
          <input id="requester_phone" name="requester_phone" defaultValue={v.requester_phone} className="field" inputMode="tel" dir="ltr" />
        </Field>
        <Field label="מייל (לעדכונים)" name="requester_email" error={e.requester_email}>
          <input id="requester_email" name="requester_email" type="email" defaultValue={v.requester_email} className="field" dir="ltr" autoComplete="email" />
        </Field>
        <Field label="מחלקה" name="department" error={e.department}>
          <input id="department" name="department" defaultValue={v.department} className="field" />
        </Field>
        <Field label="מיקום (בניין / קומה / חדר)" name="location" error={e.location} wide>
          <input id="location" name="location" defaultValue={v.location} className="field" />
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-base font-semibold text-slate-800">פרטי התקלה</legend>
        <Field label="קטגוריה *" name="category" error={e.category}>
          <select id="category" name="category" defaultValue={v.category ?? ""} className="field" required>
            <option value="" disabled>בחרו קטגוריה…</option>
            {Object.entries(CATEGORIES).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </Field>
        <Field label="דחיפות *" name="urgency" error={e.urgency}>
          <select id="urgency" name="urgency" defaultValue={v.urgency ?? "normal"} className="field" required>
            {Object.entries(URGENCIES).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </Field>
        <Field label="נושא *" name="subject" error={e.subject} wide>
          <input id="subject" name="subject" defaultValue={v.subject} className="field" maxLength={150} placeholder="לדוגמה: המדפסת בקומה 2 לא מדפיסה" required />
        </Field>
        <Field label="תיאור התקלה *" name="description" error={e.description} wide>
          <textarea id="description" name="description" defaultValue={v.description} rows={5} maxLength={5000} className="field" placeholder="מה קרה? מתי זה התחיל? האם מופיעה הודעת שגיאה?" required />
        </Field>
        <Field label="צילום מסך / קובץ (תמונה או PDF, עד 5MB)" name="attachment" error={e.attachment} wide>
          <input id="attachment" name="attachment" type="file" accept="image/*,application/pdf" className="block w-full text-sm file:me-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium hover:file:bg-slate-200" />
        </Field>
      </fieldset>

      {/* Honeypot – hidden from humans, bots tend to fill it */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>

      <button type="submit" className="btn w-full py-3 text-base" disabled={pending}>
        {pending ? "שולח…" : "שליחת קריאה"}
      </button>
    </form>
  );
}

function Field({
  label, name, error, wide, children,
}: { label: string; name: string; error?: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <label htmlFor={name} className="label">{label}</label>
      {children}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

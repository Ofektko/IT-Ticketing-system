"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { submitTicket, type SubmitState } from "./actions";
import { CATEGORIES, CATEGORY_HINTS, type Category } from "@/lib/constants";
import { DETAIL_FIELDS, MAX_PCS, MULTI_PC, hasDetails } from "@/lib/details";

const REMEMBERED = ["requester_name", "requester_email", "requester_phone", "floor", "room"];
const STORAGE_KEY = "helpdesk:requester";

type MoveApprover = { name: string; title: string; phone: string };

/** Icon + pastel tile per request type (purely decorative). */
const CATEGORY_ICON: Record<string, [string, string]> = {
  pc_connect: ["💻", "bg-violet-100"],
  login_issue: ["🔐", "bg-sky-100"],
  no_network: ["📡", "bg-red-100"],
  screen: ["🖥️", "bg-blue-100"],
  web_access: ["🌐", "bg-green-100"],
  pc_install: ["📦", "bg-amber-100"],
  software_install: ["🧩", "bg-sky-100"],
  phone: ["☎️", "bg-red-100"],
  scanner: ["📠", "bg-purple-100"],
  printer: ["🖨️", "bg-amber-100"],
  new_user: ["👤", "bg-violet-100"],
  workstation_move: ["🚚", "bg-blue-100"],
  hardware: ["🔧", "bg-orange-100"],
  office: ["📝", "bg-sky-100"],
  local_admin: ["🛡️", "bg-green-100"],
  other: ["💬", "bg-slate-100"],
};

export function TicketForm({ floors, moveApprover }: { floors: string[]; moveApprover: MoveApprover }) {
  const [state, action, pending] = useActionState<SubmitState, FormData>(submitTicket, {});
  const formRef = useRef<HTMLFormElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const warnRef = useRef<HTMLDialogElement>(null);
  const moveRef = useRef<HTMLDialogElement>(null);
  // Workstation moves: the requester must confirm prior approval in a dialog first.
  const [moveApproved, setMoveApproved] = useState(false);
  const approver = [moveApprover.title, moveApprover.name].filter(Boolean).join(" – ") || "הגורם המאשר";
  const whatsapp = whatsappLink(moveApprover.phone, "שלום, אבקש את אישורך להעברת עמדות.");
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileSize, setFileSize] = useState<number | null>(null);
  const v = state.values ?? {};
  const [category, setCategory] = useState<string>(v.category ?? "");
  const [pcCount, setPcCount] = useState<number>(Number(v.d_count) || 1);
  // "All computers on the same network": the first computer's network fills the rest.
  const [sameNet, setSameNet] = useState(v.d_same_net === "yes");
  const [firstNet, setFirstNet] = useState(v.d_net_1 ?? "");
  // Fields the user changed since the last submit: their old error is hidden.
  const [edited, setEdited] = useState<Set<string>>(new Set());
  const e = Object.fromEntries(
    Object.entries(state.errors ?? {}).filter(([k]) => !edited.has(k)),
  );

  // After a failed submit the form remounts: re-sync the selected category.
  const [prevValues, setPrevValues] = useState(state.values);
  if (state.values !== prevValues) {
    setPrevValues(state.values);
    setCategory(state.values?.category ?? "");
    setPcCount(Number(state.values?.d_count) || 1);
    setSameNet(state.values?.d_same_net === "yes");
    setFirstNet(state.values?.d_net_1 ?? "");
    setMoveApproved(state.values?.move_approved === "yes");
    setEdited(new Set());
    setFileName(null);
    setFileSize(null);
  }

  // Pre-fill personal details from the last request sent from this computer.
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

  const hint = CATEGORY_HINTS[category as Category];

  /** Not approved yet: undo the selection as if nothing was chosen (the page stays where it is). */
  function notYet() {
    moveRef.current?.close();
    const radio = formRef.current?.querySelector<HTMLInputElement>('input[name="category"][value="workstation_move"]');
    if (radio) radio.checked = false;
    setCategory("");
    setMoveApproved(false);
  }

  return (
    <form
      ref={formRef}
      key={JSON.stringify(v)}
      action={action}
      onSubmit={(ev) => remember(ev.currentTarget)}
      onChange={(ev) => {
        const name = (ev.target as unknown as HTMLInputElement).name;
        if (name && !edited.has(name)) setEdited(new Set(edited).add(name));
      }}
      className="space-y-5"
      noValidate
    >
      {state.message && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {state.message}
          {state.errors && " אם צירפת קובץ – יש לצרף אותו שוב."}
        </div>
      )}

      <Section n={1} title="פרטי הפונה" />
      <Field label="שם מלא" required name="requester_name" error={e.requester_name}>
        <input id="requester_name" name="requester_name" defaultValue={v.requester_name} className="field" autoComplete="name" required />
      </Field>

      <Field label="דואר אלקטרוני למען מעקב אחר סטטוס התקלה" name="requester_email" error={e.requester_email}>
        <input id="requester_email" name="requester_email" type="email" defaultValue={v.requester_email} className="field" dir="ltr" autoComplete="email" />
        <p className="mt-1.5 text-xs text-slate-500">📬 לא קיבלת מאיתנו מייל? כדאי לבדוק בתיקיית הספאם (דואר זבל) ולסמן אותו כ&quot;לא ספאם&quot;.</p>
      </Field>

      <Field label="טלפון ליצירת קשר" required name="requester_phone" error={e.requester_phone}>
        <input id="requester_phone" name="requester_phone" defaultValue={v.requester_phone} className="field" inputMode="tel" dir="ltr" required />
      </Field>

      <Section n={2} title="מיקום" />
      <div className="grid grid-cols-2 gap-3 sm:gap-5">
        <Field label="קומה" required name="floor" error={e.floor}>
          <select id="floor" name="floor" defaultValue={v.floor ?? ""} className="field" required>
            <option value="" disabled>בחרו קומה…</option>
            {floors.map((f) => (
              <option key={f} value={f}>קומה {f}</option>
            ))}
          </select>
        </Field>
        <Field label="מספר חדר או אזור" required name="room" error={e.room}>
          <input id="room" name="room" defaultValue={v.room} className="field" required />
        </Field>
      </div>

      <Section n={3} title="הפנייה" />
      <fieldset>
        <legend className="label">
          סוג הפנייה <span className="text-red-600">*</span>
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(CATEGORIES).map(([k, label]) => (
            <label
              key={k}
              className="flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm leading-snug transition hover:border-violet-300 hover:bg-violet-50/40 has-[:checked]:border-violet-500 has-[:checked]:bg-violet-50 has-[:checked]:font-semibold has-[:checked]:ring-2 has-[:checked]:ring-violet-200 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-violet-400"
            >
              <input
                type="radio"
                name="category"
                value={k}
                defaultChecked={v.category === k}
                onChange={() => {
                  setCategory(k);
                  if (k === "workstation_move") {
                    setMoveApproved(false);
                    moveRef.current?.showModal();
                  }
                }}
                className="sr-only"
                required
              />
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-base ${CATEGORY_ICON[k]?.[1] ?? "bg-slate-100"}`} aria-hidden>
                {CATEGORY_ICON[k]?.[0] ?? "❔"}
              </span>
              {label}
            </label>
          ))}
        </div>
        <input type="hidden" name="move_approved" value={moveApproved ? "yes" : ""} />
        {category === "workstation_move" && moveApproved && (
          <p className="mt-2 rounded-xl bg-green-50 px-3 py-2 text-sm text-green-900 ring-1 ring-green-200">
            ✅ אישרת שקיבלת אישור מקדים. <b>יש לצרף בהמשך הטופס צילום מסך של הודעת ה-WhatsApp
            שבה התקבל אישור {moveApprover.title || "הגורם המאשר"}.</b>
          </p>
        )}
        {category === "other" && (
          <input
            name="category_other"
            defaultValue={v.category_other}
            aria-label="פירוט סוג הפנייה"
            placeholder="פרטו את סוג הפנייה"
            className="field mt-2"
            maxLength={100}
            autoFocus
          />
        )}
        {(e.category || e.category_other) && (
          <p className="mt-1 text-xs text-red-600">{e.category ?? e.category_other}</p>
        )}
      </fieldset>

      {/* Extra fields of the chosen request type */}
      {(DETAIL_FIELDS[category] || category === MULTI_PC) && (
        <div className="space-y-4 rounded-2xl bg-violet-50/60 p-4 ring-1 ring-violet-100">
          {(DETAIL_FIELDS[category] ?? []).map((f) => (
            <Field key={`${category}-${f.key}`} label={f.label} required={!f.optional} name={`d_${f.key}`} error={e[`d_${f.key}`]}>
              <input
                id={`d_${f.key}`}
                name={`d_${f.key}`}
                defaultValue={v[`d_${f.key}`]}
                placeholder={f.placeholder}
                maxLength={200}
                dir={f.ltr ? "ltr" : undefined}
                className="field"
                required={!f.optional}
              />
              {f.note && (
                <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 ring-1 ring-amber-200">{f.note}</p>
              )}
            </Field>
          ))}
          {category === MULTI_PC && (
            <>
              <Field label="כמה מחשבים לחבר?" required name="d_count">
                <select
                  id="d_count"
                  name="d_count"
                  value={pcCount}
                  onChange={(ev) => setPcCount(Number(ev.target.value))}
                  className="field sm:w-40"
                >
                  {Array.from({ length: MAX_PCS }, (_, i) => (
                    <option key={i + 1} value={i + 1}>{i + 1}</option>
                  ))}
                </select>
              </Field>
              {pcCount > 1 && (
                <label className="flex w-fit cursor-pointer items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    name="d_same_net"
                    value="yes"
                    checked={sameNet}
                    onChange={(ev) => setSameNet(ev.target.checked)}
                    className="h-4 w-4 accent-violet-600"
                  />
                  כל המחשבים באותה רשת
                </label>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                {Array.from({ length: pcCount }, (_, i) => {
                  const name = `d_net_${i + 1}`;
                  const copy = sameNet && pcCount > 1 && i > 0;
                  return (
                    <Field key={name} label={pcCount > 1 ? `מחשב ${i + 1} – רשת` : "רשת"} required name={name} error={copy ? undefined : e[name]}>
                      {i === 0 ? (
                        <input id={name} name={name} value={firstNet} onChange={(ev) => setFirstNet(ev.target.value)} placeholder="באיזו רשת?" maxLength={200} className="field" required />
                      ) : copy ? (
                        <input id={name} name={name} value={firstNet} readOnly tabIndex={-1} className="field bg-slate-50 text-slate-500" />
                      ) : (
                        <input id={name} name={name} defaultValue={v[name]} placeholder="באיזו רשת?" maxLength={200} className="field" required />
                      )}
                    </Field>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      <Field label={hasDetails(category) ? "הסבר מפורט של הפנייה (לא חובה)" : "הסבר מפורט של הפנייה"} required={!hasDetails(category)} name="description" error={e.description}>
        {hint && (
          <p className="mb-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 ring-1 ring-amber-200">{hint}</p>
        )}
        <textarea id="description" name="description" defaultValue={v.description} rows={5} maxLength={5000} className="field" required={!hasDetails(category)} />
      </Field>


      <div>
        <span className="label">
          {category === "workstation_move" ? (
            <>צירוף קובץ – אישור להעברת העמדות <span className="text-red-600">*</span></>
          ) : (
            "צירוף קובץ (לא חובה)"
          )}
        </span>
        {/* Visually hidden; opened only after the user acknowledges the warning dialog. */}
        <input
          ref={fileRef}
          id="attachment"
          name="attachment"
          type="file"
          accept="image/*,application/pdf"
          className="sr-only"
          tabIndex={-1}
          onChange={async (ev) => {
            const input = ev.currentTarget;
            const file = input.files?.[0];
            if (!file) return setFileName(null);
            setFileName(file.name);
            // Phone screenshots are often 1.5–4MB; shrink them so the free storage lasts for years.
            const small = await compressImage(file);
            if (small !== file) {
              const dt = new DataTransfer();
              dt.items.add(small);
              input.files = dt.files;
            }
            setFileSize(small.size);
          }}
        />
        {fileName ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm">
            <span>
              📎 {fileName}
              {fileSize != null && <span className="ms-2 text-xs text-slate-500">({Math.max(1, Math.round(fileSize / 1024))} KB)</span>}
            </span>
            <button
              type="button"
              className="text-red-700 underline"
              onClick={() => {
                if (fileRef.current) fileRef.current.value = "";
                setFileName(null);
                setFileSize(null);
              }}
            >
              הסרה
            </button>
            <span className="w-full text-xs font-semibold text-red-700">
              ⚠️ נא לא להעלות צילומים מסווגים – בלי מסמכים או מידע רגיש ברקע, כולל כתובות IP או נתיבי רשת
            </span>
          </div>
        ) : (
          <button
            type="button"
            className="flex w-full flex-col items-center gap-1 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-sm text-slate-600 transition hover:border-violet-400 hover:bg-violet-50/50"
            onClick={() => warnRef.current?.showModal()}
          >
            <span className="text-xl">📎</span>
            <span className="font-semibold text-slate-700">העלאת קובץ</span>
            <span className="text-xs text-slate-500">תמונה או PDF, עד 5MB</span>
          </button>
        )}
        {e.attachment && <p className="mt-1 text-xs text-red-600">{e.attachment}</p>}

        <dialog
          ref={warnRef}
          aria-labelledby="warn-title"
          className="m-auto w-[min(92vw,26rem)] rounded-3xl p-0 shadow-2xl backdrop:bg-slate-900/50 backdrop:backdrop-blur-sm"
        >
          <div className="space-y-4 p-6 text-center" dir="rtl">
            <p className="text-4xl">⚠️</p>
            <h2 id="warn-title" className="text-lg font-bold text-red-700">נא לא להעלות צילומים מסווגים</h2>
            <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">
              בלי מסמכים או מידע רגיש ברקע, כולל כתובות IP או נתיבי רשת
            </p>
            <p className="text-sm text-slate-600">ודאו שהקובץ אינו מכיל מידע כזה לפני ההעלאה.</p>
            <div className="flex justify-center gap-3">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  warnRef.current?.close();
                  fileRef.current?.click();
                }}
              >
                הבנתי, בחירת קובץ
              </button>
              <button type="button" className="btn-secondary" onClick={() => warnRef.current?.close()}>
                ביטול
              </button>
            </div>
          </div>
        </dialog>
      </div>

      <dialog
        ref={moveRef}
        aria-labelledby="move-title"
        onCancel={(ev) => {
          ev.preventDefault(); // Esc = "not yet"
          notYet();
        }}
        className="m-auto w-[min(92vw,28rem)] rounded-3xl p-0 shadow-2xl backdrop:bg-slate-900/50 backdrop:backdrop-blur-sm"
      >
        <div className="space-y-4 p-6 text-center" dir="rtl">
          <p className="text-4xl">🖥️↔️</p>
          <h2 id="move-title" className="text-lg font-bold">העברת עמדות מחייבת אישור מקדים</h2>
          <p className="rounded-xl bg-amber-50 px-3 py-3 text-sm text-amber-950 ring-1 ring-amber-200">
            על מנת לבצע העברת עמדות יש לקבל <b>אישור מקדים מ{approver}</b>.
            {moveApprover.phone && (
              <>
                <br />
                טלפון: <b dir="ltr">{moveApprover.phone}</b>
              </>
            )}
          </p>
          {moveApprover.phone && (
            <div className="grid grid-cols-2 gap-2">
              <a href={`tel:${moveApprover.phone.replace(/[^\d+*#]/g, "")}`} className="btn-secondary gap-2 py-2.5">
                📞 חיוג
              </a>
              {whatsapp && (
                <a
                  href={whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary gap-2 border-green-300 py-2.5 text-green-800 hover:bg-green-50"
                >
                  💬 WhatsApp
                </a>
              )}
            </div>
          )}
          <p className="text-sm font-semibold text-slate-700">קיבלת אישור?</p>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              className="btn bg-green-600 py-3 hover:bg-green-700"
              onClick={() => {
                setMoveApproved(true);
                moveRef.current?.close();
              }}
            >
              ✓ דיברתי עם {moveApprover.name || "הגורם המאשר"} ואושר
            </button>
            <button type="button" className="btn bg-red-600 py-3 hover:bg-red-700" onClick={notYet}>
              עוד לא דיברתי – אדבר מאוחר יותר
            </button>
          </div>
        </div>
      </dialog>

      {/* Honeypot – hidden from humans, bots tend to fill it */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>

      <button
        type="submit"
        className="btn w-full rounded-2xl py-3.5 text-lg shadow-lg shadow-violet-600/25"
        disabled={pending}
      >
        {pending ? "שולח…" : "שליחת פנייה"}
      </button>
    </form>
  );
}

function Section({ n, title }: { n: number; title: string }) {
  return (
    <div className="flex items-center gap-2 border-b border-slate-100 pb-2 pt-1">
      <span className="flex h-6 w-6 items-center justify-center bg-brand-soft rounded-full text-xs font-bold text-white">{n}</span>
      <h2 className="text-base font-bold text-slate-800">{title}</h2>
    </div>
  );
}

function Field({
  label, name, error, required, children,
}: { label: string; name: string; error?: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={name} className="label">
        {label} {required && <span className="text-red-600">*</span>}
      </label>
      {children}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

/** wa.me link for an Israeli mobile number (05x… or +972…); null for anything else. */
function whatsappLink(phone: string, text: string) {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = "972" + digits.slice(1);
  if (!/^9725\d{8}$/.test(digits)) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/**
 * Re-encode large photos/screenshots in the browser (max 1600px, JPEG 80%):
 * text stays readable and a 2MB screenshot becomes ~150–300KB.
 * PDFs, GIFs, small images and anything that fails are sent unchanged.
 */
async function compressImage(file: File): Promise<File> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size < 400 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#fff"; // transparent PNG areas → white, not black
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.8));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    return file;
  }
}

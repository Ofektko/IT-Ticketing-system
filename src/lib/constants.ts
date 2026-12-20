// Single source of truth for enum values and their Hebrew labels.
// Must stay in sync with the enums in supabase/migrations/*_init.sql.

export const CATEGORIES = {
  pc_connect: "חיבור מחשב",
  login_issue: "לא מצליח להתחבר למחשב (נא לצרף הודעת שגיאה)",
  no_network: "אין רשת / אינטרנט",
  screen: "בעיה במסך",
  web_access: "בעיה בגישה לאתרים",
  pc_install: "התקנת מחשב (הפצה)",
  software_install: "התקנת תוכנה",
  phone: "תקלת טלפוניה",
  scanner: "סורק",
  printer: "מדפסת",
  new_user: "פתיחת יוזר",
  workstation_move: "בקשה להעברת עמדות",
  hardware: "בעיית חומרה",
  office: "Office",
  local_admin: "בקשה לאדמין מקומי",
  other: "אחר",
} as const;

/** Extra guidance shown in the form when a category is selected. */
export const CATEGORY_HINTS: Partial<Record<Category, string>> = {
  login_issue: "נא לצרף צילום של הודעת השגיאה, או להעתיק את הטקסט שלה לתיאור.",
};

/** Human label for a ticket's category, including the free text of "other". */
export function categoryLabel(category: string, other?: string | null) {
  if (category === "other" && other) return `אחר: ${other}`;
  return CATEGORIES[category as Category] ?? category;
}

export const URGENCIES = {
  low: "נמוכה",
  normal: "רגילה",
  high: "גבוהה",
  critical: "קריטית",
} as const;

export const URGENCY_SHORT: Record<Urgency, string> = {
  low: "נמוכה",
  normal: "רגילה",
  high: "גבוהה",
  critical: "קריטית",
};

export const STATUSES = {
  new: "חדשה",
  in_progress: "בטיפול",
  waiting: "ממתינה לתגובת לקוח",
  resolved: "טופלה",
  cancelled: "בוטלה",
} as const;

export type Category = keyof typeof CATEGORIES;
export type Urgency = keyof typeof URGENCIES;
export type Status = keyof typeof STATUSES;

export const CATEGORY_KEYS = Object.keys(CATEGORIES) as [Category, ...Category[]];
export const URGENCY_KEYS = Object.keys(URGENCIES) as [Urgency, ...Urgency[]];
export const STATUS_KEYS = Object.keys(STATUSES) as [Status, ...Status[]];
/** Request types that stop work by definition (can't log in at all) – opened as critical. */
export const CRITICAL_CATEGORIES: string[] = ["login_issue", "no_network"];

export const OPEN_STATUSES: Status[] = ["new", "in_progress", "waiting"];
/** Statuses a technician can pick directly (cancelling has its own form with a mandatory reason). */
export const SETTABLE_STATUSES: Status[] = ["new", "in_progress", "waiting", "resolved"];

export const STATUS_STYLE: Record<Status, string> = {
  new: "bg-blue-100 text-blue-800",
  in_progress: "bg-amber-100 text-amber-800",
  waiting: "bg-purple-100 text-purple-800",
  resolved: "bg-green-100 text-green-800",
  cancelled: "bg-red-100 text-red-800",
};

/** Solid status colour (progress bars, accents) – one palette for staff and requesters. */
export const STATUS_BAR: Record<Status, string> = {
  new: "bg-blue-500",
  in_progress: "bg-amber-500",
  waiting: "bg-purple-500",
  resolved: "bg-green-500",
  cancelled: "bg-red-500",
};

export const STATUS_TEXT: Record<Status, string> = {
  new: "text-blue-700",
  in_progress: "text-amber-700",
  waiting: "text-purple-700",
  resolved: "text-green-700",
  cancelled: "text-red-700",
};

export const URGENCY_STYLE: Record<Urgency, string> = {
  low: "bg-gray-100 text-gray-700",
  normal: "bg-sky-100 text-sky-800",
  high: "bg-orange-100 text-orange-800",
  critical: "bg-red-600 text-white",
};

export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
export const ATTACHMENT_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf"];

// Per public IP. In an office all users often share ONE public IP (NAT),
// so keep this generous. Override with RATE_LIMIT_MAX.
export const RATE_LIMIT = { max: Number(process.env.RATE_LIMIT_MAX) || 30, windowMinutes: 10 };

// Failed staff logins per public IP before the login form pauses (brute-force guard).
// Supabase's own limit sees only Vercel's server IP, so this one is per real client IP.
export const LOGIN_LIMIT = { max: Number(process.env.LOGIN_RATE_LIMIT_MAX) || 10, windowMinutes: 15 };

export function formatDate(iso: string | null) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("he-IL", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Jerusalem",
  }).format(new Date(iso));
}

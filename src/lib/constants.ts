// Single source of truth for enum values and their Hebrew labels.
// Must stay in sync with the enums in supabase/migrations/*_init.sql.

export const CATEGORIES = {
  hardware: "חומרה (מחשב, מסך, מקלדת)",
  software: "תוכנה / אפליקציה",
  network: "רשת ואינטרנט",
  printer: "מדפסות וסורקים",
  access: "הרשאות, סיסמאות וחשבונות",
  email: "דואר אלקטרוני / Outlook / Teams",
  phone: "טלפוניה",
  other: "אחר",
} as const;

export const URGENCIES = {
  low: "נמוכה – לא דחוף",
  normal: "רגילה",
  high: "גבוהה – מפריע לעבודה",
  critical: "קריטית – לא ניתן לעבוד",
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
  waiting: "ממתינה למשתמש",
  resolved: "נפתרה",
  closed: "סגורה",
} as const;

export type Category = keyof typeof CATEGORIES;
export type Urgency = keyof typeof URGENCIES;
export type Status = keyof typeof STATUSES;

export const CATEGORY_KEYS = Object.keys(CATEGORIES) as [Category, ...Category[]];
export const URGENCY_KEYS = Object.keys(URGENCIES) as [Urgency, ...Urgency[]];
export const STATUS_KEYS = Object.keys(STATUSES) as [Status, ...Status[]];
export const OPEN_STATUSES: Status[] = ["new", "in_progress", "waiting"];

export const STATUS_STYLE: Record<Status, string> = {
  new: "bg-blue-100 text-blue-800",
  in_progress: "bg-amber-100 text-amber-800",
  waiting: "bg-purple-100 text-purple-800",
  resolved: "bg-green-100 text-green-800",
  closed: "bg-gray-200 text-gray-700",
};

export const URGENCY_STYLE: Record<Urgency, string> = {
  low: "bg-gray-100 text-gray-700",
  normal: "bg-sky-100 text-sky-800",
  high: "bg-orange-100 text-orange-800",
  critical: "bg-red-600 text-white",
};

export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
export const ATTACHMENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
];

// Per public IP. In an office all users often share ONE public IP (NAT),
// so keep this generous. Override with RATE_LIMIT_MAX.
export const RATE_LIMIT = { max: Number(process.env.RATE_LIMIT_MAX) || 30, windowMinutes: 10 };

export function formatDate(iso: string | null) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("he-IL", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Jerusalem",
  }).format(new Date(iso));
}

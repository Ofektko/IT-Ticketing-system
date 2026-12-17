// Extra, request-type-specific fields of the request form (stored in tickets.details).
// Shared by the form (what to show), the server action (what to require) and the staff pages (labels).

export type DetailField = { key: string; label: string; placeholder?: string; optional?: boolean; ltr?: boolean; note?: string };

const network: DetailField = { key: "network", label: "רשת", placeholder: "באיזו רשת מדובר?" };

export const DETAIL_FIELDS: Record<string, DetailField[]> = {
  login_issue: [network],
  no_network: [network],
  web_access: [network, { key: "site", label: "שם האתר", placeholder: "לאיזה אתר לא מצליחים להיכנס?" }],
  software_install: [network, { key: "software", label: "שם התוכנה" }],
  new_user: [
    network,
    {
      key: "hierarchy",
      label: "היררכיה רצויה",
      placeholder: "לדוגמה: יחידה / ענף / מדור / צוות / תפקיד",
      note: "📞 תעודת זהות או מספר אישי – אין לרשום בטופס. יש ליצור קשר טלפונית על מנת להעביר את הפרטים האישיים.",
    },
  ],
  local_admin: [
    network,
    { key: "pc_name", label: "שם המחשב", ltr: true },
    { key: "admin_user", label: "יוזר אדמין מבוקש", ltr: true },
  ],
};

/** Request types whose extra fields say enough: the free-text explanation becomes optional. */
export const hasDetails = (category: string) => Boolean(DETAIL_FIELDS[category]) || category === MULTI_PC;
/** Stored when the explanation was left empty (the column needs text; staff see the fields above it). */
export const NO_DESCRIPTION = "(ללא הסבר נוסף – ראו פרטי הפנייה)";

/** "Connect a computer": how many, and the network of each one. */
export const MULTI_PC = "pc_connect";
export const MAX_PCS = 10;

export const DETAIL_LABELS: Record<string, string> = {
  network: "רשת",
  site: "אתר",
  software: "תוכנה",
  hierarchy: "היררכיה",
  pc_name: "שם המחשב",
  admin_user: "יוזר אדמין מבוקש",
  count: "כמות מחשבים",
};

export type Details = Record<string, string | string[]>;

/** Reads and checks the extra fields of a category from the raw form values (fields are named d_<key>). */
export function parseDetails(category: string, raw: Record<string, string>) {
  const errors: Record<string, string> = {};
  const details: Details = {};
  const val = (k: string) => (raw[`d_${k}`] ?? "").trim().slice(0, 200);

  for (const f of DETAIL_FIELDS[category] ?? []) {
    const v = val(f.key);
    if (v) details[f.key] = v;
    else if (!f.optional) errors[`d_${f.key}`] = `נא למלא ${f.label}`;
  }
  if (category === MULTI_PC) {
    const n = Math.min(MAX_PCS, Math.max(1, Number(raw.d_count) || 1));
    const same = n > 1 && raw.d_same_net === "yes";
    const nets = Array.from({ length: n }, (_, i) => val(`net_${same ? 1 : i + 1}`));
    nets.forEach((v, i) => {
      if (!v) errors[`d_net_${i + 1}`] = "נא למלא רשת";
    });
    details.count = String(n);
    details.networks = nets;
  }
  return { details: Object.keys(details).length ? details : null, errors };
}

/** Label/value rows for showing a ticket's details. */
export function detailRows(details: unknown): [string, string][] {
  if (!details || typeof details !== "object") return [];
  const d = details as Details;
  const rows: [string, string][] = [];
  for (const [k, v] of Object.entries(d)) {
    if (k === "networks" && Array.isArray(v)) {
      v.forEach((net, i) => rows.push([v.length > 1 ? `מחשב ${i + 1} – רשת` : "רשת", net]));
    } else if (k === "count") {
      if (Number(v) > 1) rows.push([DETAIL_LABELS.count, String(v)]);
    } else if (typeof v === "string") {
      rows.push([DETAIL_LABELS[k] ?? k, v]);
    }
  }
  return rows;
}

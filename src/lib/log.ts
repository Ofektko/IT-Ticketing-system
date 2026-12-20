/**
 * Minimal structured logger. One JSON line per event in production, so Vercel's log
 * search can filter by `event` or `level`; a short readable line in development.
 *
 * Log ids and outcomes, never personal data: no requester names, phones, e-mail
 * addresses or ticket descriptions. Errors are reduced to name/message/code.
 */
type Level = "info" | "warn" | "error";
type Fields = Record<string, unknown>;

/** Error texts can quote an address (e.g. "recipient rejected: a@b.c"): mask it. */
const scrub = (m: unknown) =>
  typeof m === "string" ? m.replace(/([\w.+-]{1,3})[\w.+-]*@([\w-]+\.[\w.-]+)/g, "$1***@$2") : m;

function serialize(v: unknown): unknown {
  if (v instanceof Error) {
    const code = (v as { code?: unknown }).code;
    return { name: v.name, message: scrub(v.message), ...(code !== undefined ? { code } : {}) };
  }
  // Supabase/PostgREST errors are plain objects: keep only the useful, non-personal parts.
  if (v && typeof v === "object" && "message" in v && ("code" in v || "details" in v)) {
    const e = v as { message?: unknown; code?: unknown; hint?: unknown };
    return { message: scrub(e.message), code: e.code, hint: e.hint ?? undefined };
  }
  return v;
}

function write(level: Level, event: string, fields: Fields = {}) {
  const data = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, serialize(v)]));
  const sink = level === "error" ? console.error : level === "warn" ? console.warn : console.info;
  if (process.env.NODE_ENV === "production") {
    sink(JSON.stringify({ level, event, ...data, ts: new Date().toISOString() }));
  } else {
    sink(`[${level}] ${event}`, Object.keys(data).length ? data : "");
  }
}

export const log = {
  info: (event: string, fields?: Fields) => write("info", event, fields),
  warn: (event: string, fields?: Fields) => write("warn", event, fields),
  error: (event: string, fields?: Fields) => write("error", event, fields),
};

import "server-only";

/**
 * Organization-specific settings come from environment variables so the
 * public repository stays generic (no internal unit names or building layout).
 */
export const ORG = {
  /** Form title, e.g. "פתיחת פנייה למחלקת IT" */
  title: process.env.ORG_FORM_TITLE || "פתיחת פנייה למחלקת IT",
  /** Subtitle under the title, e.g. "תמיכה טכנית" */
  subtitle: process.env.ORG_FORM_SUBTITLE || "תמיכה טכנית",
  /** Short name for the dashboard header */
  shortName: process.env.ORG_SHORT_NAME || "מוקד IT",
  /** Comma-separated list of floors for the floor dropdown */
  floors: (process.env.ORG_FLOORS || "1,2,3")
    .split(",")
    .map((f) => f.trim())
    .filter(Boolean),
};

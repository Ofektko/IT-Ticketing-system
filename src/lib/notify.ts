import "server-only";
import { CATEGORIES, URGENCY_SHORT, type Category, type Urgency } from "./constants";

type NewTicket = {
  id: number;
  subject: string;
  requester_name: string;
  department: string | null;
  category: Category;
  urgency: Urgency;
};

/**
 * Optional: post a card to a Microsoft Teams channel via a "Workflows"
 * webhook (Teams → channel → ⋯ → Workflows → "Post to a channel when a
 * webhook request is received"). Never blocks or fails ticket creation.
 */
export async function notifyNewTicket(t: NewTicket) {
  const url = process.env.TEAMS_WEBHOOK_URL;
  if (!url) return;

  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const card = {
    type: "message",
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        content: {
          $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
          type: "AdaptiveCard",
          version: "1.4",
          rtl: true,
          body: [
            {
              type: "TextBlock",
              size: "Medium",
              weight: "Bolder",
              text: `${t.urgency === "critical" ? "🔴 " : ""}קריאה חדשה #${t.id}: ${t.subject}`,
              wrap: true,
            },
            {
              type: "FactSet",
              facts: [
                { title: "פונה", value: t.requester_name },
                { title: "מחלקה", value: t.department ?? "—" },
                { title: "קטגוריה", value: CATEGORIES[t.category] },
                { title: "דחיפות", value: URGENCY_SHORT[t.urgency] },
              ],
            },
          ],
          actions: [
            { type: "Action.OpenUrl", title: "פתח קריאה", url: `${site}/admin/tickets/${t.id}` },
          ],
        },
      },
    ],
  };

  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(card),
      signal: AbortSignal.timeout(4000),
    });
  } catch (err) {
    console.error("Teams notification failed", err);
  }
}

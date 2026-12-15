import "server-only";
import { categoryLabel } from "./constants";

type NewTicket = {
  id: number;
  requester_name: string;
  requester_phone: string;
  floor: string;
  room: string;
  category: string;
  category_other: string | null;
};

/**
 * Optional: post a card to a Microsoft Teams channel via a "Workflows"
 * webhook (Teams → channel → ⋯ → Workflows → "Post to a channel when a
 * webhook request is received"). Never blocks or fails ticket creation.
 * The free-text description is intentionally NOT sent outside the system.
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
              text: `פנייה חדשה #${t.id}: ${categoryLabel(t.category, t.category_other)}`,
              wrap: true,
            },
            {
              type: "FactSet",
              facts: [
                { title: "פונה", value: t.requester_name },
                { title: "טלפון", value: t.requester_phone },
                { title: "מיקום", value: `קומה ${t.floor} · ${t.room}` },
              ],
            },
          ],
          actions: [
            { type: "Action.OpenUrl", title: "פתיחת הפנייה", url: `${site}/admin/tickets/${t.id}` },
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

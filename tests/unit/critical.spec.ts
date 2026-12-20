import { expect, test } from "@playwright/test";
import { detectWorkStopped } from "@/lib/critical";

test.describe("detectWorkStopped", () => {
  const stopped = [
    "אין רשת בכל הקומה",
    "אני לא יכול לעבוד בכלל",
    "לא מצליח/ה לעבוד מהבוקר",
    "המחשב לא עולה",
    "היוזר שלי נעול",
    "האינטרנט נפל",
    "המערכת מושבתת",
  ];
  for (const text of stopped) {
    test(`critical: ${text}`, () => expect(detectWorkStopped(text)).toBe(true));
  }

  const notStopped = [
    "המדפסת לא מדפיסה בצבע",
    "צריך התקנה של תוכנה חדשה",
    "המסך מהבהב לפעמים",
    "זה לא משבית אותי, רק מציק",
  ];
  for (const text of notStopped) {
    test(`not critical: ${text}`, () => expect(detectWorkStopped(text)).toBe(false));
  }
});

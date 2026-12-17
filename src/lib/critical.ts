/**
 * Behind-the-scenes detection of work-stopping faults from the requester's own words.
 * Rule-based on purpose: free, instant, predictable, and the text never leaves our server.
 * Requesters never see this – a match only marks the ticket critical for the staff.
 */

// Gendered / slashed forms ("יכול/ה", "מצליח(ה)") are folded before matching.
function normalize(text: string) {
  return text
    .replace(/[\u0591-\u05C7]/g, "") // niqqud
    .replace(/\/\s*[התי](?![\u05D0-\u05EA])|\(\s*[התי]\s*\)/g, "")
    .replace(/[״"׳'.,!?;:()\-–]/g, " ")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

const NOT = "(?<!לא )(?<!אינו )(?<!לא ממש )";
const CANT = "(?:לא|אינני|איני|אני לא) (?:יכול|יכולה|מסוגל|מסוגלת|מצליח|מצליחה|מצליחים|יכולים)";

const PATTERNS: RegExp[] = [
  new RegExp(`${NOT}(?:משבית|משביתה|מושבת|מושבתת|השבתה|משותק|משותקת)`),
  new RegExp(`${CANT} (?:לעבוד|לעבד)`),
  /(?:אי אפשר|אין אפשרות|לא ניתן|אין לי איך) לעבוד/,
  /אין (?:לי |לנו |בכלל |שום )?(?:רשת|אינטרנט|חיבור לרשת|חיבור לאינטרנט|גישה לרשת|תקשורת)/,
  /(?:הרשת|האינטרנט|התקשורת) (?:נפל|נפלה|קרס|קרסה|לא עובד|לא עובדת|מנותק|מנותקת|לא מגיב)/,
  /(?:נפילת|נפלה ה?|קריסת )רשת/,
  new RegExp(`${CANT} (?:להתחבר|להיכנס|להכנס|להתחבר בכלל) (?:ל|לתוך )?(?:מחשב|המחשב|יוזר|היוזר|משתמש|המשתמש|רשת|הרשת|חשבון|עמדה|העמדה|ווינדוס|windows)`),
  /(?:המחשב|העמדה|המחשב שלי) (?:לא עולה|לא נדלק|לא נדלקת|לא מגיב|לא עובד בכלל|מת|קרס)(?![\u05D0-\u05EA])/,
  /(?:יוזר|היוזר|המשתמש|החשבון)(?: שלי)? (?:נעול|ננעל|נחסם)/,
];

export function detectWorkStopped(text: string): boolean {
  const t = normalize(text);
  return PATTERNS.some((re) => re.test(t));
}

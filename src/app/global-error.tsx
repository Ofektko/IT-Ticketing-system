"use client";

/** Last-resort page if even the root layout fails. Plain HTML: no app styles are guaranteed here. */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="he" dir="rtl">
      <body style={{ fontFamily: "Arial, sans-serif", textAlign: "center", padding: "64px 16px", color: "#1e1b4b" }}>
        <h1>משהו השתבש לרגע</h1>
        <p>המערכת לא הצליחה לטעון את הדף. אפשר לנסות שוב בעוד רגע. אם התקלה דחופה – פנו טלפונית לצוות ה-IT.</p>
        <button onClick={reset} style={{ padding: "10px 18px", borderRadius: 8, border: 0, background: "#7c3aed", color: "#fff", fontWeight: "bold" }}>
          ניסיון חוזר
        </button>
      </body>
    </html>
  );
}

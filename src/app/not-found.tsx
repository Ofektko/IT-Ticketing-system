import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="text-2xl font-bold">העמוד לא נמצא</h1>
      <p className="text-slate-600">ייתכן שהקישור שגוי או שהפנייה אינה קיימת.</p>
      <Link href="/" className="btn">לפתיחת פנייה</Link>
    </main>
  );
}

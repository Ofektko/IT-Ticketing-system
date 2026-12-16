import { LoginForm } from "./login-form";
import { ThemeToggle } from "@/components/theme-toggle";

export const metadata = { title: "כניסת טכנאים" };

export default async function LoginPage({ searchParams }: PageProps<"/admin/login">) {
  const { error } = await searchParams;
  return (
    <main className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-4 py-12">
      <ThemeToggle className="absolute top-4 left-4" />
      <div className="card w-full max-w-sm p-8">
        <div className="bg-brand-soft mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl text-3xl shadow-lg shadow-violet-500/30">
          🛠️
        </div>
        <h1 className="text-brand mb-1 text-center text-2xl font-extrabold">כניסת צוות המחשוב</h1>
        <p className="mb-6 text-center text-sm text-slate-500">גישה לטכנאים מורשים בלבד</p>
        <LoginForm initialError={error === "not_staff" ? "המשתמש אינו מוגדר כטכנאי פעיל" : undefined} />
      </div>
    </main>
  );
}

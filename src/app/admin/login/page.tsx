import { LoginForm } from "./login-form";

export const metadata = { title: "כניסת טכנאים" };

export default async function LoginPage({ searchParams }: PageProps<"/admin/login">) {
  const { error } = await searchParams;
  return (
    <main className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-4 py-12">
      <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-1/2 bg-gradient-to-b from-blue-600 to-indigo-600" />
      <div className="w-full max-w-sm rounded-3xl bg-white p-8 shadow-xl ring-1 shadow-slate-900/5 ring-slate-900/5">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-3xl shadow-lg shadow-blue-600/30">
          🛠️
        </div>
        <h1 className="mb-1 text-center text-2xl font-bold">כניסת צוות המחשוב</h1>
        <p className="mb-6 text-center text-sm text-slate-500">גישה לטכנאים מורשים בלבד</p>
        <LoginForm initialError={error === "not_staff" ? "המשתמש אינו מוגדר כטכנאי פעיל" : undefined} />
      </div>
    </main>
  );
}

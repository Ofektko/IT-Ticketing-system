import { LoginForm } from "./login-form";

export const metadata = { title: "כניסת טכנאים" };

export default async function LoginPage({ searchParams }: PageProps<"/admin/login">) {
  const { error } = await searchParams;
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4">
      <div className="card">
        <h1 className="mb-1 text-xl font-bold">כניסת צוות המחשוב</h1>
        <p className="mb-5 text-sm text-slate-500">גישה לטכנאים מורשים בלבד</p>
        <LoginForm initialError={error === "not_staff" ? "המשתמש אינו מוגדר כטכנאי פעיל" : undefined} />
      </div>
    </main>
  );
}

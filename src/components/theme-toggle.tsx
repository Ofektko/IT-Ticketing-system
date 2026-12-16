"use client";

/**
 * Light / dark switch. The choice is saved in this browser (localStorage); light is the default.
 * Both icons are rendered and CSS shows the right one, so server and client markup always match.
 */
export function ThemeToggle({ className = "" }: { className?: string }) {
  function toggle() {
    const dark = document.documentElement.classList.toggle("dark");
    try {
      localStorage.setItem("theme", dark ? "dark" : "light");
    } catch {}
  }
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="החלפה בין מצב בהיר לכהה"
      title="מצב בהיר / כהה"
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-surface/80 text-lg shadow-sm ring-1 ring-slate-200 backdrop-blur transition hover:scale-105 ${className}`}
    >
      <span className="dark:hidden">🌙</span>
      <span className="hidden dark:inline">☀️</span>
    </button>
  );
}

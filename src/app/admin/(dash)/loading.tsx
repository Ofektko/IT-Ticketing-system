// Shown instantly while a dashboard page loads, so every click gets immediate feedback.
export default function Loading() {
  return (
    <div className="animate-pulse space-y-5" aria-busy="true" aria-label="טוען…">
      <div className="flex gap-2">
        {[0, 1, 2].map((i) => <div key={i} className="h-9 w-28 rounded-full bg-slate-200" />)}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="h-20 rounded-2xl bg-slate-200/70" />)}
      </div>
      <div className="h-16 rounded-2xl bg-slate-200/70" />
      <div className="space-y-2 rounded-2xl bg-surface p-4 shadow-sm">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => <div key={i} className="h-8 rounded-lg bg-slate-100" />)}
      </div>
    </div>
  );
}

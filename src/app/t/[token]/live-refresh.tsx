"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const OPEN_MS = 10_000; // ticket still being handled
const CLOSED_MS = 30_000; // resolved / cancelled: only a reopen or a late reply can change it

/**
 * Keeps the tracking page current while the requester looks at it: re-renders the server data
 * every few seconds (status, progress bar, replies from IT) without a reload. It pauses while the
 * tab is hidden, and while the requester is typing, so a half-written comment is never disturbed.
 */
export function LiveRefresh({ open }: { open: boolean }) {
  const router = useRouter();
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const typing = () => {
      const el = document.activeElement;
      return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
    };
    const tick = () => {
      const hidden = document.visibilityState !== "visible";
      setPaused(hidden);
      if (!hidden && !typing()) router.refresh();
    };
    const id = setInterval(tick, open ? OPEN_MS : CLOSED_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [open, router]);

  return (
    <span
      data-live
      className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800"
      title="הדף מתעדכן אוטומטית"
    >
      <span className={`h-2 w-2 rounded-full bg-emerald-500 ${paused ? "" : "animate-pulse"}`} />
      מתעדכן אוטומטית
    </span>
  );
}

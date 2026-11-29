"use client";

import { useEffect } from "react";

// Leakage Control now lives in AI Intelligence → Risk & fraud; keep old links and bookmarks working.
export default function LeakageRedirect() {
  useEffect(() => {
    window.location.replace("/ai/#risk");
  }, []);
  return <div className="py-16 text-center text-sm text-muted">Leakage Control has moved to AI Intelligence → Risk &amp; fraud…</div>;
}

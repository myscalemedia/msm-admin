"use client";
// Live updates: asks /api/live every 20 seconds while the tab is visible and someone is using it. After 3 minutes
// without a click or key it asks only every 10 minutes (so the database can sleep and save credits), and asks
// at once when you come back or when a push notification arrives. When something changed it refreshes the
// page's data, and new alerts show as a short toast.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Icon, { activityIcon } from "./Icon";

export default function Live() {
  const router = useRouter();
  const [toasts, setToasts] = useState([]);
  const last = useRef({ stamp: null, since: null });
  useEffect(() => {
    let timer, stopped = false;
    async function check() {
      if (document.visibilityState !== "visible") return;
      try {
        const q = last.current.since ? `?since=${encodeURIComponent(last.current.since)}` : "";
        const res = await fetch(`/api/live${q}`, { cache: "no-store" });
        if (!res.ok) return;
        const d = await res.json();
        if (last.current.stamp !== null && d.stamp !== last.current.stamp) router.refresh();
        for (const row of d.alerts || []) {
          setToasts((t) => (t.some((x) => x.id === row.id) ? t : [...t.slice(-2), row]));
          setTimeout(() => setToasts((t) => t.filter((x) => x.id !== row.id)), 6500);
        }
        last.current = { stamp: d.stamp, since: d.now };
      } catch {}
    }
    let lastUse = Date.now();
    const idle = () => Date.now() - lastUse > 180000;
    const loop = async () => { await check(); if (!stopped) timer = setTimeout(loop, idle() ? 600000 : 20000); };
    const restart = () => { clearTimeout(timer); loop(); };
    loop();
    const onUse = () => { const wasIdle = idle(); lastUse = Date.now(); if (wasIdle) restart(); };
    const onShow = () => { if (document.visibilityState === "visible") { lastUse = Date.now(); restart(); } };
    const onPush = (e) => { if (e.data && e.data.type === "msm-push") restart(); };
    const uses = ["pointerdown", "keydown", "scroll", "focus"];
    uses.forEach((t) => window.addEventListener(t, onUse, { passive: true }));
    document.addEventListener("visibilitychange", onShow);
    if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", onPush);
    return () => {
      stopped = true; clearTimeout(timer);
      uses.forEach((t) => window.removeEventListener(t, onUse));
      document.removeEventListener("visibilitychange", onShow);
      if ("serviceWorker" in navigator) navigator.serviceWorker.removeEventListener("message", onPush);
    };
  }, [router]);
  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((r) => (
        <Link key={r.id} href={r.link || "/"} className="toast">
          <Icon name={activityIcon(r.kind)} />
          <div><b>{r.title}</b>{r.body ? <p>{r.body}</p> : null}</div>
        </Link>
      ))}
    </div>
  );
}

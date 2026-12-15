"use client";
// Live updates: asks /api/live every 20 seconds while the tab is visible. When something changed it refreshes the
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
    const loop = async () => { await check(); if (!stopped) timer = setTimeout(loop, 20000); };
    loop();
    const onShow = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onShow);
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener("visibilitychange", onShow); };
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

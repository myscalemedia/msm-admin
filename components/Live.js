"use client";
// Live updates: listens to database changes (Supabase Realtime, admins only by Row Level Security), refreshes the
// page's data and shows a short toast for new alerts.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Icon, { activityIcon } from "./Icon";
import { browserSupabase } from "@/lib/supabase/browser";

const TABLES = ["conversations", "messages", "website_inquiries", "meetings", "integrations"];

export default function Live({ url, anonKey }) {
  const router = useRouter();
  const [toasts, setToasts] = useState([]);
  useEffect(() => {
    if (!url || !anonKey) return;
    const sb = browserSupabase(url, anonKey);
    let timer;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => router.refresh(), 700); };
    const ch = sb.channel("msm-live");
    TABLES.forEach((table) => ch.on("postgres_changes", { event: "*", schema: "public", table }, refresh));
    ch.on("postgres_changes", { event: "INSERT", schema: "public", table: "activity" }, (p) => {
      refresh();
      const row = p.new;
      if (!row || !row.alert) return;
      setToasts((t) => [...t.slice(-2), row]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== row.id)), 6500);
    });
    ch.subscribe();
    return () => { clearTimeout(timer); sb.removeChannel(ch); };
  }, [url, anonKey, router]);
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

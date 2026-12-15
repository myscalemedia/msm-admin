"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Icon, { activityIcon } from "./Icon";
import { ago } from "@/lib/format";
import { markActivityRead, markAllActivityRead } from "@/lib/actions/notifications";

export default function Bell({ items, unread }) {
  const [open, setOpen] = useState(false);
  const [, start] = useTransition();
  const box = useRef(null);
  const router = useRouter();
  useEffect(() => {
    if (!open) return;
    const click = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    const key = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", click);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", click); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div ref={box} style={{ position: "relative" }}>
      <button type="button" className="icon-btn" aria-label={`Notifications, ${unread} unread`} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name="bell" />
        {unread > 0 ? <span className="badge">{unread > 99 ? "99+" : unread}</span> : null}
      </button>
      {open ? (
        <div className="pop" role="dialog" aria-label="Notifications">
          <div className="pop__head">
            <b>Notifications</b><div className="grow" />
            {unread > 0 ? <button type="button" className="btn btn--ghost btn--sm" onClick={() => start(async () => { await markAllActivityRead(); router.refresh(); })}>Mark all read</button> : null}
          </div>
          <div className="pop__list">
            {items.length ? items.map((n) => (
              <Link key={n.id} href={n.link || "/notifications"} className={`note${n.read_at ? "" : " is-unread"}`}
                onClick={() => { setOpen(false); if (!n.read_at) start(() => markActivityRead(n.id)); }}>
                <span className="note__icon"><Icon name={activityIcon(n.kind)} /></span>
                <span className="grow"><b>{n.title}</b>{n.body ? <p>{n.body}</p> : null}<time dateTime={n.created_at}>{ago(n.created_at)}</time></span>
              </Link>
            )) : <div className="empty">No notifications yet. New emails, messages, inquiries and meeting requests show up here.</div>}
          </div>
          <Link href="/notifications" className="pop__foot" onClick={() => setOpen(false)}>See all notifications</Link>
        </div>
      ) : null}
    </div>
  );
}

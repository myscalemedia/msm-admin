"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Icon from "./Icon";
import { initials } from "@/lib/format";
import { signOut } from "@/lib/actions/auth";

export default function UserMenu({ user }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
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
      <button type="button" className="icon-btn" aria-label="Account" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="avatar" style={{ width: 30, height: 30, fontSize: 11.5 }}>{initials(user.email)}</span>
      </button>
      {open ? (
        <div className="pop" style={{ width: 260 }} role="menu">
          <div className="pop__head" style={{ display: "grid", gap: 2 }}><b className="truncate">{user.email}</b><span className="mute" style={{ fontSize: 13 }}>{user.role === "owner" ? "Owner" : "Admin"}</span></div>
          <Link href="/settings" className="note" role="menuitem" onClick={() => setOpen(false)}><span className="note__icon"><Icon name="settings" /></span><span style={{ alignSelf: "center" }}>Settings</span></Link>
          <form action={signOut}>
            <button type="submit" className="note" role="menuitem" style={{ width: "100%", border: 0, background: "none", cursor: "pointer", textAlign: "left" }}>
              <span className="note__icon"><Icon name="logout" /></span><span style={{ alignSelf: "center" }}>Sign out</span>
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}

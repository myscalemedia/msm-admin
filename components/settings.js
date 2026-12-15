"use client";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Icon from "./Icon";
import { Submit, FormMessage } from "./forms";
import { changePassword, addAdmin } from "@/lib/actions/auth";
import { markAllActivityRead } from "@/lib/actions/notifications";

export function MarkAllRead() {
  const [pending, start] = useTransition();
  const router = useRouter();
  return <button type="button" className="btn btn--sm" disabled={pending} onClick={() => start(async () => { await markAllActivityRead(); router.refresh(); })}><Icon name="check" />Mark all read</button>;
}

export function ChangePassword() {
  const [state, action] = useActionState(changePassword, null);
  return (
    <form action={action} className="stack" style={{ maxWidth: 420 }}>
      <FormMessage state={state} />
      <label className="field"><span>Current password</span><input className="input" type="password" name="current" autoComplete="current-password" required /></label>
      <label className="field"><span>New password</span><input className="input" type="password" name="password" autoComplete="new-password" minLength={10} required /><small>At least 10 characters.</small></label>
      <label className="field"><span>New password again</span><input className="input" type="password" name="confirm" autoComplete="new-password" minLength={10} required /></label>
      <div><Submit pendingText="Saving…">Change password</Submit></div>
    </form>
  );
}

const b64ToBytes = (s) => { const p = "=".repeat((4 - (s.length % 4)) % 4), raw = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };

// Browser push: asks permission, subscribes this browser and saves it on the server.
export function PushToggle({ publicKey }) {
  const [st, setSt] = useState("checking");
  const [msg, setMsg] = useState(null);
  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setSt("unsupported");
      if (Notification.permission === "denied") return setSt("blocked");
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = reg && (await reg.pushManager.getSubscription());
      setSt(sub ? "on" : "off");
    })().catch(() => setSt("off"));
  }, []);
  async function enable() {
    setMsg(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setSt(perm === "denied" ? "blocked" : "off"); return; }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) });
      const res = await fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || "Could not save");
      setSt("on");
      setMsg({ message: "Browser notifications are on for this browser." });
    } catch (e) { setMsg({ error: e.message }); }
  }
  async function disable() {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = reg && (await reg.pushManager.getSubscription());
    if (sub) { await fetch("/api/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }); await sub.unsubscribe(); }
    setSt("off");
    setMsg({ message: "Browser notifications are off for this browser." });
  }
  async function test() {
    const res = await fetch("/api/push", { method: "PUT" });
    setMsg(res.ok ? { message: "Test sent. It should appear in a moment." } : { error: "The test could not be sent." });
  }
  if (!publicKey) return <p className="mute" style={{ fontSize: 13.5 }}>Browser notifications need the VAPID keys in the environment variables (see the setup list).</p>;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <FormMessage state={msg} />
      {st === "unsupported" ? <p className="mute">This browser does not support push notifications. On iPhone, add the dashboard to the Home Screen first (Share, Add to Home Screen), then open it from there.</p> : null}
      {st === "blocked" ? <p className="mute">Notifications are blocked for this site. Allow them in the browser's site settings, then reload.</p> : null}
      <div className="btn-row">
        {st === "off" ? <button type="button" className="btn btn--primary" onClick={enable}><Icon name="bell" />Turn on for this browser</button> : null}
        {st === "on" ? <><button type="button" className="btn" onClick={test}>Send a test</button><button type="button" className="btn btn--ghost" onClick={disable}>Turn off</button></> : null}
      </div>
    </div>
  );
}

// A read-only value with a Copy button (and Show, for secrets).
export function CopyBox({ value, label, secret = false }) {
  const [shown, setShown] = useState(!secret);
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch {}
  }
  return (
    <div className="field"><span>{label}</span>
      <div className="row" style={{ gap: 6 }}>
        <input className="input mono" readOnly value={shown ? value : "•".repeat(Math.min(32, value.length))} aria-label={label} onFocus={(e) => e.target.select()} style={{ flex: 1, minWidth: 0 }} />
        {secret ? <button type="button" className="btn btn--sm btn--ghost" onClick={() => setShown(!shown)}>{shown ? "Hide" : "Show"}</button> : null}
        <button type="button" className="btn btn--sm" onClick={copy}><Icon name={copied ? "check" : "copy"} />{copied ? "Copied" : "Copy"}</button>
      </div>
    </div>
  );
}

// Owner only: add a team member by email; they get a link to choose a password.
export function AddAdmin() {
  const [state, action] = useActionState(addAdmin, null);
  return (
    <form action={action} className="stack" style={{ gap: 10, maxWidth: 520 }}>
      <FormMessage state={state} />
      {state && state.link ? <CopyBox value={state.link} label="Link to choose a password" /> : null}
      <div className="row" style={{ gap: 8, alignItems: "flex-end" }}>
        <label className="field" style={{ flex: 1 }}><span>Email of the person to add</span><input className="input" type="email" name="email" required defaultValue={state && !state.ok ? state.email || "" : ""} /></label>
        <Submit pendingText="Adding…">Add</Submit>
      </div>
    </form>
  );
}

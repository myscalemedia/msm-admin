"use client";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Icon from "./Icon";
import { Submit, FormMessage } from "./forms";
import { changePassword, addAdmin } from "@/lib/actions/auth";
import { markAllActivityRead, saveEmailAlerts, sendTestEmailAlert, sendTestPush, removeDevice } from "@/lib/actions/notifications";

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
  const router = useRouter();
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
      setMsg({ message: "Alerts are on for this device. Send a test to check." });
      router.refresh();
    } catch (e) { setMsg({ error: e.message }); }
  }
  async function disable() {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = reg && (await reg.pushManager.getSubscription());
    if (sub) { await fetch("/api/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }); await sub.unsubscribe(); }
    setSt("off");
    setMsg({ message: "Alerts are off for this device." });
    router.refresh();
  }
  async function test() {
    const res = await fetch("/api/push", { method: "PUT" });
    setMsg(res.ok ? { message: "Test sent. It should appear in a moment." } : { error: "The test could not be sent." });
  }
  if (!publicKey) return <p className="mute" style={{ fontSize: 13.5 }}>Browser notifications need the VAPID keys in the environment variables (see the setup list).</p>;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <FormMessage state={msg} />
      {st === "unsupported" ? <p className="mute">This browser cannot show alerts. On iPhone or iPad: open this page in Safari, tap Share, then Add to Home Screen. Open the dashboard from that new icon, sign in, and come back here.</p> : null}
      {st === "blocked" ? <p className="mute">Notifications are blocked for this site. Allow them in the browser's site settings, then reload.</p> : null}
      <div className="btn-row">
        {st === "off" ? <button type="button" className="btn btn--primary" onClick={enable}><Icon name="bell" />Turn on alerts on this device</button> : null}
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

// Email alerts for new client messages: on/off, who gets them, and a test (owner edits; admins can test).
export function EmailAlerts({ on, emails, fallback, canEdit, gmail }) {
  const [state, action] = useActionState(saveEmailAlerts, null);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState(null);
  const router = useRouter();
  return (
    <div className="stack" style={{ gap: 10, maxWidth: 560 }}>
      <FormMessage state={msg || state} />
      {canEdit ? (
        <form action={action} className="stack" style={{ gap: 10 }}>
          <label className="row" style={{ gap: 8, alignItems: "center" }}><input type="checkbox" name="email_on" defaultChecked={on} /> <span>Send an email for every new client message and inquiry</span></label>
          <label className="field"><span>Send them to</span>
            <textarea className="textarea" name="emails" rows={2} defaultValue={emails.join(", ")} placeholder={fallback.join(", ")} />
            <small>Separate addresses with commas. Empty means everyone who can sign in{fallback.length ? ` (${fallback.join(", ")})` : ""}.{gmail ? ` For new Gmail emails, ${gmail} itself is skipped: that email is already in its inbox and the Gmail app shows it.` : ""}</small>
          </label>
          <div className="btn-row">
            <Submit pendingText="Saving…">Save</Submit>
            <button type="button" className="btn" disabled={pending} onClick={() => start(async () => { setMsg(await sendTestEmailAlert()); router.refresh(); })}>{pending ? "Sending…" : "Send a test email"}</button>
          </div>
        </form>
      ) : (
        <div className="btn-row"><button type="button" className="btn" disabled={pending} onClick={() => start(async () => { setMsg(await sendTestEmailAlert()); router.refresh(); })}>{pending ? "Sending…" : "Send a test email"}</button></div>
      )}
    </div>
  );
}

// Phones and browsers that get push alerts, with a test and remove for each.
export function DeviceList({ devices }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState(null);
  const router = useRouter();
  const run = (fn) => start(async () => { setMsg(await fn()); router.refresh(); });
  if (!devices.length) return <p className="mute" style={{ fontSize: 13.5 }}>No phone or browser gets alerts yet. Turn them on above, on each phone and computer you use.</p>;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <FormMessage state={msg} />
      <div>{devices.map((d) => (
        <div key={d.endpoint} className="device">
          <Icon name="bell" size={16} />
          <span className="grow"><b style={{ fontWeight: 600 }}>{d.name}</b> <span className="mute">· {d.who} · added {d.added}</span></span>
          <button type="button" className="btn btn--sm" disabled={pending} onClick={() => run(() => sendTestPush(d.endpoint))}>Test</button>
          <button type="button" className="btn btn--sm btn--ghost" disabled={pending} onClick={() => { if (confirm(`Stop alerts on ${d.name}?`)) run(() => removeDevice(d.endpoint)); }}>Remove</button>
        </div>
      ))}</div>
      <div className="btn-row"><button type="button" className="btn btn--sm" disabled={pending} onClick={() => run(() => sendTestPush())}>Test all devices</button></div>
    </div>
  );
}

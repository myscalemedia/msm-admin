"use client";
// Client parts of the inbox: reply box, thread actions, the email's original formatting, auto mark-as-read.
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Icon from "./Icon";
import { Submit, FormMessage } from "./forms";
import { replyToConversation, setConversationRead, setArchived, addConversationToClients, syncAll } from "@/lib/actions/inbox";

export function ReplyBox({ conversationId, canAttach, placeholder, note, warning }) {
  const [state, action] = useActionState(replyToConversation, null);
  const form = useRef(null);
  useEffect(() => { if (state && state.ok && form.current) form.current.reset(); }, [state]);
  return (
    <form ref={form} action={action} className="reply">
      {warning ? <div className="alert alert--warn" style={{ marginBottom: 10 }}><Icon name="clock" />{warning}</div> : null}
      {state ? <div style={{ marginBottom: 10 }}><FormMessage state={state} /></div> : null}
      <input type="hidden" name="conversation_id" value={conversationId} />
      <label className="sr-only" htmlFor="reply-text">Your reply</label>
      <textarea id="reply-text" name="text" className="textarea" placeholder={placeholder}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); form.current.requestSubmit(); } }} />
      <div className="reply__bar">
        {canAttach ? <label className="row" style={{ gap: 6 }} title="Attach files (3.5 MB in total)"><Icon name="clip" size={17} /><span className="sr-only">Attach files</span><input type="file" name="files" multiple /></label> : null}
        <span className="mute grow" style={{ fontSize: 12.5 }}>{note}</span>
        <Submit pendingText="Sending…"><Icon name="send" />Send</Submit>
      </div>
    </form>
  );
}

export function ThreadActions({ id, unread, archived, clientId, external }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState(null);
  const router = useRouter();
  const run = (fn) => start(async () => { const r = await fn(); setMsg(r && (r.warning || r.error) ? r.warning || r.error : null); router.refresh(); });
  return (
    <div className="row" style={{ gap: 4, flexWrap: "wrap" }}>
      {msg ? <span className="pill pill--warn" title={msg}>Not synced</span> : null}
      <button type="button" className="btn btn--ghost btn--sm" disabled={pending} onClick={() => run(() => setConversationRead(id, unread))}><Icon name={unread ? "mailOpen" : "mail"} />{unread ? "Mark read" : "Mark unread"}</button>
      <button type="button" className="btn btn--ghost btn--sm" disabled={pending} onClick={() => run(() => setArchived(id, !archived))}><Icon name="archive" />{archived ? "Unarchive" : "Archive"}</button>
      {clientId ? <a className="btn btn--ghost btn--sm" href={`/clients/${clientId}`}><Icon name="user" />Client</a>
        : <button type="button" className="btn btn--ghost btn--sm" disabled={pending} onClick={() => start(() => addConversationToClients(id))}><Icon name="plus" />Add to clients</button>}
      {external ? <a className="btn btn--ghost btn--sm" href={external.href} target="_blank" rel="noreferrer"><Icon name="external" />{external.label}</a> : null}
    </div>
  );
}

// Marks the conversation read when it is opened (only if it has unread messages).
export function MarkRead({ id, unread }) {
  const done = useRef(false);
  const router = useRouter();
  useEffect(() => {
    if (!unread || done.current) return;
    done.current = true;
    setConversationRead(id, true).then(() => router.refresh());
  }, [id, unread, router]);
  return null;
}

// The email as its sender formatted it, in a sandboxed frame: no scripts, no access to this page.
export function HtmlBody({ html }) {
  const [open, setOpen] = useState(false);
  const frame = useRef(null);
  const doc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'; form-action 'none'"><base target="_blank"><style>body{margin:12px;font:14px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;color:#0c0e0d;background:#fff;word-wrap:break-word}img{max-width:100%;height:auto}</style></head><body>${html}</body></html>`;
  return (
    <div style={{ marginTop: 10 }}>
      <button type="button" className="btn btn--ghost btn--sm" onClick={() => setOpen((v) => !v)} aria-expanded={open}>{open ? "Hide original formatting" : "Show original formatting"}</button>
      {open ? <iframe ref={frame} className="msg__html" sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={doc} title="Email with its original formatting"
        onLoad={() => { try { const h = frame.current.contentDocument; frame.current.style.height = Math.min(1400, (h && h.body ? h.body.scrollHeight : 600) + 30) + "px"; } catch { frame.current.style.height = "600px"; } }} /> : null}
    </div>
  );
}

export function SyncButton() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState(null);
  const router = useRouter();
  return (
    <div className="row" style={{ gap: 8 }}>
      <button type="button" className="btn btn--sm" disabled={pending} onClick={() => start(async () => { const r = await syncAll(); setMsg(r); router.refresh(); })}>
        <Icon name="refresh" />{pending ? "Syncing…" : "Sync now"}
      </button>
      {msg ? <span className={`pill ${msg.warning ? "pill--warn" : "pill--good"}`} style={{ maxWidth: 220 }} title={msg.warning || msg.message}><span className="truncate">{msg.warning || msg.message}</span></span> : null}
    </div>
  );
}

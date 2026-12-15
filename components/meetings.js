"use client";
import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Icon from "./Icon";
import { Submit, FormMessage } from "./forms";
import { saveMeeting, setMeetingStatus, sendMeetingEmail, deleteMeeting } from "@/lib/actions/meetings";
import { PLATFORMS, MEETING_STATUS } from "@/lib/format";

const ZONES = ["Asia/Karachi", "Asia/Dubai", "Asia/Riyadh", "Europe/London", "Europe/Berlin", "America/New_York", "America/Chicago", "America/Los_Angeles", "America/Toronto", "Australia/Sydney", "Asia/Singapore"];

export function MeetingForm({ m = {}, local = {}, clients = [], tz }) {
  const [state, action] = useActionState(saveMeeting, null);
  return (
    <form action={action} className="stack">
      <FormMessage state={state} />
      {m.id ? <input type="hidden" name="id" value={m.id} /> : null}
      <input type="hidden" name="inquiry_id" value={m.inquiry_id || ""} />
      <div className="form-grid">
        <label className="field full"><span>Title</span><input className="input" name="title" defaultValue={m.title || ""} placeholder="Call with the client" maxLength={200} /></label>
        <label className="field"><span>Client name</span><input className="input" name="attendee_name" defaultValue={m.attendee_name || ""} maxLength={200} /></label>
        <label className="field"><span>Client email</span><input className="input" type="email" name="attendee_email" defaultValue={m.attendee_email || ""} /><small>Gets the calendar invite and emails.</small></label>
        <label className="field"><span>Date</span><input className="input" type="date" name="date" defaultValue={local.date || ""} /></label>
        <label className="field"><span>Time ({tz.split("/").pop().replace(/_/g, " ")} time)</span><input className="input" type="time" name="time" step="300" defaultValue={local.time || ""} /></label>
        <label className="field"><span>Length</span>
          <select className="select" name="duration_min" defaultValue={String(m.duration_min || 30)}>{[15, 30, 45, 60, 90, 120].map((n) => <option key={n} value={n}>{n} minutes</option>)}</select>
        </label>
        <label className="field"><span>Where</span>
          <select className="select" name="platform" defaultValue={m.platform || "google_meet"}>{Object.entries(PLATFORMS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
        <label className="field"><span>Status</span>
          <select className="select" name="status" defaultValue={m.status || "pending"}>{Object.entries(MEETING_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <small>Confirmed meetings get a Meet or Zoom link when that app is connected.</small>
        </label>
        <label className="field"><span>Client's time zone</span>
          <input className="input" name="timezone" list="zones" defaultValue={m.timezone || ""} placeholder="e.g. Europe/London" />
          <datalist id="zones">{ZONES.map((z) => <option key={z} value={z} />)}</datalist>
        </label>
        <label className="field full"><span>Client in the CRM</span>
          <select className="select" name="client_id" defaultValue={m.client_id || ""}>
            <option value="">Not linked (matched by email when possible)</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}{c.email ? ` · ${c.email}` : ""}</option>)}
          </select>
        </label>
        <label className="field full"><span>Notes</span><textarea className="textarea" name="notes" defaultValue={m.notes || ""} maxLength={5000} placeholder="Agenda, what they asked about, links" /></label>
      </div>
      <div className="btn-row"><Submit pendingText="Saving…">{m.id ? "Save changes" : "Create meeting"}</Submit></div>
    </form>
  );
}

export function MeetingActions({ id, status }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState(null);
  const router = useRouter();
  const go = (st) => start(async () => { const r = await setMeetingStatus(id, st); setMsg(r); router.refresh(); });
  return (
    <div className="stack" style={{ gap: 10 }}>
      <FormMessage state={msg} />
      <div className="btn-row">
        {status !== "confirmed" && status !== "completed" ? <button type="button" className="btn btn--primary" disabled={pending} onClick={() => go("confirmed")}><Icon name="check" />Confirm and email the client</button> : null}
        {status === "confirmed" ? <button type="button" className="btn" disabled={pending} onClick={() => go("completed")}><Icon name="checkCircle" />Mark completed</button> : null}
        {status !== "cancelled" && status !== "completed" ? <button type="button" className="btn btn--danger" disabled={pending} onClick={() => { if (confirm("Cancel this meeting? The calendar invite and Zoom meeting are cancelled too.")) go("cancelled"); }}><Icon name="x" />Cancel meeting</button> : null}
        {status === "cancelled" || status === "completed" ? <button type="button" className="btn" disabled={pending} onClick={() => go("pending")}>Reopen as pending</button> : null}
        <button type="button" className="btn btn--ghost btn--danger" disabled={pending} onClick={() => { if (confirm("Delete this meeting from the dashboard?")) start(() => deleteMeeting(id)); }}><Icon name="trash" />Delete</button>
      </div>
    </div>
  );
}

export function MeetingEmails({ id, hasEmail, confirmationSent, followupSent, defaultFollowup }) {
  const [state, action] = useActionState(sendMeetingEmail, null);
  const [kind, setKind] = useState("followup");
  if (!hasEmail) return <p className="mute" style={{ fontSize: 13.5 }}>Add the client's email (Edit) to send a confirmation or follow-up.</p>;
  return (
    <form action={action} className="stack" style={{ gap: 10 }}>
      <FormMessage state={state} />
      <input type="hidden" name="id" value={id} />
      <div className="tabs" role="tablist">
        <button type="button" role="tab" className="tab" aria-selected={kind === "followup"} onClick={() => setKind("followup")} style={{ border: 0, cursor: "pointer" }}>Follow-up</button>
        <button type="button" role="tab" className="tab" aria-selected={kind === "confirmation"} onClick={() => setKind("confirmation")} style={{ border: 0, cursor: "pointer" }}>Confirmation</button>
      </div>
      <input type="hidden" name="kind" value={kind} />
      {kind === "followup" ? (
        <>
          <textarea className="textarea" name="body" defaultValue={defaultFollowup} style={{ minHeight: 150 }} aria-label="Follow-up email" />
          <small className="mute">{followupSent ? `Last follow-up sent ${followupSent}.` : "Not sent yet."}</small>
        </>
      ) : <small className="mute">Sends the time, length, place and join link. {confirmationSent ? `Last sent ${confirmationSent}.` : "Not sent yet."}</small>}
      <div><Submit pendingText="Sending…"><Icon name="send" />{kind === "followup" ? "Send follow-up" : "Send confirmation"}</Submit></div>
    </form>
  );
}

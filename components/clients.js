"use client";
import { useActionState, useEffect, useRef, useTransition } from "react";
import Icon from "./Icon";
import StatusSelect from "./StatusSelect";
import { Submit, FormMessage } from "./forms";
import { createClientAction, updateClientAction, setClientStatus, deleteClientAction, addNoteAction, deleteNoteAction } from "@/lib/actions/clients";
import { CLIENT_STATUS } from "@/lib/format";

const SOURCES = { manual: "Added by hand", website: "Website", gmail: "Email", instagram: "Instagram", facebook: "Facebook" };

export function ClientForm({ c = {} }) {
  const [state, action] = useActionState(c.id ? updateClientAction : createClientAction, null);
  return (
    <form action={action} className="stack">
      <FormMessage state={state} />
      {c.id ? <input type="hidden" name="id" value={c.id} /> : null}
      <div className="form-grid">
        <label className="field"><span>Name</span><input className="input" name="name" defaultValue={c.name || ""} required maxLength={200} /></label>
        <label className="field"><span>Company or brand</span><input className="input" name="company" defaultValue={c.company || ""} maxLength={200} /></label>
        <label className="field"><span>Email</span><input className="input" type="email" name="email" defaultValue={c.email || ""} /></label>
        <label className="field"><span>Phone / WhatsApp</span><input className="input" type="tel" name="phone" defaultValue={c.phone || ""} /></label>
        <label className="field"><span>Website</span><input className="input" name="website" defaultValue={c.website || ""} placeholder="yourbrand.com" /></label>
        <label className="field"><span>Instagram</span><input className="input" name="instagram" defaultValue={c.instagram || ""} placeholder="@brand" /></label>
        <label className="field"><span>Service</span><input className="input" name="service" defaultValue={c.service || ""} placeholder="Video editing, ads…" /></label>
        <label className="field"><span>Budget</span><input className="input" name="budget" defaultValue={c.budget || ""} /></label>
        <label className="field"><span>Status</span><select className="select" name="status" defaultValue={c.status || "lead"}>{Object.entries(CLIENT_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>Came from</span><select className="select" name="source" defaultValue={c.source || "manual"}>{Object.entries(SOURCES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field full"><span>Notes</span><textarea className="textarea" name="notes" defaultValue={c.notes || ""} placeholder="What they need, how they like to work" /></label>
      </div>
      <div className="btn-row"><Submit pendingText="Saving…">{c.id ? "Save changes" : "Add client"}</Submit></div>
    </form>
  );
}

export function ClientStatus({ id, value }) {
  return <StatusSelect value={value} options={CLIENT_STATUS} label="Client status" onSave={(s) => setClientStatus(id, s)} />;
}

export function DeleteClient({ id }) {
  const [pending, start] = useTransition();
  return <button type="button" className="btn btn--ghost btn--danger btn--sm" disabled={pending} onClick={() => { if (confirm("Delete this client? Their messages and meetings stay, unlinked.")) start(() => deleteClientAction(id)); }}><Icon name="trash" />Delete client</button>;
}

export function NoteForm({ clientId }) {
  const [state, action] = useActionState(addNoteAction, null);
  const form = useRef(null);
  useEffect(() => { if (state && state.ok) form.current.reset(); }, [state]);
  return (
    <form ref={form} action={action} className="stack" style={{ gap: 8 }}>
      {state && state.error ? <FormMessage state={state} /> : null}
      <input type="hidden" name="client_id" value={clientId} />
      <textarea className="textarea" name="body" placeholder="Add a note: a call summary, a decision, a reminder" style={{ minHeight: 76 }} aria-label="New note" />
      <div><Submit className="btn btn--sm" pendingText="Adding…"><Icon name="note" />Add note</Submit></div>
    </form>
  );
}

export function DeleteNote({ id, clientId }) {
  const [pending, start] = useTransition();
  return <button type="button" className="btn btn--ghost btn--sm" disabled={pending} aria-label="Delete note" onClick={() => start(() => deleteNoteAction(id, clientId))}><Icon name="trash" size={14} /></button>;
}

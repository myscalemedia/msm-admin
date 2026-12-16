"use client";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Icon from "./Icon";
import { FormMessage, Submit } from "./forms";
import { disconnectIntegration, syncIntegration, importHistoryStep, saveServiceKeys, removeServiceKeys } from "@/lib/actions/integrations";

export function IntegrationButtons({ provider, status, configured, canSync, name }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState(null);
  const router = useRouter();
  if (!provider) return null;
  const connectHref = `/api/integrations/${provider}/connect`;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <FormMessage state={msg} />
      <div className="btn-row">
        {status === "disconnected" ? (
          <a className="btn btn--primary btn--sm" href={configured ? connectHref : undefined} aria-disabled={!configured}><Icon name="link" />Connect</a>
        ) : (
          <>
            <a className="btn btn--sm" href={connectHref}><Icon name="refresh" />Reconnect</a>
            {canSync ? <button type="button" className="btn btn--sm" disabled={pending} onClick={() => start(async () => { setMsg(await syncIntegration(provider)); router.refresh(); })}>Sync now</button> : null}
            <button type="button" className="btn btn--sm btn--ghost btn--danger" disabled={pending}
              onClick={() => { if (confirm(`Disconnect ${name}? The dashboard stops receiving and sending on it. Stored messages stay.`)) start(async () => { setMsg(await disconnectIntegration(provider)); router.refresh(); }); }}>Disconnect</button>
          </>
        )}
      </div>
    </div>
  );
}

// Imports old mail or messages step by step while this page is open, and shows how far it got.
export function HistoryImport({ provider, done: doneAtStart, stored, what }) {
  const [st, setSt] = useState({ done: doneAtStart, count: 0, error: null, running: false });
  const stop = useRef(false);
  const router = useRouter();
  useEffect(() => {
    if (doneAtStart) return;
    stop.current = false;
    (async () => {
      setSt((s) => ({ ...s, running: true }));
      let fails = 0;
      while (!stop.current) {
        const r = await importHistoryStep(provider).catch((e) => ({ error: e.message }));
        if (stop.current) break;
        if (r.error) { fails++; setSt((s) => ({ ...s, error: r.error })); if (fails >= 3) break; await new Promise((ok) => setTimeout(ok, 5000)); continue; }
        fails = 0;
        setSt({ done: r.done, count: r.count, error: null, running: !r.done });
        if (r.done) { router.refresh(); break; }
      }
      setSt((s) => ({ ...s, running: false }));
    })();
    return () => { stop.current = true; };
  }, [provider, doneAtStart, router]);
  if (st.done) return <p className="intg__meta row" style={{ gap: 6, alignItems: "center" }}><Icon name="checkCircle" size={14} /><span>History imported: {stored} {what} in the dashboard.</span></p>;
  return (
    <div className="history">
      <div className="history__bar"><span style={{ animationPlayState: st.running ? "running" : "paused" }} /></div>
      <p className="intg__meta">{st.running ? `Importing earlier ${what}… ${stored + st.count ? `${Math.max(stored, st.count)} checked so far. ` : ""}Keep this page open to finish faster; it also carries on by itself.` : `Importing earlier ${what}: it carries on by itself.`}</p>
      {st.error ? <p className="intg__meta" style={{ color: "var(--bad)" }}>{st.error}</p> : null}
    </div>
  );
}

// Owner only: paste the keys of a service. Secret boxes stay empty; leaving one empty keeps the saved value.
export function KeysForm({ group, fields, saved }) {
  const [state, action] = useActionState(saveServiceKeys.bind(null, group), null);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState(null);
  const router = useRouter();
  const any = fields.some((f) => saved[f.name] && saved[f.name].set);
  return (
    <form action={action} className="stack" style={{ gap: 10 }}>
      <FormMessage state={msg || state} />
      {fields.map((f) => {
        const cur = saved[f.name] || {};
        return (
          <label key={f.name} className="field"><span>{f.label}{f.optional ? <span className="mute" style={{ fontWeight: 400 }}> (optional)</span> : null}</span>
            <input className="input mono" name={f.name} type={f.secret ? "password" : "text"} autoComplete="off" spellCheck={false}
              defaultValue={f.secret ? "" : (state && state.values && state.values[f.name] != null ? state.values[f.name] : cur.value || "")} placeholder={f.secret && cur.set ? "Saved. Leave empty to keep it." : f.placeholder || ""}
              disabled={cur.from === "env"} />
            {cur.from === "env" ? <small>Set in Netlify's environment variables, which win over this box.</small> : f.hint ? <small>{f.hint}</small> : null}
          </label>
        );
      })}
      <div className="btn-row">
        <Submit pendingText="Saving…">Save keys</Submit>
        {any ? <button type="button" className="btn btn--sm btn--ghost btn--danger" disabled={pending}
          onClick={() => { if (confirm("Remove these keys? Connections that use them stop working.")) start(async () => { setMsg(await removeServiceKeys(group)); router.refresh(); }); }}>Remove keys</button> : null}
      </div>
    </form>
  );
}

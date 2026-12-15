"use client";
// A select that saves as soon as it changes (inquiry status, meeting status, client status).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

export default function StatusSelect({ value, options, onSave, label }) {
  const [v, setV] = useState(value);
  const [err, setErr] = useState(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <span className="row" style={{ gap: 6 }}>
      <select className="select" style={{ minHeight: 32, height: 32, paddingTop: 4, paddingBottom: 4, width: "auto" }} aria-label={label} value={v} disabled={pending}
        onChange={(e) => { const nv = e.target.value, old = v; setV(nv); start(async () => { const r = await onSave(nv); if (r && r.error) { setErr(r.error); setV(old); } else { setErr(null); router.refresh(); } }); }}>
        {Object.entries(options).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      {err ? <span className="pill pill--bad" title={err}>Not saved</span> : null}
    </span>
  );
}

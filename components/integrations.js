"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Icon from "./Icon";
import { FormMessage } from "./forms";
import { disconnectIntegration, syncIntegration } from "@/lib/actions/integrations";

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

// First-run checklist. Shows only names of missing settings (never values).
import Link from "next/link";
import Icon from "@/components/Icon";
import InstallButton from "./InstallButton";
import { env, missingCore, supabaseReady } from "@/lib/env";
import { schemaState, adminCount } from "@/lib/setup";

export const metadata = { title: "Setup" };
export const dynamic = "force-dynamic";

function Item({ ok, children }) {
  return <div className={`check-item ${ok ? "is-ok" : "is-no"}`}><Icon name={ok ? "checkCircle" : "alert"} /><div>{children}</div></div>;
}

export default async function SetupPage() {
  const missing = missingCore();
  const schema = supabaseReady() ? await schemaState() : "no_supabase";
  const admins = schema === "installed" ? await adminCount() : 0;
  const ready = !missing.length && schema === "installed";
  return (
    <main className="setup">
      <div className="row"><img src="/logo.webp" alt="" width="40" height="40" style={{ borderRadius: 10 }} /><h1 style={{ fontSize: 24 }}>Dashboard setup</h1></div>
      <p className="lead">These steps connect the dashboard to its private database. Values are added in Vercel (Project, Settings, Environment Variables), never here.</p>
      <section className="panel"><div className="panel__body" style={{ paddingTop: 12 }}>
        <div className="check-list">
          <Item ok={!missing.length}>
            {missing.length ? <>Add these environment variables in Vercel, then redeploy: {missing.map((m, i) => <span key={m}>{i ? ", " : ""}<code>{m}</code></span>)}</> : "All required environment variables are set."}
          </Item>
          <Item ok={schema === "installed"}>
            {schema === "installed" ? "Database tables are set up." : schema === "no_supabase" ? "Database: waiting for the Supabase settings above." : (
              <div className="stack" style={{ gap: 10 }}>
                <span>Database tables are not created yet{schema.startsWith("error") ? ` (${schema})` : ""}.</span>
                {env.dbUrl ? <InstallButton /> : <span className="mute">Open Supabase, SQL Editor, paste the file <code>supabase/migrations/0001_admin.sql</code> and press Run. Then reload this page.</span>}
              </div>
            )}
          </Item>
          <Item ok={admins > 0}>
            {admins > 0 ? `${admins} admin account${admins > 1 ? "s" : ""} set up.` : <>Create your user in Supabase (Authentication, Users, Add user) with an email listed in <code>ADMIN_EMAILS</code>, then sign in. That account becomes the owner.</>}
          </Item>
        </div>
      </div></section>
      {ready ? <div><Link href="/login" className="btn btn--primary">Go to sign in</Link></div> : null}
    </main>
  );
}

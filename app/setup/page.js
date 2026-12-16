// First run: 1) a database in Netlify, 2) its tables and the dashboard's own keys, 3) the owner account.
import Link from "next/link";
import { redirect } from "next/navigation";
import Icon from "@/components/Icon";
import InstallButton from "./InstallButton";
import OwnerForm from "./OwnerForm";
import { schemaState, adminCount } from "@/lib/setup";
import { getSession } from "@/lib/auth";
import { DB_VARS } from "@/lib/env";

export const metadata = { title: "Setup" };
export const dynamic = "force-dynamic";

function Item({ ok, children }) {
  return <div className={`check-item ${ok ? "is-ok" : "is-no"}`}><Icon name={ok ? "checkCircle" : "alert"} /><div>{children}</div></div>;
}

export default async function SetupPage() {
  const schema = await schemaState();
  const admins = schema === "installed" ? await adminCount() : 0;
  if (admins > 0) {
    const s = await getSession();
    if (s.state !== "admin") redirect("/login");
  }
  return (
    <main className="setup">
      <div className="row"><img src="/logo.webp" alt="" width="40" height="40" style={{ borderRadius: 10 }} /><h1 style={{ fontSize: 24 }}>Dashboard setup</h1></div>
      <p className="lead">Three steps, once. Nothing private is shown on this page.</p>
      <section className="panel"><div className="panel__body" style={{ paddingTop: 12 }}>
        <div className="check-list">
          <Item ok={schema !== "no_db"}>
            {schema !== "no_db" ? `Database: connected${process.env.NETLIFY_DB_URL && !process.env.DATABASE_URL ? " (Netlify Database)" : ""}.` : (
              <div className="stack" style={{ gap: 6 }}>
                <span>No database yet. In Netlify open this project, then <b>Data &amp; Storage</b>, <b>Database</b>, and create one. Then <b>Deploys</b>, <b>Trigger deploy</b>, <b>Deploy project</b>, wait until it says Published, and reload this page.</span>
                <small className="mute">This deploy does not have a database address ({DB_VARS.join(", ")}).</small>
              </div>
            )}
          </Item>
          <Item ok={schema === "installed"}>
            {schema === "installed" ? "Tables and keys are ready." : schema === "no_db" ? "Tables: waiting for the database." : (
              <div className="stack" style={{ gap: 10 }}>
                <span>{schema === "old" ? "An update needs the tables refreshed." : "The tables are not created yet."}{schema.startsWith("error") ? ` (${schema})` : ""}</span>
                <InstallButton />
              </div>
            )}
          </Item>
          <Item ok={admins > 0}>
            {admins > 0 ? `${admins} account${admins > 1 ? "s" : ""} set up.` : schema === "installed" ? (
              <div className="stack" style={{ gap: 10 }}>
                <span>Create your account. It becomes the owner; you can add your team later in Settings.</span>
                <OwnerForm />
              </div>
            ) : "Your account: after the tables."}
          </Item>
        </div>
      </div></section>
      {admins > 0 ? <div><Link href="/" className="btn btn--primary">Open the dashboard</Link></div> : null}
    </main>
  );
}

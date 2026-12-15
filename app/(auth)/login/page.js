import { redirect } from "next/navigation";
import AuthShell from "@/components/AuthShell";
import Icon from "@/components/Icon";
import LoginForm from "./LoginForm";
import { getSession } from "@/lib/auth";
import { schemaState, adminCount } from "@/lib/setup";

export const metadata = { title: "Sign in" };

const NOTES = {
  "signed-out": ["good", "You are signed out."],
  reset: ["good", "Password saved. Sign in with the new one."],
  link: ["bad", "That link has expired or was already used. Ask for a new one."],
};

export default async function LoginPage({ searchParams }) {
  const sp = await searchParams;
  const s = await getSession();
  if (s.state === "admin") redirect("/");
  if (s.state === "setup" || s.state === "schema" || (await schemaState()) !== "installed" || !(await adminCount())) redirect("/setup");
  const n = NOTES[sp.e];
  const notice = n ? <div className={`alert alert--${n[0]}`} role="status"><Icon name={n[0] === "good" ? "checkCircle" : "alert"} />{n[1]}</div> : null;
  return (
    <AuthShell>
      <div className="stack" style={{ gap: 6 }}>
        <h1>Sign in</h1>
        <p className="lead">The admin for My Scale Media.</p>
      </div>
      <LoginForm next={typeof sp.next === "string" ? sp.next : "/"} notice={notice} />
    </AuthShell>
  );
}

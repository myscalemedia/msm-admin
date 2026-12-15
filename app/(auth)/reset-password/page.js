// The link from a reset email (or from adding a team member): /reset-password?token=…
import Link from "next/link";
import AuthShell from "@/components/AuthShell";
import ResetForm from "./ResetForm";

export const metadata = { title: "Choose a password" };

export default async function ResetPage({ searchParams }) {
  const sp = await searchParams;
  const token = typeof sp.token === "string" ? sp.token : "";
  return (
    <AuthShell>
      <div className="stack" style={{ gap: 6 }}>
        <h1>Choose a new password</h1>
        <p className="lead">At least 10 characters. A short sentence works well.</p>
      </div>
      {token ? <ResetForm token={token} /> : <p>This link is not complete. <Link className="link" href="/forgot-password">Ask for a new one</Link>.</p>}
    </AuthShell>
  );
}

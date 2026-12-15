"use client";
import { useActionState } from "react";
import Link from "next/link";
import AuthShell from "@/components/AuthShell";
import { requestReset, resetWithCode } from "@/lib/actions/auth";
import { Submit, FormMessage } from "@/components/forms";

export default function ForgotPage() {
  const [state, action] = useActionState(requestReset, null);
  const [codeState, codeAction] = useActionState(resetWithCode, null);
  return (
    <AuthShell>
      <div className="stack" style={{ gap: 6 }}>
        <h1>Reset your password</h1>
        <p className="lead">We'll email you a link to choose a new one.</p>
      </div>
      <form action={action} className="stack">
        <FormMessage state={state} />
        <label className="field"><span>Email</span><input className="input" type="email" name="email" autoComplete="username" required autoFocus /></label>
        <Submit pendingText="Sending…">Email me a reset link</Submit>
      </form>
      <details className="stack" style={{ marginTop: 18 }}>
        <summary className="link" style={{ fontSize: 14, cursor: "pointer" }}>No email? Use the reset code</summary>
        <form action={codeAction} className="stack" style={{ marginTop: 12 }}>
          <p className="mute" style={{ fontSize: 13.5 }}>In Netlify, open this project: Project configuration, Environment variables. Add <code>RESET_CODE</code> with a long private value of your choice, redeploy, then enter it here.</p>
          <FormMessage state={codeState} />
          <label className="field"><span>Email</span><input className="input" type="email" name="email" autoComplete="username" required /></label>
          <label className="field"><span>Reset code</span><input className="input" type="password" name="code" autoComplete="off" required /></label>
          <Submit className="btn" pendingText="Checking…">Continue</Submit>
        </form>
      </details>
      <Link href="/login" className="link" style={{ fontSize: 14, marginTop: 12, display: "inline-block" }}>Back to sign in</Link>
    </AuthShell>
  );
}

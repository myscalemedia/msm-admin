"use client";
import { useActionState } from "react";
import Link from "next/link";
import AuthShell from "@/components/AuthShell";
import { requestReset } from "@/lib/actions/auth";
import { Submit, FormMessage } from "@/components/forms";

export default function ForgotPage() {
  const [state, action] = useActionState(requestReset, null);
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
        <Link href="/login" className="link" style={{ fontSize: 14 }}>Back to sign in</Link>
      </form>
    </AuthShell>
  );
}

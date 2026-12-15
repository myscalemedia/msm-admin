"use client";
import { useActionState } from "react";
import AuthShell from "@/components/AuthShell";
import { setNewPassword } from "@/lib/actions/auth";
import { Submit, FormMessage } from "@/components/forms";

export default function ResetPage() {
  const [state, action] = useActionState(setNewPassword, null);
  return (
    <AuthShell>
      <div className="stack" style={{ gap: 6 }}>
        <h1>Choose a new password</h1>
        <p className="lead">At least 10 characters. A short sentence works well.</p>
      </div>
      <form action={action} className="stack">
        <FormMessage state={state} />
        <label className="field"><span>New password</span><input className="input" type="password" name="password" autoComplete="new-password" minLength={10} required autoFocus /></label>
        <label className="field"><span>Type it again</span><input className="input" type="password" name="confirm" autoComplete="new-password" minLength={10} required /></label>
        <Submit pendingText="Saving…">Save password</Submit>
      </form>
    </AuthShell>
  );
}
